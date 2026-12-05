import shutil
import socketserver
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(BACKEND_DIR), str(PROJECT_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from ai_engine.detection.yolo_detector import DetectionItem
from ai_engine.events.incident_engine import IncidentDetectionEngine
from ai_engine.events.report_generator import build_incident_report
from ai_engine.events.severity import assess_incident_severity
from ai_engine.tracking.object_tracker import ObjectTracker
from ai_engine.video_processing.frame_processor import FrameProcessor
from app.core.config import get_settings
from app.main import app


def test_stage1_and_stage2_camera_config_auth_and_database():
    cfg = get_settings()
    with TestClient(app) as client:
        # Unauthenticated camera configure must be rejected
        unauth = client.get("/api/cameras")
        assert unauth.status_code == 401

        # Invalid password rejected cleanly
        bad_login = client.post(
            "/api/auth/login",
            json={"username": cfg.ADMIN_USERNAME, "password": "wrong-password"},
        )
        assert bad_login.status_code == 401

        # Valid admin login returns JWT
        ok_login = client.post(
            "/api/auth/login",
            json={"username": cfg.ADMIN_USERNAME, "password": cfg.ADMIN_PASSWORD},
        )
        assert ok_login.status_code == 200
        token = ok_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Configure camera and disable it so supervisor does not stall on fake IP
        resp = client.post(
            "/api/cameras/configure",
            headers=headers,
            json={
                "id": "CAM-TEST",
                "name": "Test Gate ESP32",
                "ip_address": "192.168.1.99",
                "stream_endpoint": ":81/stream",
                "location": "North Entrance",
                "enabled": False,
                "fps_target": 10,
                "restricted_zone_enabled": True,
            },
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["id"] == "CAM-TEST"
        assert data["stream_url_masked"] == "http://192.168.1.99:81/stream"

        # Cleanup test camera
        del_resp = client.delete("/api/cameras/CAM-TEST", headers=headers)
        assert del_resp.status_code == 204


def test_stage2_opencv_frame_processor_and_evidence_capture(tmp_path):
    processor = FrameProcessor(width=640, height=480, pre_event_frames=3)
    raw = np.zeros((360, 480, 3), dtype=np.uint8)
    processed = processor.preprocess(raw)
    assert processed.shape == (480, 640, 3)

    det = DetectionItem(
        track_id=7,
        class_id=0,
        class_name="person",
        confidence=0.88,
        bbox=(120.0, 140.0, 200.0, 360.0),
        center=(160.0, 250.0),
        footpoint=(160.0, 360.0),
    )
    annotated = processor.annotate(
        frame=processed,
        camera_id="CAM-01",
        frame_index=1,
        timestamp=time.time(),
        detections=[det],
        restricted_polygon_px=[(100, 150), (400, 150), (400, 400), (100, 400)],
        trajectories={7: [(155.0, 248.0), (160.0, 250.0)]},
        fps=10.0,
    )
    jpg = processor.encode_jpeg(annotated)
    assert len(jpg) > 500

    rel = processor.save_evidence_frame(tmp_path, "INC-TEST-1", "during", 1, annotated)
    assert (tmp_path / rel).exists()


def test_stage4_to_stage7_tracking_events_severity_and_reports():
    tracker = ObjectTracker()
    engine = IncidentDetectionEngine(cooldown_seconds=30.0, collision_proximity_px=90.0)
    poly = [(100.0, 150.0), (400.0, 150.0), (400.0, 400.0), (100.0, 400.0)]

    # Simulate 4 frames of a tracked person inside the restricted polygon
    t0 = 1000.0
    events_collected = []
    for i in range(4):
        det_person = DetectionItem(
            track_id=12,
            class_id=0,
            class_name="person",
            confidence=0.86,
            bbox=(180.0, 160.0, 240.0, 320.0),
            center=(210.0, 240.0),
            footpoint=(210.0, 320.0),
        )
        tracks = tracker.update([det_person], frame_index=i + 1, timestamp=t0 + i * 0.8, restricted_polygon_px=poly)
        events_collected.extend(engine.evaluate("CAM-01", tracks, t0 + i * 0.8, restricted_zone_enabled=True))

    assert any(ev.category == "restricted_area" for ev in events_collected)
    ev = [e for e in events_collected if e.category == "restricted_area"][0]
    report = build_incident_report(ev, camera_location="Gate A")
    assert report["severity"] in {"Minor", "Moderate", "Severe", "Uncertain"}
    assert report["review_status"] == "pending_review"
    assert 12 in report["tracking_ids"]

    # Insufficient confidence must classify as Uncertain
    uncertain = assess_incident_severity("vehicle_collision", confidence=0.31, involved_count=2, indicators={})
    assert uncertain.severity == "Uncertain"


def test_stage8_to_stage10_analytics_incidents_and_websocket():
    cfg = get_settings()
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"username": cfg.ADMIN_USERNAME, "password": cfg.ADMIN_PASSWORD},
        )
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        analytics = client.get("/api/analytics", headers=headers)
        assert analytics.status_code == 200
        body = analytics.json()
        assert "minor_incidents" in body
        assert "total_tracked_people" in body

        with client.websocket_connect("/ws/monitoring") as ws:
            init_msg = ws.receive_json()
            assert init_msg["type"] == "initial_state"


