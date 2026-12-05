import base64
import json
import logging
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2

from ai_engine.detection.yolo_detector import YoloDetector
from ai_engine.events.incident_engine import IncidentDetectionEngine
from ai_engine.events.report_generator import build_incident_report
from ai_engine.tracking.object_tracker import ObjectTracker
from ai_engine.video_processing.frame_processor import FrameProcessor
from ai_engine.video_processing.stream_capture import open_video_source
from app.core.config import get_settings
from app.database.session import SessionLocal
from app.models.models import Camera, Evidence, Incident
from app.services.settings_service import get_system_settings
from app.websocket.manager import ws_manager

logger = logging.getLogger("aidcam.camera_manager")


def build_stream_url(ip_address: str, stream_endpoint: str) -> str:
    ip = (ip_address or "").strip()
    ep = (stream_endpoint or "").strip()
    if ip.startswith(("http://", "https://", "rtsp://")):
        base = ip.rstrip("/")
        if not ep or ep in base:
            return base
        return f"{base}{ep}" if ep.startswith((":", "/")) else f"{base}/{ep}"
    # Local file path support for offline hardware-free testing if configured explicitly
    if Path(ip).suffix.lower() in {".mp4", ".avi", ".mkv", ".mov"}:
        return ip
    if not ep:
        ep = ":81/stream"
    if ep.startswith(":"):
        return f"http://{ip}{ep}"
    if ep.startswith("/"):
        return f"http://{ip}{ep}"
    return f"http://{ip}/{ep}"


def mask_stream_url(url: str) -> str:
    if "@" in url and "://" in url:
        scheme, rest = url.split("://", 1)
        creds, host = rest.split("@", 1)
        user = creds.split(":", 1)[0]
        return f"{scheme}://{user}:****@{host}"
    return url


def probe_stream_reachable(stream_url: str, timeout: float = 3.5) -> bool:
    """Verifies stream endpoint availability before opening OpenCV capture."""
    if not stream_url:
        return False
    if not stream_url.startswith(("http://", "https://", "rtsp://")):
        return Path(stream_url).exists()
    if stream_url.startswith(("http://", "https://")):
        try:
            req = urllib.request.Request(stream_url, method="GET")
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return 200 <= resp.status < 400
        except urllib.error.HTTPError as exc:
            return 200 <= exc.code < 400
        except Exception:
            return False
    return True


@dataclass
class PendingPostCapture:
    incident_id: str
    remaining: int


