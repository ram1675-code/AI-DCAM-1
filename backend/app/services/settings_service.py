import json
from typing import Any, Dict
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.models import SystemSetting

SETTINGS_KEY = "global_surveillance_settings"


def default_settings_dict() -> Dict[str, Any]:
    cfg = get_settings()
    return {
        "confidence_threshold": cfg.YOLO_CONF_THRESHOLD,
        "iou_threshold": cfg.YOLO_IOU_THRESHOLD,
        "yolo_model": cfg.YOLO_MODEL_NAME,
        "device": cfg.YOLO_DEVICE,
        "process_fps": cfg.PROCESS_FPS,
        "cooldown_seconds": cfg.INCIDENT_COOLDOWN_SECONDS,
        "enable_vehicle_collision": True,
        "enable_restricted_area": True,
        "enable_unusual_movement": True,
        "enable_suspicious_activity": True,
        "enable_unusual_object_movement": True,
        "loitering_threshold_seconds": 10.0,
        "collision_proximity_px": 85.0,
        "speed_spike_threshold": 55.0,
        "restricted_zone_polygon": [
            {"x": 0.15, "y": 0.35},
            {"x": 0.65, "y": 0.35},
            {"x": 0.65, "y": 0.85},
            {"x": 0.15, "y": 0.85},
        ],
    }


def get_system_settings(db: Session) -> Dict[str, Any]:
    defaults = default_settings_dict()
    row = db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first()
    if not row:
        return defaults
    try:
        stored = json.loads(row.value)
        return {**defaults, **stored}
    except json.JSONDecodeError:
        return defaults


def save_system_settings(db: Session, payload: Dict[str, Any]) -> Dict[str, Any]:
    merged = {**default_settings_dict(), **payload}
    row = db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first()
    serialized = json.dumps(merged)
    if row:
        row.value = serialized
    else:
        db.add(SystemSetting(key=SETTINGS_KEY, value=serialized))
    db.commit()
    return merged