def test_stage9_automated_esp32_mjpeg_stream_end_to_end():
    sample_video = PROJECT_ROOT / "sample_videos" / "cctv_pedestrians.avi"
    if not sample_video.exists():
        pytest.skip("sample_videos/cctv_pedestrians.avi not present")

    # Pre-encode first 15 frames as JPEG to serve as a genuine HTTP MJPEG ESP32-CAM stream
    cap = cv2.VideoCapture(str(sample_video))
    jpegs = []
    for _ in range(15):
        ok, frame = cap.read()
        if not ok or frame is None:
            break
        ok_enc, buf = cv2.imencode(".jpg", frame)
        if ok_enc:
            jpegs.append(buf.tobytes())
    cap.release()
    assert len(jpegs) >= 5

    stop_stream = threading.Event()

    class MjpegHandler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/stream":
                self.send_response(404)
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.end_headers()
            idx = 0
            while not stop_stream.is_set():
                try:
                    jpg = jpegs[idx % len(jpegs)]
                    self.wfile.write(
                        b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                        + str(len(jpg)).encode("ascii")
                        + b"\r\n\r\n"
                        + jpg
                        + b"\r\n"
                    )
                    self.wfile.flush()
                    idx += 1
                    time.sleep(0.08)
                except Exception:
                    break

        def log_message(self, format, *args):
            return

    class ReusableServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
        allow_reuse_address = True
        daemon_threads = True

    server = ReusableServer(("127.0.0.1", 0), MjpegHandler)
    port = server.server_address[1]
    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()

    cfg = get_settings()
    created_incident_ids = []
    try:
        with TestClient(app) as client:
            login = client.post(
                "/api/auth/login",
                json={"username": cfg.ADMIN_USERNAME, "password": cfg.ADMIN_PASSWORD},
            )
            assert login.status_code == 200
            token = login.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # Configure camera; supervisor should automatically connect & start CV + YOLO + ByteTrack
            conf_resp = client.post(
                "/api/cameras/configure",
                headers=headers,
                json={
                    "id": "CAM-E2E",
                    "name": "ESP32 Sim Gate",
                    "ip_address": f"127.0.0.1:{port}",
                    "stream_endpoint": "/stream",
                    "location": "E2E Corridor",
                    "enabled": True,
                    "fps_target": 10,
                    "restricted_zone_enabled": True,
                },
            )
            assert conf_resp.status_code == 201

            # Wait up to 25s for automatic OpenCV + YOLO + ByteTrack frames and detection/incident
            deadline = time.time() + 25.0
            det_ok = False
            track_ok = False
            while time.time() < deadline:
                st_resp = client.get("/api/cameras/status", headers=headers).json()
                cam_st = next((c for c in st_resp if c["id"] == "CAM-E2E"), None)
                if cam_st and cam_st["status"] == "online" and cam_st["frame_number"] >= 4:
                    dets = client.get("/api/detections?camera_id=CAM-E2E", headers=headers).json()
                    trks = client.get("/api/tracking?camera_id=CAM-E2E", headers=headers).json()
                    if dets and dets[0]["detected_count"] > 0:
                        det_ok = True
                    if trks and trks[0]["tracked_count"] > 0:
                        track_ok = True
                    if det_ok and track_ok:
                        break
                time.sleep(0.6)

            assert det_ok, "Expected real YOLO detections from automatic ESP32-CAM stream"
            assert track_ok, "Expected real ByteTrack tracking IDs from automatic ESP32-CAM stream"

            # Verify live incidents & human review flow if an incident triggered
            incs = client.get("/api/incidents?camera_id=CAM-E2E", headers=headers).json()
            for inc in incs:
                created_incident_ids.append(inc["id"])
            if incs:
                inc_id = incs[0]["id"]
                ev_resp = client.get(f"/api/incidents/{inc_id}/evidence", headers=headers)
                assert ev_resp.status_code == 200
                assert len(ev_resp.json()) >= 1

                rev_resp = client.patch(
                    f"/api/incidents/{inc_id}/review",
                    headers=headers,
                    json={
                        "review_status": "confirmed",
                        "severity": "Moderate",
                        "review_notes": "Verified in automated E2E test",
                    },
                )
                assert rev_resp.status_code == 200
                assert rev_resp.json()["review_status"] == "confirmed"

            # Cleanup test camera and any E2E evidence folders from storage
            client.delete("/api/cameras/CAM-E2E", headers=headers)
    finally:
        stop_stream.set()
        server.shutdown()
        server.server_close()
        for inc_id in created_incident_ids:
            ev_dir = cfg.resolved_evidence_dir / inc_id
            if ev_dir.exists():
                shutil.rmtree(ev_dir, ignore_errors=True)

