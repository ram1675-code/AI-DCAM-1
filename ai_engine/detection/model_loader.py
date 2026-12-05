import logging
import os
import threading
from pathlib import Path
from typing import Dict, Optional

os.environ.setdefault(
    "YOLO_CONFIG_DIR",
    str(Path(__file__).resolve().parents[2] / "storage" / ".ultralytics"),
)

import torch
from ultralytics import YOLO

logger = logging.getLogger("aidcam.ai.model_loader")


class ModelLoadError(RuntimeError):
    """Raised when YOLO model weights cannot be loaded or initialized."""


class ModelLoader:
    """Thread-safe singleton cache for Ultralytics YOLO models."""

    _lock = threading.Lock()
    _models: Dict[str, YOLO] = {}

    @staticmethod
    def resolve_device(requested_device: str = "auto") -> str:
        req = (requested_device or "auto").strip().lower()
        if req == "auto":
            return "cuda:0" if torch.cuda.is_available() else "cpu"
        if req.startswith("cuda") and not torch.cuda.is_available():
            logger.warning("CUDA requested (%s) but not available; falling back to CPU.", req)
            return "cpu"
        return req

    @classmethod
    def get_model(
        cls,
        model_name: str = "yolo11n.pt",
        weights_dir: Optional[Path] = None,
    ) -> YOLO:
        key = str(model_name).strip()
        with cls._lock:
            if key in cls._models:
                return cls._models[key]

            target_path = Path(key)
            if not target_path.is_absolute() and weights_dir is not None:
                weights_dir.mkdir(parents=True, exist_ok=True)
                candidate = weights_dir / key
                target_str = str(candidate) if candidate.exists() else key
            else:
                target_str = str(target_path)

            try:
                logger.info("Loading Ultralytics YOLO weights: %s", target_str)
                model = YOLO(target_str)
                cls._models[key] = model
                return model
            except Exception as exc:
                logger.exception("Failed to load YOLO model '%s': %s", target_str, exc)
                raise ModelLoadError(f"Could not load YOLO weights '{target_str}': {exc}") from exc

    @classmethod
    def clear_cache(cls) -> None:
        with cls._lock:
            cls._models.clear()
