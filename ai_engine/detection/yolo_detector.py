import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from ai_engine.detection.model_loader import ModelLoader

logger = logging.getLogger("aidcam.ai.detector")

# Standard COCO class IDs for the 5 surveillance target classes
COCO_TARGET_MAP: Dict[int, str] = {
    0: "person",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
}


@dataclass
class DetectionItem:
    track_id: Optional[int]
    class_id: int
    class_name: str
    confidence: float
    bbox: Tuple[float, float, float, float]  # x1, y1, x2, y2
    center: Tuple[float, float]
    footpoint: Tuple[float, float]

    def to_dict(self) -> Dict:
        return {
            "track_id": self.track_id,
            "class_id": self.class_id,
            "class_name": self.class_name,
            "confidence": round(float(self.confidence), 4),
            "bbox": [round(float(v), 1) for v in self.bbox],
            "center": [round(float(self.center[0]), 1), round(float(self.center[1]), 1)],
        }


class YoloDetector:
    """Runs real Ultralytics YOLO detection and ByteTrack tracking on BGR frames."""

    def __init__(
        self,
        model_name: str = "yolo11n.pt",
        device: str = "auto",
        conf_threshold: float = 0.35,
        iou_threshold: float = 0.45,
        tracker_config: Optional[str] = None,
        target_classes: Optional[Sequence[str]] = None,
        weights_dir: Optional[Path] = None,
    ) -> None:
        self.model_name = model_name
        self.device = ModelLoader.resolve_device(device)
        self.conf_threshold = conf_threshold
        self.iou_threshold = iou_threshold
        default_tracker = Path(__file__).resolve().parents[1] / "tracking" / "bytetrack.yaml"
        self.tracker_config = tracker_config or (
            str(default_tracker) if default_tracker.exists() else "bytetrack.yaml"
        )
        self.weights_dir = weights_dir
        self.model = ModelLoader.get_model(model_name, weights_dir=weights_dir)

        allowed_names = {c.lower() for c in (target_classes or COCO_TARGET_MAP.values())}
        self.allowed_class_ids = [
            cid for cid, cname in COCO_TARGET_MAP.items() if cname in allowed_names
        ]

    def detect_and_track(
        self,
        frame: np.ndarray,
        use_tracker: bool = True,
        persist: bool = True,
    ) -> List[DetectionItem]:
        if frame is None or frame.size == 0:
            return []

        try:
            if use_tracker:
                results = self.model.track(
                    source=frame,
                    conf=self.conf_threshold,
                    iou=self.iou_threshold,
                    classes=self.allowed_class_ids,
                    tracker=self.tracker_config,
                    persist=persist,
                    device=self.device,
                    verbose=False,
                )
            else:
                results = self.model.predict(
                    source=frame,
                    conf=self.conf_threshold,
                    iou=self.iou_threshold,
                    classes=self.allowed_class_ids,
                    device=self.device,
                    verbose=False,
                )
        except Exception as exc:
            logger.error("YOLO inference error: %s", exc)
            raise

        detections: List[DetectionItem] = []
        if not results:
            return detections

        result = results[0]
        boxes = result.boxes
        if boxes is None or len(boxes) == 0:
            return detections

        xyxy_list = boxes.xyxy.cpu().tolist()
        conf_list = boxes.conf.cpu().tolist()
        cls_list = boxes.cls.cpu().tolist()
        id_list = boxes.id.int().cpu().tolist() if boxes.id is not None else [None] * len(xyxy_list)

        for xyxy, conf, cls_id, track_id in zip(xyxy_list, conf_list, cls_list, id_list):
            cid = int(cls_id)
            cname = COCO_TARGET_MAP.get(cid)
            if not cname:
                continue
            x1, y1, x2, y2 = [float(v) for v in xyxy]
            cx = (x1 + x2) / 2.0
            cy = (y1 + y2) / 2.0
            detections.append(
                DetectionItem(
                    track_id=int(track_id) if track_id is not None else None,
                    class_id=cid,
                    class_name=cname,
                    confidence=float(conf),
                    bbox=(x1, y1, x2, y2),
                    center=(cx, cy),
                    footpoint=(cx, y2),
                )
            )

        return detections
