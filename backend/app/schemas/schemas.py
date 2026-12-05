from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)
    portal: str = Field(default="unified", max_length=32)


class UserOut(BaseModel):
    id: int
    username: str
    role: str
    full_name: str = ""
    badge_or_id: str = ""
    is_active: bool


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    portal: str = "security_monitoring"
    user: UserOut


class PolygonPoint(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)


class CameraConfigureRequest(BaseModel):
    id: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=1, max_length=120)
    ip_address: str = Field(..., min_length=1, max_length=128)
    stream_endpoint: str = Field(default=":81/stream", max_length=255)
    location: str = Field(default="", max_length=200)
    enabled: bool = True
    fps_target: int = Field(default=10, ge=1, le=30)
    restricted_zone_enabled: bool = True
    restricted_zone_polygon: Optional[List[PolygonPoint]] = None

    @field_validator("ip_address")
    @classmethod
    def strip_ip(cls, v: str) -> str:
        return v.strip()


class CameraUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    ip_address: Optional[str] = Field(default=None, min_length=1, max_length=128)
    stream_endpoint: Optional[str] = Field(default=None, max_length=255)
    location: Optional[str] = Field(default=None, max_length=200)
    enabled: Optional[bool] = None
    fps_target: Optional[int] = Field(default=None, ge=1, le=30)
    restricted_zone_enabled: Optional[bool] = None
    restricted_zone_polygon: Optional[List[PolygonPoint]] = None


class CameraOut(BaseModel):
    id: str
    name: str
    ip_address: str
    stream_endpoint: str
    stream_url_masked: str
    location: str
    enabled: bool
    status: str
    opencv_status: str
    yolo_status: str
    bytetrack_status: str
    fps_target: int
    current_fps: float
    frame_count: int
    restricted_zone_enabled: bool
    restricted_zone_polygon: List[PolygonPoint]
    last_seen_at: Optional[datetime] = None
    last_error: str = ""


class EvidenceOut(BaseModel):
    id: int
    phase: str
    frame_index: int
    url: str
    captured_at: datetime


class IncidentOut(BaseModel):
    id: str
    category: str
    category_label: str
    camera_id: str
    camera_location: str
    timestamp: datetime
    severity: str
    confidence: float
    detected_classes: List[str]
    confidence_values: Dict[str, float]
    tracking_ids: List[int]
    description: str
    movement_observations: str
    recommended_action: str
    review_status: str
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    review_notes: str = ""
    screenshot_url: Optional[str] = None
    evidence_items: List[EvidenceOut] = []


class IncidentReviewRequest(BaseModel):
    review_status: Optional[str] = Field(default=None)
    severity: Optional[str] = Field(default=None)
    review_notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("review_status")
    @classmethod
    def validate_review_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        allowed = {"pending_review", "confirmed", "false_positive", "reviewed"}
        if v not in allowed:
            raise ValueError(f"review_status must be one of {sorted(allowed)}")
        return v

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        allowed = {"Minor", "Moderate", "Severe", "Uncertain"}
        if v not in allowed:
            raise ValueError(f"severity must be one of {sorted(allowed)}")
        return v


class SystemSettingsPayload(BaseModel):
    confidence_threshold: float = Field(default=0.35, ge=0.1, le=0.95)
    iou_threshold: float = Field(default=0.45, ge=0.1, le=0.9)
    yolo_model: str = "yolo11n.pt"
    device: str = "auto"
    process_fps: int = Field(default=10, ge=1, le=30)
    cooldown_seconds: int = Field(default=20, ge=3, le=300)
    enable_vehicle_collision: bool = True
    enable_restricted_area: bool = True
    enable_unusual_movement: bool = True
    enable_suspicious_activity: bool = True
    enable_unusual_object_movement: bool = True
    loitering_threshold_seconds: float = Field(default=10.0, ge=2.0, le=300.0)
    collision_proximity_px: float = Field(default=85.0, ge=20.0, le=400.0)
    speed_spike_threshold: float = Field(default=55.0, ge=10.0, le=500.0)
    restricted_zone_polygon: List[PolygonPoint] = Field(
        default_factory=lambda: [
            PolygonPoint(x=0.15, y=0.35),
            PolygonPoint(x=0.65, y=0.35),
            PolygonPoint(x=0.65, y=0.85),
            PolygonPoint(x=0.15, y=0.85),
        ]
    )


class AnalyticsOut(BaseModel):
    total_cameras: int
    online_cameras: int
    offline_cameras: int
    total_incidents: int
    incidents_today: int
    pending_reviews: int
    minor_incidents: int
    moderate_incidents: int
    severe_incidents: int
    uncertain_incidents: int
    total_tracked_people: int
    total_tracked_vehicles: int
    category_distribution: List[Dict[str, Any]]
    severity_distribution: List[Dict[str, Any]]
    trend_series: List[Dict[str, Any]]
    recent_incidents: List[IncidentOut]
    cameras: List[CameraOut]
