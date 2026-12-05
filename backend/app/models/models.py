from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(64), unique=True, nullable=False, index=True)
    display_name = Column(String(120), nullable=False)
    description = Column(Text, default="", nullable=False)
    permissions_json = Column(Text, default="[]", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(32), default="security_operator", nullable=False)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    full_name = Column(String(120), default="", nullable=False)
    badge_or_id = Column(String(64), default="", nullable=False)
    session_version = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Camera(Base):
    __tablename__ = "cameras"

    id = Column(String(64), primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    ip_address = Column(String(128), nullable=False)
    stream_endpoint = Column(String(255), default=":81/stream", nullable=False)
    location = Column(String(200), default="", nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)

    # Map coordinates (normalized 0-100 on network schematic)
    map_x = Column(Float, default=50.0, nullable=False)
    map_y = Column(Float, default=50.0, nullable=False)
    retention_days = Column(Integer, default=90, nullable=False)

    # Runtime connectivity & pipeline state
    status = Column(String(32), default="offline", nullable=False)
    opencv_status = Column(String(32), default="idle", nullable=False)
    yolo_status = Column(String(32), default="idle", nullable=False)
    bytetrack_status = Column(String(32), default="idle", nullable=False)
    fps_target = Column(Integer, default=10, nullable=False)
    current_fps = Column(Float, default=0.0, nullable=False)
    frame_count = Column(Integer, default=0, nullable=False)

    restricted_zone_enabled = Column(Boolean, default=True, nullable=False)
    restricted_zone_polygon = Column(
        Text,
        default='[{"x":0.15,"y":0.35},{"x":0.65,"y":0.35},{"x":0.65,"y":0.85},{"x":0.15,"y":0.85}]',
        nullable=False,
    )

    last_seen_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    incidents = relationship("Incident", back_populates="camera", cascade="all, delete-orphan")


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(String(64), primary_key=True, index=True)
    category = Column(String(64), nullable=False, index=True)
    category_label = Column(String(120), nullable=False)
    camera_id = Column(String(64), ForeignKey("cameras.id", ondelete="CASCADE"), nullable=False, index=True)
    camera_location = Column(String(200), default="", nullable=False)
    timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    severity = Column(String(32), default="Uncertain", nullable=False, index=True)
    confidence = Column(Float, default=0.0, nullable=False)

    detected_classes = Column(Text, default="[]", nullable=False)
    confidence_values = Column(Text, default="{}", nullable=False)
    tracking_ids = Column(Text, default="[]", nullable=False)

    description = Column(Text, default="", nullable=False)
    movement_observations = Column(Text, default="", nullable=False)
    recommended_action = Column(Text, default="", nullable=False)

    review_status = Column(String(32), default="pending_review", nullable=False, index=True)
    reviewed_by = Column(String(64), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    review_notes = Column(Text, default="", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    camera = relationship("Camera", back_populates="incidents")
    evidence_items = relationship("Evidence", back_populates="incident", cascade="all, delete-orphan")


class Evidence(Base):
    __tablename__ = "evidence"

    id = Column(Integer, primary_key=True, index=True)
    incident_id = Column(
        String(64), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    phase = Column(String(24), nullable=False)
    frame_index = Column(Integer, default=0, nullable=False)
    file_path = Column(String(500), nullable=False)
    captured_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    incident = relationship("Incident", back_populates="evidence_items")


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String(64), primary_key=True)
    value = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ============================================================================
# DCAM TRACE — Separate Investigation & Visual Search Tables
# ============================================================================


class Investigation(Base):
    __tablename__ = "investigations"

    id = Column(String(64), primary_key=True, index=True)
    case_reference = Column(String(120), nullable=False, index=True)
    category = Column(String(80), nullable=False)
    incident_reference = Column(String(120), default="", nullable=False)
    description = Column(Text, default="", nullable=False)
    investigator_username = Column(String(64), nullable=False, index=True)
    authorization_reference = Column(String(160), nullable=False)
    search_start_date = Column(DateTime(timezone=True), nullable=False)
    search_end_date = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(32), default="active", nullable=False, index=True)
    location = Column(String(200), default="", nullable=False)
    reference_camera = Column(String(64), default="", nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    retention_until = Column(DateTime(timezone=True), nullable=True)
    created_by = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    permissions = relationship(
        "InvestigationPermission", back_populates="investigation", cascade="all, delete-orphan"
    )
    poi_records = relationship(
        "PersonOfInterestRecord", back_populates="investigation", cascade="all, delete-orphan"
    )
    reference_evidence = relationship(
        "ReferenceEvidence", back_populates="investigation", cascade="all, delete-orphan"
    )
    sightings = relationship(
        "CameraSighting", back_populates="investigation", cascade="all, delete-orphan"
    )
    candidate_matches = relationship(
        "CandidateMatch", back_populates="investigation", cascade="all, delete-orphan"
    )


class InvestigationPermission(Base):
    __tablename__ = "investigation_permissions"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    username = Column(String(64), nullable=False, index=True)
    allowed_cameras_json = Column(Text, default="[]", nullable=False)
    can_search = Column(Boolean, default=True, nullable=False)
    can_verify = Column(Boolean, default=True, nullable=False)
    can_export = Column(Boolean, default=True, nullable=False)
    granted_by = Column(String(64), nullable=False)
    revoked = Column(Boolean, default=False, nullable=False)
    granted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    investigation = relationship("Investigation", back_populates="permissions")


class PersonOfInterestRecord(Base):
    __tablename__ = "person_of_interest_records"

    id = Column(String(64), primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    poi_label = Column(String(120), nullable=False)  # Always neutral: "Person of Interest"
    person_name = Column(String(120), default="", nullable=False)
    case_reference = Column(String(120), nullable=False)
    category = Column(String(80), nullable=False)
    description = Column(Text, default="", nullable=False)
    authorization_reference = Column(String(160), default="", nullable=False)
    search_permissions_summary = Column(Text, default="", nullable=False)
    status = Column(String(32), default="active", nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    created_by = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="poi_records")


class ReferenceEvidence(Base):
    __tablename__ = "reference_evidence"

    id = Column(String(64), primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    poi_id = Column(
        String(64), ForeignKey("person_of_interest_records.id", ondelete="SET NULL"), nullable=True
    )
    filename = Column(String(255), nullable=False)
    encrypted_path = Column(String(500), nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    quality_score = Column(Float, default=0.0, nullable=False)
    quality_label = Column(String(24), default="Medium", nullable=False)
    embedding_json = Column(Text, default="[]", nullable=False)
    notes = Column(Text, default="", nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    uploaded_by = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="reference_evidence")


class RecordingArchive(Base):
    __tablename__ = "recording_archives"

    id = Column(String(64), primary_key=True, index=True)
    camera_id = Column(String(64), ForeignKey("cameras.id", ondelete="CASCADE"), nullable=False, index=True)
    camera_location = Column(String(200), default="", nullable=False)
    title = Column(String(200), nullable=False)
    file_path = Column(String(500), nullable=False)
    recorded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    duration_seconds = Column(Float, default=0.0, nullable=False)
    is_staged_demo = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class CameraSighting(Base):
    __tablename__ = "camera_sightings"

    id = Column(String(64), primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    camera_id = Column(String(64), nullable=False, index=True)
    camera_location = Column(String(200), default="", nullable=False)
    recording_ref = Column(String(255), default="", nullable=False)
    sighting_timestamp = Column(DateTime(timezone=True), nullable=False, index=True)
    frame_index = Column(Integer, default=0, nullable=False)
    track_id = Column(Integer, nullable=True)
    encrypted_screenshot_path = Column(String(500), nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    image_quality_score = Column(Float, default=0.0, nullable=False)
    image_quality_label = Column(String(24), default="Medium", nullable=False)
    similarity_score = Column(Float, default=0.0, nullable=False)
    bbox_json = Column(Text, default="[]", nullable=False)
    is_staged_demo = Column(Boolean, default=False, nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="sightings")


class CandidateMatch(Base):
    __tablename__ = "candidate_matches"

    id = Column(String(64), primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reference_evidence_id = Column(
        String(64), ForeignKey("reference_evidence.id", ondelete="CASCADE"), nullable=False
    )
    sighting_id = Column(
        String(64), ForeignKey("camera_sightings.id", ondelete="CASCADE"), nullable=False
    )
    similarity_score = Column(Float, default=0.0, nullable=False)
    rank_order = Column(Integer, default=1, nullable=False)
    verification_status = Column(String(32), default="pending_review", nullable=False, index=True)
    alert_message = Column(
        String(255),
        default="Possible visual match found. Human verification required.",
        nullable=False,
    )
    reviewed_by = Column(String(64), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    review_notes = Column(Text, default="", nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    investigation = relationship("Investigation", back_populates="candidate_matches")


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id = Column(String(64), primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    record_type = Column(String(32), nullable=False)  # reference | sighting
    source_ref_id = Column(String(64), nullable=False)
    camera_id = Column(String(64), default="", nullable=False)
    original_timestamp = Column(DateTime(timezone=True), nullable=False)
    recording_reference = Column(String(255), default="", nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    encrypted_file_path = Column(String(500), nullable=False)
    investigator_notes = Column(Text, default="", nullable=False)
    uploaded_by = Column(String(64), default="investigator", nullable=False)
    verification_status = Column(String(32), default="pending_review", nullable=False)
    demo_data = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class VerificationRecord(Base):
    __tablename__ = "verification_records"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(
        String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    candidate_match_id = Column(
        String(64), ForeignKey("candidate_matches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    previous_status = Column(String(32), nullable=False)
    new_status = Column(String(32), nullable=False)
    decision_notes = Column(Text, default="", nullable=False)
    verified_by = Column(String(64), nullable=False)
    verified_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    investigation_id = Column(String(64), nullable=True, index=True)
    actor_username = Column(String(64), nullable=False, index=True)
    actor_role = Column(String(64), nullable=False)
    action = Column(String(120), nullable=False, index=True)
    resource_type = Column(String(64), default="", nullable=False)
    resource_id = Column(String(64), default="", nullable=False)
    details_json = Column(Text, default="{}", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