class CameraWorker:
    """Dedicated background worker running OpenCV -> YOLO -> ByteTrack -> Incident Engine."""

    def __init__(self, camera_id: str) -> None:
        self.camera_id = camera_id
        self.settings = get_settings()
        self.stop_event = threading.Event()
        self.thread: Optional[threading.Thread] = None

        self._state_lock = threading.Lock()
        self.latest_jpeg: Optional[bytes] = None
        self.latest_telemetry: Dict[str, Any] = {
            "camera_id": camera_id,
            "status": "offline",
            "opencv_status": "idle",
            "yolo_status": "idle",
            "bytetrack_status": "idle",
            "detected_count": 0,
            "tracked_count": 0,
            "total_tracked_people": 0,
            "total_tracked_vehicles": 0,
            "fps": 0.0,
            "frame_number": 0,
            "detections": [],
            "tracking": [],
            "latest_incident": None,
        }

        self.tracker = ObjectTracker()
        self.frame_processor = FrameProcessor(
            width=self.settings.FRAME_WIDTH,
            height=self.settings.FRAME_HEIGHT,
            pre_event_frames=self.settings.PRE_EVENT_FRAMES,
        )
        self.incident_engine = IncidentDetectionEngine(
            cooldown_seconds=self.settings.INCIDENT_COOLDOWN_SECONDS
        )
        self.detector: Optional[YoloDetector] = None
        self._pending_post_captures: List[PendingPostCapture] = []
        self._config_dirty = threading.Event()

    def start(self) -> None:
        if self.thread and self.thread.is_alive():
            return
        self.stop_event.clear()
        self.thread = threading.Thread(
            target=self._run, name=f"CameraWorker-{self.camera_id}", daemon=True
        )
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()
        if self.thread and self.thread.is_alive():
            self.thread.join(timeout=5.0)

    def notify_config_updated(self) -> None:
        self._config_dirty.set()

    def get_snapshot(self) -> Dict[str, Any]:
        with self._state_lock:
            return dict(self.latest_telemetry)

    def get_latest_jpeg(self) -> Optional[bytes]:
        with self._state_lock:
            return self.latest_jpeg

    def _update_db_status(
        self,
        status: str,
        opencv_status: str,
        yolo_status: str,
        bytetrack_status: str,
        fps: float = 0.0,
        frame_count: int = 0,
        last_error: str = "",
        seen: bool = False,
    ) -> None:
        db = SessionLocal()
        try:
            cam = db.query(Camera).filter(Camera.id == self.camera_id).first()
            if not cam:
                return
            cam.status = status
            cam.opencv_status = opencv_status
            cam.yolo_status = yolo_status
            cam.bytetrack_status = bytetrack_status
            cam.current_fps = round(float(fps), 2)
            cam.frame_count = frame_count
            cam.last_error = last_error[:500]
            if seen:
                cam.last_seen_at = datetime.now(timezone.utc)
            db.commit()
        finally:
            db.close()

    def _load_runtime_config(self) -> Optional[Dict[str, Any]]:
        db = SessionLocal()
        try:
            cam = db.query(Camera).filter(Camera.id == self.camera_id).first()
            if not cam or not cam.enabled:
                return None
            sys_cfg = get_system_settings(db)
            try:
                cam_poly = json.loads(cam.restricted_zone_polygon)
            except Exception:
                cam_poly = sys_cfg.get("restricted_zone_polygon", [])
            return {
                "camera_id": cam.id,
                "name": cam.name,
                "location": cam.location,
                "stream_url": build_stream_url(cam.ip_address, cam.stream_endpoint),
                "fps_target": cam.fps_target,
                "restricted_zone_enabled": cam.restricted_zone_enabled,
                "restricted_zone_polygon": cam_poly or sys_cfg.get("restricted_zone_polygon", []),
                "sys_cfg": sys_cfg,
            }
        finally:
            db.close()

    def _ensure_detector(self, sys_cfg: Dict[str, Any]) -> YoloDetector:
        model_name = sys_cfg.get("yolo_model", self.settings.YOLO_MODEL_NAME)
        device = sys_cfg.get("device", self.settings.YOLO_DEVICE)
        conf = float(sys_cfg.get("confidence_threshold", self.settings.YOLO_CONF_THRESHOLD))
        iou = float(sys_cfg.get("iou_threshold", self.settings.YOLO_IOU_THRESHOLD))
        if (
            self.detector is None
            or self.detector.model_name != model_name
        ):
            self.detector = YoloDetector(
                model_name=model_name,
                device=device,
                conf_threshold=conf,
                iou_threshold=iou,
                target_classes=self.settings.target_classes_list,
                weights_dir=self.settings.resolved_storage_dir / "weights",
            )
        else:
            self.detector.conf_threshold = conf
            self.detector.iou_threshold = iou
        return self.detector

    def _persist_incident(
        self,
        report: Dict[str, Any],
        during_frame,
        during_frame_index: int,
    ) -> Dict[str, Any]:
        evidence_dir = self.settings.resolved_evidence_dir
        evidence_dir.mkdir(parents=True, exist_ok=True)
        incident_id = report["id"]

        saved_items: List[Dict[str, Any]] = []
        # Save pre-event frames from rolling buffer
        for bf in list(self.frame_processor.ring_buffer)[:-1]:
            rel_path = self.frame_processor.save_evidence_frame(
                evidence_dir, incident_id, "before", bf.frame_index, bf.annotated_frame
            )
            saved_items.append({"phase": "before", "frame_index": bf.frame_index, "file_path": rel_path})

        # Save during-event frame
        during_rel = self.frame_processor.save_evidence_frame(
            evidence_dir, incident_id, "during", during_frame_index, during_frame
        )
        saved_items.append(
            {"phase": "during", "frame_index": during_frame_index, "file_path": during_rel}
        )

        # Schedule post-event captures
        self._pending_post_captures.append(
            PendingPostCapture(incident_id=incident_id, remaining=self.settings.POST_EVENT_FRAMES)
        )

        db = SessionLocal()
        try:
            inc = Incident(
                id=incident_id,
                category=report["category"],
                category_label=report["category_label"],
                camera_id=report["camera_id"],
                camera_location=report["camera_location"],
                timestamp=report["timestamp"],
                severity=report["severity"],
                confidence=report["confidence"],
                detected_classes=json.dumps(report["detected_classes"]),
                confidence_values=json.dumps(report["confidence_values"]),
                tracking_ids=json.dumps(report["tracking_ids"]),
                description=report["description"],
                movement_observations=report["movement_observations"],
                recommended_action=report["recommended_action"],
                review_status=report["review_status"],
            )
            db.add(inc)
            for item in saved_items:
                db.add(
                    Evidence(
                        incident_id=incident_id,
                        phase=item["phase"],
                        frame_index=item["frame_index"],
                        file_path=item["file_path"],
                    )
                )
            db.commit()
        finally:
            db.close()

        return {
            **report,
            "timestamp": report["timestamp"].isoformat(),
            "screenshot_url": f"/storage/incidents/{during_rel}",
            "evidence_items": [
                {
                    "phase": it["phase"],
                    "frame_index": it["frame_index"],
                    "url": f"/storage/incidents/{it['file_path']}",
                }
                for it in saved_items
            ],
        }

    def _save_post_capture(self, incident_id: str, frame_index: int, annotated_frame) -> None:
        evidence_dir = self.settings.resolved_evidence_dir
        rel_path = self.frame_processor.save_evidence_frame(
            evidence_dir, incident_id, "after", frame_index, annotated_frame
        )
        db = SessionLocal()
        try:
            db.add(
                Evidence(
                    incident_id=incident_id,
                    phase="after",
                    frame_index=frame_index,
                    file_path=rel_path,
                )
            )
            db.commit()
        finally:
            db.close()

    def _broadcast_state(self, payload: Dict[str, Any]) -> None:
        with self._state_lock:
            self.latest_telemetry = payload
        ws_manager.broadcast_threadsafe({"type": "monitoring_update", **payload})

    def _run(self) -> None:
        frame_index = 0
        while not self.stop_event.is_set():
            cfg = self._load_runtime_config()
            if cfg is None:
                self._update_db_status("disabled", "idle", "idle", "idle")
                break

            stream_url = cfg["stream_url"]
            cap = open_video_source(
                stream_url,
                timeout=self.settings.CAMERA_CONNECT_TIMEOUT_SECONDS,
            )
            if not cap.isOpened():
                cap.release()
                self._update_db_status(
                    "offline",
                    "idle",
                    "idle",
                    "idle",
                    frame_count=frame_index,
                    last_error=f"ESP32-CAM stream unreachable at {mask_stream_url(stream_url)}",
                )
                with self._state_lock:
                    self.latest_jpeg = None
                self._broadcast_state(
                    {
                        **self.get_snapshot(),
                        "camera_id": self.camera_id,
                        "status": "offline",
                        "opencv_status": "idle",
                        "yolo_status": "idle",
                        "bytetrack_status": "idle",
                        "fps": 0.0,
                        "frame_base64": None,
                    }
                )
                self.stop_event.wait(self.settings.CAMERA_RECONNECT_DELAY_SECONDS)
                continue

            try:
                detector = self._ensure_detector(cfg["sys_cfg"])
                self.incident_engine.update_thresholds(cfg["sys_cfg"])
            except Exception as exc:
                cap.release()
                self._update_db_status(
                    "online",
                    "running",
                    "error",
                    "idle",
                    frame_count=frame_index,
                    last_error=f"YOLO initialization error: {exc}",
                )
                self.stop_event.wait(self.settings.CAMERA_RECONNECT_DELAY_SECONDS)
                continue

            self._update_db_status("online", "running", "running", "running", seen=True)
            is_file_source = not stream_url.startswith(("http://", "https://", "rtsp://"))
            fps_counter_start = time.time()
            fps_frames = 0
            measured_fps = 0.0
            last_db_sync = 0.0
            consecutive_failures = 0

            try:
                while not self.stop_event.is_set():
                    if self._config_dirty.is_set():
                        self._config_dirty.clear()
                        refreshed = self._load_runtime_config()
                        if refreshed is None:
                            break
                        cfg = refreshed
                        detector = self._ensure_detector(cfg["sys_cfg"])
                        self.incident_engine.update_thresholds(cfg["sys_cfg"])

                    loop_start = time.time()
                    ok, raw_frame = cap.read()
                    if not ok or raw_frame is None or raw_frame.size == 0:
                        if is_file_source:
                            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                            ok, raw_frame = cap.read()
                        if not ok or raw_frame is None:
                            consecutive_failures += 1
                            if consecutive_failures >= 10:
                                logger.warning("Stream stalled for %s; reconnecting.", self.camera_id)
                                break
                            time.sleep(0.1)
                            continue

                    consecutive_failures = 0
                    frame_index += 1
                    fps_frames += 1
                    now_ts = time.time()

                    if (now_ts - fps_counter_start) >= 1.0:
                        measured_fps = fps_frames / (now_ts - fps_counter_start)
                        fps_frames = 0
                        fps_counter_start = now_ts

                    frame = self.frame_processor.preprocess(raw_frame)
                    h, w = frame.shape[:2]
                    polygon_px = (
                        self.frame_processor.normalized_polygon_to_px(
                            cfg["restricted_zone_polygon"], w, h
                        )
                        if cfg["restricted_zone_enabled"]
                        else []
                    )

                    detections = detector.detect_and_track(frame, use_tracker=True, persist=True)
                    active_tracks = self.tracker.update(
                        detections=detections,
                        frame_index=frame_index,
                        timestamp=now_ts,
                        restricted_polygon_px=polygon_px,
                    )

                    trajectories = {
                        tr.track_id: [(p.cx, p.cy) for p in list(tr.history)[-15:]]
                        for tr in active_tracks
                    }
                    annotated = self.frame_processor.annotate(
                        frame=frame,
                        camera_id=self.camera_id,
                        frame_index=frame_index,
                        timestamp=now_ts,
                        detections=detections,
                        restricted_polygon_px=polygon_px,
                        trajectories=trajectories,
                        fps=measured_fps,
                    )

                    # Handle pending post-incident evidence frames
                    still_pending: List[PendingPostCapture] = []
                    for item in self._pending_post_captures:
                        self._save_post_capture(item.incident_id, frame_index, annotated)
                        item.remaining -= 1
                        if item.remaining > 0:
                            still_pending.append(item)
                    self._pending_post_captures = still_pending

                    # Evaluate multi-frame incident rules
                    new_events = self.incident_engine.evaluate(
                        camera_id=self.camera_id,
                        active_tracks=active_tracks,
                        timestamp=now_ts,
                        restricted_zone_enabled=cfg["restricted_zone_enabled"],
                    )
                    latest_incident_out = self.get_snapshot().get("latest_incident")
                    for ev in new_events:
                        report = build_incident_report(ev, camera_location=cfg["location"])
                        latest_incident_out = self._persist_incident(report, annotated, frame_index)
                        ws_manager.broadcast_threadsafe(
                            {"type": "incident_alert", "incident": latest_incident_out}
                        )

                    jpeg_bytes = self.frame_processor.encode_jpeg(annotated, quality=75)
                    with self._state_lock:
                        self.latest_jpeg = jpeg_bytes

                    tracker_summary = self.tracker.summary()
                    telemetry = {
                        "camera_id": self.camera_id,
                        "camera_name": cfg["name"],
                        "status": "online",
                        "opencv_status": "running",
                        "yolo_status": "running",
                        "bytetrack_status": "running",
                        "detected_count": len(detections),
                        "tracked_count": tracker_summary["active_tracked_count"],
                        "total_tracked_people": tracker_summary["unique_people_total"],
                        "total_tracked_vehicles": tracker_summary["unique_vehicles_total"],
                        "fps": round(measured_fps, 1),
                        "frame_number": frame_index,
                        "detections": [d.to_dict() for d in detections],
                        "tracking": self.tracker.get_active_tracks_snapshot(),
                        "latest_incident": latest_incident_out,
                        "frame_base64": base64.b64encode(jpeg_bytes).decode("ascii"),
                    }
                    self._broadcast_state(telemetry)

                    if (now_ts - last_db_sync) >= 3.0:
                        self._update_db_status(
                            "online",
                            "running",
                            "running",
                            "running",
                            fps=measured_fps,
                            frame_count=frame_index,
                            seen=True,
                        )
                        last_db_sync = now_ts

                    target_interval = 1.0 / max(1, int(cfg.get("fps_target", 10)))
                    elapsed = time.time() - loop_start
                    if elapsed < target_interval:
                        time.sleep(target_interval - elapsed)
            finally:
                cap.release()
                self._update_db_status(
                    "reconnecting" if not self.stop_event.is_set() else "offline",
                    "idle",
                    "idle",
                    "idle",
                    fps=0.0,
                    frame_count=frame_index,
                )
                with self._state_lock:
                    self.latest_jpeg = None
                if not self.stop_event.is_set():
                    self.stop_event.wait(self.settings.CAMERA_RECONNECT_DELAY_SECONDS)


