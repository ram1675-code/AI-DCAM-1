from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from ai_engine.detection.yolo_detector import YoloDetector
from ai_engine.reid.appearance_reid import AppearanceReIDEngine, assess_image_quality


@dataclass
class CandidateSightingHit:
    camera_id: str
    camera_location: str
    recording_id: str
    recording_ref: str
    sighting_timestamp: datetime
    frame_index: int
    track_id: Optional[int]
    similarity_score: float
    quality_score: float
    quality_label: str
    bbox: Tuple[float, float, float, float]
    annotated_jpeg: bytes
    is_staged_demo: bool


def search_recordings_for_appearance(
    reference_embedding: List[float],
    recordings: List[Dict],
    reid_engine: AppearanceReIDEngine,
    weights_dir: Optional[Path] = None,
    min_similarity: float = 0.62,
    frame_stride: int = 8,
    max_frames_per_recording: int = 160,
    top_k: int = 12,
) -> List[CandidateSightingHit]:
    """
    Runs YOLO ('person') + ByteTrack across authorized historical recordings
    and ranks candidate appearance sightings for human investigator review.
    """
    detector = YoloDetector(
        model_name="yolo11n.pt",
        device="auto",
        conf_threshold=0.35,
        target_classes=["person"],
        weights_dir=weights_dir,
    )

    best_per_track: Dict[Tuple[str, int], CandidateSightingHit] = {}

    for rec in recordings:
        rec_path = Path(rec["file_path"])
        if not rec_path.exists():
            continue

        cap = cv2.VideoCapture(str(rec_path))
        if not cap.isOpened():
            continue

        video_fps = cap.get(cv2.CAP_PROP_FPS) or 15.0
        if video_fps <= 1.0 or video_fps > 120.0:
            video_fps = 15.0

        base_ts: datetime = rec["recorded_at"]
        if base_ts.tzinfo is None:
            base_ts = base_ts.replace(tzinfo=timezone.utc)

        frame_idx = 0
        # Fresh tracker state per recording file
        while frame_idx < max_frames_per_recording:
            ok, frame = cap.read()
            if not ok or frame is None or frame.size == 0:
                break
            frame_idx += 1
            if frame_idx % max(1, frame_stride) != 1:
                continue

            detections = detector.detect_and_track(
                frame, use_tracker=True, persist=(frame_idx > 1)
            )
            h, w = frame.shape[:2]

            for det in detections:
                if det.class_name != "person":
                    continue
                x1 = max(0, int(det.bbox[0]))
                y1 = max(0, int(det.bbox[1]))
                x2 = min(w, int(det.bbox[2]))
                y2 = min(h, int(det.bbox[3]))
                crop = frame[y1:y2, x1:x2]
                qual = assess_image_quality(crop)
                if not qual.acceptable:
                    continue

                emb = reid_engine.extract_appearance_embedding(crop)
                sim = reid_engine.cosine_similarity(reference_embedding, emb)
                if sim < min_similarity:
                    continue

                tid = det.track_id if det.track_id is not None else -frame_idx
                key = (rec["id"], int(tid))

                # Annotate candidate crop frame cleanly (explicitly neutral label)
                vis = frame.copy()
                cv2.rectangle(vis, (x1, y1), (x2, y2), (245, 158, 11), 2)
                label = f"Candidate #{tid} | Sim {sim:.2f} | Q:{qual.label}"
                cv2.rectangle(vis, (x1, max(0, y1 - 24)), (min(w, x1 + 290), y1), (245, 158, 11), -1)
                cv2.putText(
                    vis,
                    label,
                    (x1 + 4, max(16, y1 - 6)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.5,
                    (10, 15, 28),
                    1,
                    cv2.LINE_AA,
                )
                ok_jpg, buf = cv2.imencode(".jpg", vis, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
                if not ok_jpg:
                    continue

                sighting_ts = base_ts + timedelta(seconds=frame_idx / video_fps)
                hit = CandidateSightingHit(
                    camera_id=rec["camera_id"],
                    camera_location=rec.get("camera_location", ""),
                    recording_id=rec["id"],
                    recording_ref=rec.get("title") or rec_path.name,
                    sighting_timestamp=sighting_ts,
                    frame_index=frame_idx,
                    track_id=det.track_id,
                    similarity_score=sim,
                    quality_score=qual.score,
                    quality_label=qual.label,
                    bbox=det.bbox,
                    annotated_jpeg=buf.tobytes(),
                    is_staged_demo=bool(rec.get("is_staged_demo", False)),
                )

                prev = best_per_track.get(key)
                if prev is None or hit.similarity_score > prev.similarity_score:
                    best_per_track[key] = hit

        cap.release()

    ranked = sorted(best_per_track.values(), key=lambda h: h.similarity_score, reverse=True)
    return ranked[:top_k]
