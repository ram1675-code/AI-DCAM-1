"""
Independent verification script for OpenCV + Ultralytics YOLO + ByteTrack + Incident Engine.
Usage:
    backend/.venv/Scripts/python.exe ai_engine/test_yolo_pipeline.py --video sample_videos/cctv_pedestrians.avi
"""
import argparse
import os
import sys
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
os.environ.setdefault("YOLO_CONFIG_DIR", str(PROJECT_ROOT / "storage" / ".ultralytics"))

import cv2

from ai_engine.detection.yolo_detector import YoloDetector
from ai_engine.events.incident_engine import IncidentDetectionEngine
from ai_engine.events.report_generator import build_incident_report
from ai_engine.tracking.object_tracker import ObjectTracker
from ai_engine.video_processing.frame_processor import FrameProcessor


def run_verification(video_path: Path, max_frames: int = 120) -> int:
    if not video_path.exists():
        print(f"[ERROR] Video file not found: {video_path}")
        return 1

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        print(f"[ERROR] OpenCV failed to open video: {video_path}")
        return 1

    detector = YoloDetector(
        model_name="yolo11n.pt",
        device="auto",
        conf_threshold=0.35,
        weights_dir=PROJECT_ROOT / "storage" / "weights",
    )
    tracker = ObjectTracker()
    processor = FrameProcessor(width=640, height=480, pre_event_frames=3)
    engine = IncidentDetectionEngine(cooldown_seconds=10.0)

    polygon_norm = [
        {"x": 0.15, "y": 0.35},
        {"x": 0.65, "y": 0.35},
        {"x": 0.65, "y": 0.85},
        {"x": 0.15, "y": 0.85},
    ]
    polygon_px = processor.normalized_polygon_to_px(polygon_norm, 640, 480)

    print(f"Running YOLO + ByteTrack on {video_path.name} (device={detector.device})...")
    frame_idx = 0
    total_detections = 0
    seen_classes = set()
    generated_reports = []

    while frame_idx < max_frames:
        ok, raw = cap.read()
        if not ok or raw is None:
            break
        frame_idx += 1
        now_ts = time.time()
        frame = processor.preprocess(raw)
        dets = detector.detect_and_track(frame, use_tracker=True, persist=True)
        tracks = tracker.update(dets, frame_index=frame_idx, timestamp=now_ts, restricted_polygon_px=polygon_px)

        total_detections += len(dets)
        for d in dets:
            seen_classes.add(d.class_name)

        trajectories = {t.track_id: [(p.cx, p.cy) for p in list(t.history)[-10:]] for t in tracks}
        annotated = processor.annotate(
            frame=frame,
            camera_id="VERIFY-01",
            frame_index=frame_idx,
            timestamp=now_ts,
            detections=dets,
            restricted_polygon_px=polygon_px,
            trajectories=trajectories,
            fps=10.0,
        )

        events = engine.evaluate("VERIFY-01", tracks, now_ts, restricted_zone_enabled=True)
        for ev in events:
            rep = build_incident_report(ev, camera_location="Verification Test")
            generated_reports.append(rep)
            print(f"  [INCIDENT] {rep['id']} | {rep['category_label']} | Severity={rep['severity']} | IDs={rep['tracking_ids']}")

        if frame_idx == 1 or (dets and frame_idx % 20 == 0):
            print(f"  Frame #{frame_idx}: detections={len(dets)}, tracked={len(tracks)}, summary={tracker.summary()}")

    cap.release()
    print("\n=== VERIFICATION SUMMARY ===")
    print(f"Frames processed : {frame_idx}")
    print(f"Total detections : {total_detections}")
    print(f"Classes detected : {sorted(seen_classes)}")
    print(f"Tracker summary  : {tracker.summary()}")
    print(f"Incidents flagged: {len(generated_reports)}")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", type=Path, required=True, help="Path to sample video")
    parser.add_argument("--max-frames", type=int, default=120)
    args = parser.parse_args()
    raise SystemExit(run_verification(args.video, args.max_frames))