class CameraManager:
    """Supervises automatic ESP32-CAM discovery, worker deduplication, and shutdown."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._workers: Dict[str, CameraWorker] = {}
        self._lock = threading.Lock()
        self._monitor_stop = threading.Event()
        self._monitor_thread: Optional[threading.Thread] = None

    def start_supervisor(self) -> None:
        if self._monitor_thread and self._monitor_thread.is_alive():
            return
        self._monitor_stop.clear()
        self._monitor_thread = threading.Thread(
            target=self._supervisor_loop, name="CameraSupervisor", daemon=True
        )
        self._monitor_thread.start()
        logger.info("Automatic ESP32-CAM supervisor started.")

    def stop_supervisor(self) -> None:
        self._monitor_stop.set()
        if self._monitor_thread and self._monitor_thread.is_alive():
            self._monitor_thread.join(timeout=5.0)
        with self._lock:
            workers = list(self._workers.values())
            self._workers.clear()
        for w in workers:
            w.stop()
        logger.info("Camera supervisor and all workers stopped gracefully.")

    def reconcile_once(self) -> None:
        db = SessionLocal()
        try:
            cameras = db.query(Camera).all()
            enabled_ids = {c.id for c in cameras if c.enabled}
        finally:
            db.close()

        with self._lock:
            # Stop workers for disabled or removed cameras
            to_remove = [cid for cid in self._workers if cid not in enabled_ids]
            removed_workers = [self._workers.pop(cid) for cid in to_remove]

            # Start workers for enabled cameras (preventing duplicates)
            for cid in enabled_ids:
                worker = self._workers.get(cid)
                if worker is None or (worker.thread and not worker.thread.is_alive()):
                    worker = CameraWorker(cid)
                    self._workers[cid] = worker
                    worker.start()

        for rw in removed_workers:
            rw.stop()

    def _supervisor_loop(self) -> None:
        while not self._monitor_stop.is_set():
            try:
                self.reconcile_once()
            except Exception as exc:
                logger.exception("Camera supervisor reconcile error: %s", exc)
            self._monitor_stop.wait(self.settings.CAMERA_HEALTH_INTERVAL_SECONDS)

    def notify_settings_changed(self) -> None:
        with self._lock:
            for worker in self._workers.values():
                worker.notify_config_updated()

    def get_worker(self, camera_id: Optional[str] = None) -> Optional[CameraWorker]:
        with self._lock:
            if camera_id:
                return self._workers.get(camera_id)
            for worker in self._workers.values():
                if worker.get_latest_jpeg() is not None:
                    return worker
            return next(iter(self._workers.values()), None)

    def get_all_snapshots(self) -> List[Dict[str, Any]]:
        with self._lock:
            workers = list(self._workers.values())
        return [w.get_snapshot() for w in workers]


camera_manager = CameraManager()
