from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Deque, Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np

from ai_engine.detection.yolo_detector import DetectionItem

CLASS_COLORS: Dict[str, Tuple[int, int, int]] = {
    "person": (59, 130, 246),      # Blue (BGR adjusted below)
    "car": (34, 197, 94),
    "motorcycle": (245, 158, 11),
    "bus": (168, 85, 247),
    "truck": (239, 68, 68),
}


def _bgr_for_class(class_name: str) -> Tuple[int, int, int]:
    rgb = CLASS_COLORS.get(class_name, (96, 165, 250))
    return (rgb[2], rgb[1], rgb[0])


@dataclass
class BufferedFrame:
    frame_index: int
    timestamp: float
    annotated_frame: np.ndarray


class FrameProcessor:
    """Handles OpenCV preprocessing, overlay annotation, and rolling evidence capture."""

    def __init__(
        self,
        width: int = 640,
        height: int = 480,
        pre_event_frames: int = 3,
    ) -> None:
        self.width = width
        self.height = height
        self.ring_buffer: Deque[BufferedFrame] = deque(maxlen=max(1, pre_event_frames))

    def preprocess(self, frame: np.ndarray) -> np.ndarray:
        if frame is None or frame.size == 0:
            raise ValueError("Empty video frame received.")
        h, w = frame.shape[:2]
        if w != self.width or h != self.height:
            return cv2.resize(frame, (self.width, self.height), interpolation=cv2.INTER_AREA)
        return frame.copy()

    @staticmethod
    def normalized_polygon_to_px(
        polygon_norm: Sequence[Dict[str, float]],
        width: int,
        height: int,
    ) -> List[Tuple[float, float]]:
        return [(float(pt["x"]) * width, float(pt["y"]) * height) for pt in polygon_norm]

    def annotate(
        self,
        frame: np.ndarray,
        camera_id: str,
        frame_index: int,
        timestamp: float,
        detections: List[DetectionItem],
        restricted_polygon_px: Optional[Sequence[Tuple[float, float]]] = None,
        trajectories: Optional[Dict[int, List[Tuple[float, float]]]] = None,
        fps: float = 0.0,
    ) -> np.ndarray:
        canvas = frame.copy()

        # Draw restricted zone polygon if configured
        if restricted_polygon_px and len(restricted_polygon_px) >= 3:
            pts = np.array([[int(x), int(y)] for x, y in restricted_polygon_px], dtype=np.int32)
            overlay = canvas.copy()
            cv2.fillPoly(overlay, [pts], (255, 130, 50))
            cv2.addWeighted(overlay, 0.14, canvas, 0.86, 0, canvas)
            cv2.polylines(canvas, [pts], isClosed=True, color=(250, 165, 96), thickness=2)
            cv2.putText(
                canvas,
                "RESTRICTED ZONE",
                (int(pts[0][0]) + 4, max(18, int(pts[0][1]) - 6)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.48,
                (250, 180, 110),
                1,
                cv2.LINE_AA,
            )

        # Draw ByteTrack trajectories
        if trajectories:
            for tid, path in trajectories.items():
                if len(path) >= 2:
                    pts = np.array([[int(x), int(y)] for x, y in path], dtype=np.int32)
                    cv2.polylines(canvas, [pts], isClosed=False, color=(255, 200, 70), thickness=2)

        # Draw YOLO detections & ByteTrack IDs
        for det in detections:
            x1, y1, x2, y2 = [int(v) for v in det.bbox]
            color = _bgr_for_class(det.class_name)
            cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)

            id_part = f"#{det.track_id} " if det.track_id is not None else ""
            label = f"{id_part}{det.class_name} {det.confidence:.2f}"
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
            label_y = max(th + 6, y1)
            cv2.rectangle(canvas, (x1, label_y - th - 6), (x1 + tw + 8, label_y), color, -1)
            cv2.putText(
                canvas,
                label,
                (x1 + 4, label_y - 4),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.48,
                (255, 255, 255),
                1,
                cv2.LINE_AA,
            )

        # Timestamp & telemetry header
        ts_str = datetime.fromtimestamp(timestamp, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        header = f"{camera_id} | {ts_str} | Frame #{frame_index} | {fps:.1f} FPS | Det: {len(detections)}"
        cv2.rectangle(canvas, (0, 0), (canvas.shape[1], 26), (10, 15, 28), -1)
        cv2.putText(
            canvas,
            header,
            (8, 18),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (226, 232, 240),
            1,
            cv2.LINE_AA,
        )

        self.ring_buffer.append(
            BufferedFrame(frame_index=frame_index, timestamp=timestamp, annotated_frame=canvas)
        )
        return canvas

    def save_evidence_frame(
        self,
        evidence_dir: Path,
        incident_id: str,
        phase: str,
        frame_index: int,
        frame: np.ndarray,
    ) -> str:
        inc_dir = evidence_dir / incident_id
        inc_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{phase}_f{frame_index}.jpg"
        out_path = inc_dir / filename
        cv2.imwrite(str(out_path), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        return f"{incident_id}/{filename}"

    @staticmethod
    def encode_jpeg(frame: np.ndarray, quality: int = 75) -> bytes:
        ok, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        if not ok:
            raise RuntimeError("Failed to encode frame to JPEG.")
        return buf.tobytes()
