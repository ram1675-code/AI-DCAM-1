from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator


class InvestigationCreateRequest(BaseModel):
    case_reference: str = Field(..., min_length=2, max_length=120)
    category: str = Field(..., min_length=2, max_length=80)
    incident_reference: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=4000)
    investigator_username: Optional[str] = Field(default=None, max_length=64)
    authorization_reference: str = Field(..., min_length=3, max_length=160)
    search_start_date: datetime
    search_end_date: datetime
    allowed_cameras: List[str] = Field(default_factory=list)
    poi_description: str = Field(default="", max_length=1000)
    retention_days: Optional[int] = Field(default=None, ge=1, le=3650)


class InvestigationUpdateRequest(BaseModel):
    status: Optional[str] = None
    description: Optional[str] = Field(default=None, max_length=4000)
    authorization_reference: Optional[str] = Field(default=None, max_length=160)

    @field_validator("status")
    @classmethod
    def check_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        allowed = {"active", "awaiting_review", "closed", "archived"}
        if v not in allowed:
            raise ValueError(f"status must be one of {sorted(allowed)}")
        return v


class POICreateRequest(BaseModel):
    poi_label: str = Field(default="Person of Interest", min_length=2, max_length=120)
    person_name: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)


class POIUpdateRequest(BaseModel):
    poi_label: Optional[str] = Field(default=None, min_length=2, max_length=120)
    person_name: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    status: Optional[str] = None

    @field_validator("status")
    @classmethod
    def check_poi_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        if v not in {"active", "archived", "closed"}:
            raise ValueError("status must be active, archived, or closed")
        return v


class SearchExecutionRequest(BaseModel):
    reference_evidence_id: str = Field(..., min_length=3, max_length=64)
    camera_ids: List[str] = Field(default_factory=list)
    recording_ids: List[str] = Field(default_factory=list)
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    min_similarity: float = Field(default=0.62, ge=0.35, le=0.98)


class SightingReviewRequest(BaseModel):
    verification_status: str
    review_notes: str = Field(default="", max_length=2000)

    @field_validator("verification_status")
    @classmethod
    def check_verif(cls, v: str) -> str:
        allowed = {"reviewed", "relevant_evidence", "rejected", "inconclusive"}
        if v not in allowed:
            raise ValueError(f"verification_status must be one of {sorted(allowed)}")
        return v


class RecordingRegisterRequest(BaseModel):
    camera_id: str = Field(..., min_length=2, max_length=64)
    title: str = Field(..., min_length=2, max_length=200)
    file_path: str = Field(..., min_length=3, max_length=500)
    recorded_at: datetime
    duration_seconds: float = Field(default=30.0, ge=1.0, le=86400.0)
    is_staged_demo: bool = True


class AdminUserCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    password: str = Field(..., min_length=6, max_length=128)
    role: str
    full_name: str = Field(default="", max_length=120)
    badge_or_id: str = Field(default="", max_length=64)


class AdminUserUpdateRequest(BaseModel):
    role: Optional[str] = None
    full_name: Optional[str] = Field(default=None, max_length=120)
    badge_or_id: Optional[str] = Field(default=None, max_length=64)
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=6, max_length=128)
    revoke_sessions: bool = False


class PermissionGrantRequest(BaseModel):
    investigation_id: str
    username: str
    allowed_cameras: List[str] = Field(default_factory=list)
    can_search: bool = True
    can_verify: bool = True
    can_export: bool = True
