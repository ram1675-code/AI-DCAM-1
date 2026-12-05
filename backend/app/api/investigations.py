import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from ai_engine.reid.appearance_reid import AppearanceReIDEngine, assess_image_quality
from ai_engine.reid.multi_camera_search import search_recordings_for_appearance
from app.core.config import get_settings
from app.core.security import (
    ROLE_ADMIN,
    ROLE_INVESTIGATOR,
    normalize_role,
    require_roles,
    require_roles_query_token,
)
from app.core.vault import encrypt_and_store, read_decrypted
from app.database.session import get_db
from app.models.models import (
    AuditLog,
    Camera,
    CameraSighting,
    CandidateMatch,
    EvidenceRecord,
    Investigation,
    InvestigationPermission,
    PersonOfInterestRecord,
    RecordingArchive,
    ReferenceEvidence,
    User,
    VerificationRecord,
)
from app.schemas.trace_schemas import (
    InvestigationCreateRequest,
    InvestigationUpdateRequest,
    POICreateRequest,
    POIUpdateRequest,
    RecordingRegisterRequest,
    SearchExecutionRequest,
    SightingReviewRequest,
)
from app.services.report_pdf import build_investigation_pdf
from app.services.trace_demo_seed import DEMO_CAMERA_ZONES

logger = logging.getLogger("aidcam.trace")

router = APIRouter(tags=["DCAM TRACE Investigations"])

_reid_engine: Optional[AppearanceReIDEngine] = None


def get_reid_engine() -> AppearanceReIDEngine:
    global _reid_engine
    if _reid_engine is None:
        cfg = get_settings()
        _reid_engine = AppearanceReIDEngine(weights_dir=cfg.resolved_storage_dir / "weights")
    return _reid_engine


def _audit(
    db: Session,
    user: User,
    action: str,
    investigation_id: Optional[str] = None,
    resource_type: str = "",
    resource_id: str = "",
    details: Optional[Dict[str, Any]] = None,
) -> None:
    db.add(
        AuditLog(
            investigation_id=investigation_id,
            actor_username=user.username,
            actor_role=normalize_role(user.role),
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            details_json=json.dumps(details or {}),
        )
    )


def _check_case_access(
    db: Session,
    user: User,
    investigation_id: str,
    require_search: bool = False,
    require_verify: bool = False,
    require_export: bool = False,
) -> tuple[Investigation, Optional[InvestigationPermission]]:
    inv = db.query(Investigation).filter(Investigation.id == investigation_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation case not found.")

    role = normalize_role(user.role)
    perm = (
        db.query(InvestigationPermission)
        .filter(
            InvestigationPermission.investigation_id == investigation_id,
            InvestigationPermission.username == user.username,
            InvestigationPermission.revoked.is_(False),
        )
        .first()
    )

    if role == ROLE_ADMIN:
        return inv, perm

    if inv.investigator_username != user.username and perm is None:
        _audit(
            db,
            user,
            "trace.access_denied",
            investigation_id=investigation_id,
            resource_type="investigation",
            resource_id=investigation_id,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you are not authorized for this investigation case.",
        )

    if perm:
        if require_search and not perm.can_search:
            raise HTTPException(status_code=403, detail="Search permission revoked for this case.")
        if require_verify and not perm.can_verify:
            raise HTTPException(status_code=403, detail="Verification permission revoked for this case.")
        if require_export and not perm.can_export:
            raise HTTPException(status_code=403, detail="Report export permission revoked for this case.")

    return inv, perm


def _serialize_investigation(db: Session, inv: Investigation) -> Dict[str, Any]:
    perms = (
        db.query(InvestigationPermission)
        .filter(
            InvestigationPermission.investigation_id == inv.id,
            InvestigationPermission.revoked.is_(False),
        )
        .all()
    )
    allowed_cams = set()
    for p in perms:
        try:
            allowed_cams.update(json.loads(p.allowed_cameras_json or "[]"))
        except Exception:
            pass

    cand_count = db.query(CandidateMatch).filter(CandidateMatch.investigation_id == inv.id).count()
    verified_count = (
        db.query(CandidateMatch)
        .filter(
            CandidateMatch.investigation_id == inv.id,
            CandidateMatch.verification_status == "relevant_evidence",
        )
        .count()
    )
    ref_count = db.query(ReferenceEvidence).filter(ReferenceEvidence.investigation_id == inv.id).count()

    return {
        "id": inv.id,
        "case_reference": inv.case_reference,
        "category": inv.category,
        "incident_reference": inv.incident_reference,
        "description": inv.description,
        "investigator_username": inv.investigator_username,
        "authorization_reference": inv.authorization_reference,
        "search_start_date": inv.search_start_date.isoformat(),
        "search_end_date": inv.search_end_date.isoformat(),
        "status": inv.status,
        "location": inv.location,
        "reference_camera": inv.reference_camera,
        "demo_data": inv.demo_data,
        "retention_until": inv.retention_until.isoformat() if inv.retention_until else None,
        "allowed_cameras": sorted(allowed_cams),
        "reference_count": ref_count,
        "candidate_count": cand_count,
        "verified_count": verified_count,
        "created_by": inv.created_by,
        "created_at": inv.created_at.isoformat(),
    }


def _serialize_match(
    db: Session,
    match: CandidateMatch,
    sighting: CameraSighting,
) -> Dict[str, Any]:
    return {
        "id": match.id,
        "investigation_id": match.investigation_id,
        "reference_evidence_id": match.reference_evidence_id,
        "sighting_id": sighting.id,
        "camera_id": sighting.camera_id,
        "camera_location": sighting.camera_location,
        "recording_ref": sighting.recording_ref,
        "sighting_timestamp": sighting.sighting_timestamp.isoformat(),
        "frame_index": sighting.frame_index,
        "track_id": sighting.track_id,
        "similarity_score": match.similarity_score,
        "rank_order": match.rank_order,
        "image_quality_score": sighting.image_quality_score,
        "image_quality_label": sighting.image_quality_label,
        "verification_status": match.verification_status,
        "alert_message": match.alert_message,
        "sha256_hash": sighting.sha256_hash,
        "screenshot_url": f"/api/investigations/{match.investigation_id}/sightings/{sighting.id}/image",
        "is_staged_demo": sighting.is_staged_demo,
        "demo_data": match.demo_data,
        "reviewed_by": match.reviewed_by,
        "reviewed_at": match.reviewed_at.isoformat() if match.reviewed_at else None,
        "review_notes": match.review_notes,
        "created_at": match.created_at.isoformat(),
    }


@router.get("/api/investigations/dashboard")
def investigation_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    role = normalize_role(current_user.role)
    if role == ROLE_ADMIN:
        cases = db.query(Investigation).all()
    else:
        perm_ids = {
            p.investigation_id
            for p in db.query(InvestigationPermission)
            .filter(
                InvestigationPermission.username == current_user.username,
                InvestigationPermission.revoked.is_(False),
            )
            .all()
        }
        cases = (
            db.query(Investigation)
            .filter(
                (Investigation.investigator_username == current_user.username)
                | (Investigation.id.in_(perm_ids))
            )
            .all()
        )

    case_ids = [c.id for c in cases]
    active_cases = sum(1 for c in cases if c.status == "active")
    awaiting_review_cases = sum(1 for c in cases if c.status == "awaiting_review")
    closed_cases = sum(1 for c in cases if c.status == "closed")

    if case_ids:
        total_sightings = (
            db.query(CandidateMatch).filter(CandidateMatch.investigation_id.in_(case_ids)).count()
        )
        pending_sightings = (
            db.query(CandidateMatch)
            .filter(
                CandidateMatch.investigation_id.in_(case_ids),
                CandidateMatch.verification_status == "pending_review",
            )
            .count()
        )
        verified_evidence = (
            db.query(CandidateMatch)
            .filter(
                CandidateMatch.investigation_id.in_(case_ids),
                CandidateMatch.verification_status == "relevant_evidence",
            )
            .count()
        )
        recent_activity = (
            db.query(AuditLog)
            .filter(
                (AuditLog.investigation_id.in_(case_ids))
                | (AuditLog.actor_username == current_user.username)
            )
            .order_by(AuditLog.created_at.desc())
            .limit(12)
            .all()
        )
    else:
        total_sightings = 0
        pending_sightings = 0
        verified_evidence = 0
        recent_activity = (
            db.query(AuditLog)
            .filter(AuditLog.actor_username == current_user.username)
            .order_by(AuditLog.created_at.desc())
            .limit(12)
            .all()
        )

    return {
        "total_cases": len(cases),
        "active_cases": active_cases,
        "cases_awaiting_review": awaiting_review_cases,
        "closed_cases": closed_cases,
        "candidate_sightings": total_sightings,
        "pending_candidate_sightings": pending_sightings,
        "verified_evidence_records": verified_evidence,
        "recent_activity": [
            {
                "id": log.id,
                "investigation_id": log.investigation_id,
                "actor_username": log.actor_username,
                "actor_role": log.actor_role,
                "action": log.action,
                "resource_type": log.resource_type,
                "resource_id": log.resource_id,
                "created_at": log.created_at.isoformat(),
            }
            for log in recent_activity
        ],
    }


@router.get("/api/investigations/cameras/authorized")
def list_authorized_cameras_for_trace(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    cams = db.query(Camera).order_by(Camera.id.asc()).all()
    items = [
        {
            "id": c.id,
            "name": c.name,
            "location": c.location,
            "status": c.status,
            "map_x": c.map_x,
            "map_y": c.map_y,
            "demo_data": False,
        }
        for c in cams
    ]
    existing_ids = {c["id"] for c in items}
    for d in DEMO_CAMERA_ZONES:
        if d["camera_id"] not in existing_ids:
            items.append(
                {
                    "id": d["camera_id"],
                    "name": d["name"],
                    "location": d["location"],
                    "status": "demo",
                    "map_x": d["map_x"],
                    "map_y": d["map_y"],
                    "demo_data": True,
                }
            )
    return items


def _authorized_case_ids(db: Session, user: User) -> List[str]:
    role = normalize_role(user.role)
    if role == ROLE_ADMIN:
        return [c.id for c in db.query(Investigation).all()]
    perm_ids = {
        p.investigation_id
        for p in db.query(InvestigationPermission)
        .filter(
            InvestigationPermission.username == user.username,
            InvestigationPermission.revoked.is_(False),
        )
        .all()
    }
    cases = (
        db.query(Investigation)
        .filter(
            (Investigation.investigator_username == user.username)
            | (Investigation.id.in_(perm_ids))
        )
        .all()
    )
    return [c.id for c in cases]


@router.get("/api/investigations/pois/all")
def list_all_authorized_pois(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    case_ids = _authorized_case_ids(db, current_user)
    if not case_ids:
        return []
    pois = (
        db.query(PersonOfInterestRecord)
        .filter(PersonOfInterestRecord.investigation_id.in_(case_ids))
        .order_by(PersonOfInterestRecord.created_at.desc())
        .all()
    )
    refs_by_poi = {
        r.poi_id: r
        for r in db.query(ReferenceEvidence)
        .filter(ReferenceEvidence.investigation_id.in_(case_ids), ReferenceEvidence.poi_id.isnot(None))
        .all()
    }
    refs_by_case = {
        r.investigation_id: r
        for r in db.query(ReferenceEvidence)
        .filter(ReferenceEvidence.investigation_id.in_(case_ids))
        .all()
    }
    out = []
    for p in pois:
        ref = refs_by_poi.get(p.id) or refs_by_case.get(p.investigation_id)
        out.append(
            {
                "id": p.id,
                "investigation_id": p.investigation_id,
                "poi_label": p.poi_label,
                "person_name": p.person_name or p.poi_label,
                "case_reference": p.case_reference,
                "category": p.category,
                "description": p.description,
                "authorization_reference": p.authorization_reference,
                "search_permissions_summary": p.search_permissions_summary,
                "status": p.status,
                "demo_data": p.demo_data,
                "image_url": (
                    f"/api/investigations/{p.investigation_id}/reference/{ref.id}/image"
                    if ref
                    else None
                ),
                "created_by": p.created_by,
                "created_at": p.created_at.isoformat(),
            }
        )
    return out


@router.get("/api/investigations/evidence/all")
def list_all_authorized_evidence(
    investigation_id: Optional[str] = Query(default=None),
    record_type: Optional[str] = Query(default=None),
    camera_id: Optional[str] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    case_ids = _authorized_case_ids(db, current_user)
    if not case_ids:
        return []
    q = db.query(EvidenceRecord).filter(EvidenceRecord.investigation_id.in_(case_ids))
    if investigation_id and investigation_id != "all":
        q = q.filter(EvidenceRecord.investigation_id == investigation_id)
    if record_type and record_type != "all":
        q = q.filter(EvidenceRecord.record_type == record_type)
    if camera_id and camera_id != "all":
        q = q.filter(EvidenceRecord.camera_id == camera_id)
    if verification_status and verification_status != "all":
        q = q.filter(EvidenceRecord.verification_status == verification_status)

    records = q.order_by(EvidenceRecord.original_timestamp.desc()).all()
    items = [
        {
            "id": r.id,
            "investigation_id": r.investigation_id,
            "record_type": r.record_type,
            "source_ref_id": r.source_ref_id,
            "camera_id": r.camera_id,
            "original_timestamp": r.original_timestamp.isoformat(),
            "recording_reference": r.recording_reference,
            "sha256_hash": r.sha256_hash,
            "investigator_notes": r.investigator_notes,
            "uploaded_by": r.uploaded_by,
            "verification_status": r.verification_status,
            "demo_data": r.demo_data,
            "image_url": (
                f"/api/investigations/{r.investigation_id}/reference/{r.source_ref_id}/image"
                if r.record_type == "reference"
                else f"/api/investigations/{r.investigation_id}/sightings/{r.source_ref_id}/image"
            ),
            "created_at": r.created_at.isoformat(),
        }
        for r in records
    ]
    if search and search.strip():
        needle = search.strip().lower()
        items = [
            it
            for it in items
            if needle in it["id"].lower()
            or needle in it["investigation_id"].lower()
            or needle in it["camera_id"].lower()
            or needle in it["investigator_notes"].lower()
            or needle in it["sha256_hash"].lower()
        ]
    return items


@router.get("/api/investigations/reports/list")
def list_investigation_reports_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    case_ids = _authorized_case_ids(db, current_user)
    if not case_ids:
        return []
    cases = (
        db.query(Investigation)
        .filter(Investigation.id.in_(case_ids))
        .order_by(Investigation.id.asc())
        .all()
    )
    summaries = []
    for inv in cases:
        matches = (
            db.query(CandidateMatch)
            .filter(CandidateMatch.investigation_id == inv.id)
            .all()
        )
        # Keep the 5 primary demo cases (CASE-DCAM-001..005) plus any real/custom investigations
        if inv.demo_data and inv.id not in {
            "CASE-DCAM-001",
            "CASE-DCAM-002",
            "CASE-DCAM-003",
            "CASE-DCAM-004",
            "CASE-DCAM-005",
        }:
            continue
        verified = sum(1 for m in matches if m.verification_status == "relevant_evidence")
        inconclusive = sum(1 for m in matches if m.verification_status == "inconclusive")
        pending = sum(1 for m in matches if m.verification_status == "pending_review")
        summaries.append(
            {
                "report_id": f"RPT-{inv.id}",
                "investigation_id": inv.id,
                "case_reference": inv.case_reference,
                "category": inv.category,
                "investigator": inv.investigator_username,
                "date_generated": inv.updated_at.isoformat(),
                "candidate_sightings": len(matches),
                "verification_summary": f"{verified} verified, {inconclusive} inconclusive, {pending} pending",
                "status": inv.status,
                "demo_data": inv.demo_data,
            }
        )
    return summaries


@router.get("/api/investigations/recordings")
def list_available_recordings(
    camera_id: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    q = db.query(RecordingArchive)
    if camera_id:
        q = q.filter(RecordingArchive.camera_id == camera_id)
    recs = q.order_by(RecordingArchive.recorded_at.desc()).all()
    return [
        {
            "id": r.id,
            "camera_id": r.camera_id,
            "camera_location": r.camera_location,
            "title": r.title,
            "file_path": r.file_path,
            "recorded_at": r.recorded_at.isoformat(),
            "duration_seconds": r.duration_seconds,
            "is_staged_demo": r.is_staged_demo,
        }
        for r in recs
    ]


@router.post("/api/investigations/recordings/register", status_code=status.HTTP_201_CREATED)
def register_recording_source(
    payload: RecordingRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    cam = db.query(Camera).filter(Camera.id == payload.camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera ID not found.")
    cfg = get_settings()
    project_root = cfg.resolved_storage_dir.parent
    raw_path = Path(payload.file_path)
    resolved = raw_path if raw_path.is_absolute() else (project_root / raw_path).resolve()
    if not resolved.exists():
        raise HTTPException(status_code=400, detail=f"Recording file does not exist: {payload.file_path}")

    rec = RecordingArchive(
        id=f"REC-{uuid.uuid4().hex[:8].upper()}",
        camera_id=cam.id,
        camera_location=cam.location,
        title=payload.title.strip(),
        file_path=str(resolved),
        recorded_at=payload.recorded_at
        if payload.recorded_at.tzinfo
        else payload.recorded_at.replace(tzinfo=timezone.utc),
        duration_seconds=payload.duration_seconds,
        is_staged_demo=payload.is_staged_demo,
    )
    db.add(rec)
    _audit(
        db,
        current_user,
        "trace.recording_registered",
        resource_type="recording",
        resource_id=rec.id,
        details={"camera_id": cam.id, "title": rec.title, "is_staged_demo": rec.is_staged_demo},
    )
    db.commit()
    return {"id": rec.id, "camera_id": rec.camera_id, "title": rec.title}


@router.get("/api/investigations")
def list_investigations(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    role = normalize_role(current_user.role)
    if role == ROLE_ADMIN:
        cases = db.query(Investigation).order_by(Investigation.created_at.desc()).all()
    else:
        perm_ids = {
            p.investigation_id
            for p in db.query(InvestigationPermission)
            .filter(
                InvestigationPermission.username == current_user.username,
                InvestigationPermission.revoked.is_(False),
            )
            .all()
        }
        cases = (
            db.query(Investigation)
            .filter(
                (Investigation.investigator_username == current_user.username)
                | (Investigation.id.in_(perm_ids))
            )
            .order_by(Investigation.created_at.desc())
            .all()
        )
    return [_serialize_investigation(db, c) for c in cases]


@router.post("/api/investigations", status_code=status.HTTP_201_CREATED)
def create_investigation(
    payload: InvestigationCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    if payload.search_end_date < payload.search_start_date:
        raise HTTPException(
            status_code=400, detail="search_end_date must be after search_start_date."
        )
    if not payload.authorization_reference.strip():
        raise HTTPException(
            status_code=400,
            detail="Legal authorization reference is required before creating an investigation.",
        )

    cfg = get_settings()
    now = datetime.now(timezone.utc)
    inv_id = f"INV-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    investigator = (payload.investigator_username or current_user.username).strip()
    retention_days = payload.retention_days or cfg.TRACE_RETENTION_DAYS

    inv = Investigation(
        id=inv_id,
        case_reference=payload.case_reference.strip(),
        category=payload.category.strip(),
        incident_reference=payload.incident_reference.strip(),
        description=payload.description.strip(),
        investigator_username=investigator,
        authorization_reference=payload.authorization_reference.strip(),
        search_start_date=payload.search_start_date
        if payload.search_start_date.tzinfo
        else payload.search_start_date.replace(tzinfo=timezone.utc),
        search_end_date=payload.search_end_date
        if payload.search_end_date.tzinfo
        else payload.search_end_date.replace(tzinfo=timezone.utc),
        status="active",
        retention_until=now + timedelta(days=retention_days),
        created_by=current_user.username,
    )
    db.add(inv)
    db.flush()

    allowed_cams = [c.strip() for c in payload.allowed_cameras if c.strip()]
    db.add(
        InvestigationPermission(
            investigation_id=inv_id,
            username=investigator,
            allowed_cameras_json=json.dumps(allowed_cams),
            can_search=True,
            can_verify=True,
            can_export=True,
            granted_by=current_user.username,
        )
    )

    # Create initial neutral Person of Interest record scoped to this case
    poi = PersonOfInterestRecord(
        id=f"POI-{uuid.uuid4().hex[:6].upper()}",
        investigation_id=inv_id,
        poi_label="Person of Interest #1",
        case_reference=inv.case_reference,
        category=inv.category,
        description=payload.poi_description.strip() or "Case-scoped appearance inquiry subject.",
        authorization_reference=inv.authorization_reference,
        search_permissions_summary=f"Authorized cameras: {', '.join(allowed_cams) or 'None assigned'}",
        status="active",
        created_by=current_user.username,
    )
    db.add(poi)

    _audit(
        db,
        current_user,
        "trace.investigation_created",
        investigation_id=inv_id,
        resource_type="investigation",
        resource_id=inv_id,
        details={
            "case_reference": inv.case_reference,
            "authorization_reference": inv.authorization_reference,
            "allowed_cameras": allowed_cams,
        },
    )
    db.commit()
    db.refresh(inv)
    return _serialize_investigation(db, inv)


@router.get("/api/investigations/{investigation_id}")
def get_investigation(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    pois = (
        db.query(PersonOfInterestRecord)
        .filter(PersonOfInterestRecord.investigation_id == inv.id)
        .order_by(PersonOfInterestRecord.created_at.asc())
        .all()
    )
    refs = (
        db.query(ReferenceEvidence)
        .filter(ReferenceEvidence.investigation_id == inv.id)
        .order_by(ReferenceEvidence.created_at.desc())
        .all()
    )
    return {
        **_serialize_investigation(db, inv),
        "poi_records": [
            {
                "id": p.id,
                "investigation_id": p.investigation_id,
                "poi_label": p.poi_label,
                "case_reference": p.case_reference,
                "category": p.category,
                "description": p.description,
                "authorization_reference": p.authorization_reference,
                "search_permissions_summary": p.search_permissions_summary,
                "status": p.status,
                "created_by": p.created_by,
                "created_at": p.created_at.isoformat(),
            }
            for p in pois
        ],
        "reference_evidence": [
            {
                "id": r.id,
                "investigation_id": r.investigation_id,
                "poi_id": r.poi_id,
                "filename": r.filename,
                "sha256_hash": r.sha256_hash,
                "quality_score": r.quality_score,
                "quality_label": r.quality_label,
                "notes": r.notes,
                "image_url": f"/api/investigations/{inv.id}/reference/{r.id}/image",
                "uploaded_by": r.uploaded_by,
                "created_at": r.created_at.isoformat(),
            }
            for r in refs
        ],
    }


@router.patch("/api/investigations/{investigation_id}")
def update_investigation(
    investigation_id: str,
    payload: InvestigationUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    if payload.status is not None:
        inv.status = payload.status
    if payload.description is not None:
        inv.description = payload.description.strip()
    if payload.authorization_reference is not None:
        inv.authorization_reference = payload.authorization_reference.strip()

    _audit(
        db,
        current_user,
        "trace.investigation_updated",
        investigation_id=inv.id,
        resource_type="investigation",
        resource_id=inv.id,
        details=payload.model_dump(exclude_none=True),
    )
    db.commit()
    db.refresh(inv)
    return _serialize_investigation(db, inv)


@router.get("/api/investigations/{investigation_id}/pois")
def list_case_pois(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    pois = (
        db.query(PersonOfInterestRecord)
        .filter(PersonOfInterestRecord.investigation_id == inv.id)
        .order_by(PersonOfInterestRecord.created_at.asc())
        .all()
    )
    return [
        {
            "id": p.id,
            "investigation_id": p.investigation_id,
            "poi_label": p.poi_label,
            "case_reference": p.case_reference,
            "category": p.category,
            "description": p.description,
            "authorization_reference": p.authorization_reference,
            "search_permissions_summary": p.search_permissions_summary,
            "status": p.status,
            "created_by": p.created_by,
            "created_at": p.created_at.isoformat(),
        }
        for p in pois
    ]


@router.post("/api/investigations/{investigation_id}/pois", status_code=status.HTTP_201_CREATED)
def add_case_poi(
    investigation_id: str,
    payload: POICreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, perm = _check_case_access(db, current_user, investigation_id)
    allowed = []
    if perm:
        try:
            allowed = json.loads(perm.allowed_cameras_json or "[]")
        except Exception:
            allowed = []
    poi = PersonOfInterestRecord(
        id=f"POI-{uuid.uuid4().hex[:6].upper()}",
        investigation_id=inv.id,
        poi_label=payload.poi_label.strip(),
        person_name=payload.person_name.strip() if payload.person_name else payload.poi_label.strip(),
        case_reference=inv.case_reference,
        category=inv.category,
        description=payload.description.strip(),
        authorization_reference=inv.authorization_reference,
        search_permissions_summary=f"Authorized cameras: {', '.join(allowed) or 'Admin/Scoped'}",
        status="active",
        created_by=current_user.username,
    )
    db.add(poi)
    _audit(
        db,
        current_user,
        "trace.poi_created",
        investigation_id=inv.id,
        resource_type="poi",
        resource_id=poi.id,
    )
    db.commit()
    return {"id": poi.id, "poi_label": poi.poi_label, "investigation_id": inv.id}


@router.patch("/api/investigations/{investigation_id}/pois/{poi_id}")
def update_case_poi(
    investigation_id: str,
    poi_id: str,
    payload: POIUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    poi = (
        db.query(PersonOfInterestRecord)
        .filter(
            PersonOfInterestRecord.id == poi_id,
            PersonOfInterestRecord.investigation_id == inv.id,
        )
        .first()
    )
    if not poi:
        raise HTTPException(status_code=404, detail="Person of Interest record not found.")

    if payload.poi_label is not None:
        poi.poi_label = payload.poi_label.strip()
    if payload.person_name is not None:
        poi.person_name = payload.person_name.strip()
    if payload.description is not None:
        poi.description = payload.description.strip()
    if payload.status is not None:
        poi.status = payload.status

    _audit(
        db,
        current_user,
        "trace.poi_updated",
        investigation_id=inv.id,
        resource_type="poi",
        resource_id=poi.id,
        details=payload.model_dump(exclude_none=True),
    )
    db.commit()
    return {
        "id": poi.id,
        "investigation_id": poi.investigation_id,
        "poi_label": poi.poi_label,
        "person_name": poi.person_name,
        "description": poi.description,
        "status": poi.status,
    }


@router.post("/api/investigations/{investigation_id}/evidence", status_code=status.HTTP_201_CREATED)
async def upload_reference_evidence(
    investigation_id: str,
    file: UploadFile = File(...),
    poi_id: Optional[str] = Form(default=None),
    notes: str = Form(default=""),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)

    raw_bytes = await file.read()
    if not raw_bytes or len(raw_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Invalid file size (must be >0 and <=15MB).")

    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid image.")

    reid = get_reid_engine()
    person_crop, _ = reid.locate_person_crop(bgr)
    qual = assess_image_quality(person_crop)
    if not qual.acceptable:
        raise HTTPException(status_code=400, detail=f"Image quality check failed: {qual.reason}")

    embedding = reid.extract_appearance_embedding(person_crop)

    cfg = get_settings()
    ref_id = f"REF-{uuid.uuid4().hex[:8].upper()}"
    safe_name = Path(file.filename or "reference.jpg").name
    rel_enc_path, sha_hex = encrypt_and_store(
        cfg.resolved_vault_dir, inv.id, "reference", f"{ref_id}_{safe_name}", raw_bytes
    )

    ref = ReferenceEvidence(
        id=ref_id,
        investigation_id=inv.id,
        poi_id=poi_id,
        filename=safe_name,
        encrypted_path=rel_enc_path,
        sha256_hash=sha_hex,
        quality_score=qual.score,
        quality_label=qual.label,
        embedding_json=json.dumps(embedding),
        notes=notes.strip(),
        uploaded_by=current_user.username,
    )
    db.add(ref)
    db.add(
        EvidenceRecord(
            id=f"EVR-{uuid.uuid4().hex[:8].upper()}",
            investigation_id=inv.id,
            record_type="reference",
            source_ref_id=ref_id,
            camera_id="REFERENCE",
            original_timestamp=datetime.now(timezone.utc),
            recording_reference=safe_name,
            sha256_hash=sha_hex,
            encrypted_file_path=rel_enc_path,
            investigator_notes=notes.strip() or "Case-scoped Person of Interest reference photograph.",
        )
    )
    _audit(
        db,
        current_user,
        "trace.reference_uploaded",
        investigation_id=inv.id,
        resource_type="reference_evidence",
        resource_id=ref_id,
        details={"quality": qual.label, "sha256": sha_hex},
    )
    db.commit()

    return {
        "id": ref.id,
        "investigation_id": inv.id,
        "filename": ref.filename,
        "quality_score": ref.quality_score,
        "quality_label": ref.quality_label,
        "sha256_hash": ref.sha256_hash,
        "image_url": f"/api/investigations/{inv.id}/reference/{ref.id}/image",
    }


@router.get("/api/investigations/{investigation_id}/reference/{ref_id}/image")
def get_decrypted_reference_image(
    investigation_id: str,
    ref_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles_query_token(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    _check_case_access(db, current_user, investigation_id)
    ref = (
        db.query(ReferenceEvidence)
        .filter(
            ReferenceEvidence.id == ref_id,
            ReferenceEvidence.investigation_id == investigation_id,
        )
        .first()
    )
    if not ref:
        raise HTTPException(status_code=404, detail="Reference evidence not found.")
    cfg = get_settings()
    try:
        raw = read_decrypted(cfg.resolved_vault_dir, ref.encrypted_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Encrypted file missing.") from exc
    return Response(content=raw, media_type="image/jpeg")


@router.get("/api/investigations/{investigation_id}/sightings/{sighting_id}/image")
def get_decrypted_sighting_image(
    investigation_id: str,
    sighting_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles_query_token(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    _check_case_access(db, current_user, investigation_id)
    sight = (
        db.query(CameraSighting)
        .filter(
            CameraSighting.id == sighting_id,
            CameraSighting.investigation_id == investigation_id,
        )
        .first()
    )
    if not sight:
        raise HTTPException(status_code=404, detail="Sighting evidence not found.")
    cfg = get_settings()
    try:
        raw = read_decrypted(cfg.resolved_vault_dir, sight.encrypted_screenshot_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Encrypted sighting file missing.") from exc
    return Response(content=raw, media_type="image/jpeg")


@router.post("/api/investigations/{investigation_id}/search")
def execute_authorized_visual_search(
    investigation_id: str,
    payload: SearchExecutionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, perm = _check_case_access(db, current_user, investigation_id, require_search=True)
    if not inv.authorization_reference.strip():
        raise HTTPException(
            status_code=403,
            detail="Authorization reference required before running visual search.",
        )

    ref = (
        db.query(ReferenceEvidence)
        .filter(
            ReferenceEvidence.id == payload.reference_evidence_id,
            ReferenceEvidence.investigation_id == inv.id,
        )
        .first()
    )
    if not ref:
        raise HTTPException(status_code=404, detail="Reference evidence not found in this case.")

    role = normalize_role(current_user.role)
    permitted_cameras: Optional[set[str]] = None
    if role != ROLE_ADMIN:
        if not perm:
            raise HTTPException(status_code=403, detail="No case search permissions found.")
        try:
            permitted_cameras = set(json.loads(perm.allowed_cameras_json or "[]"))
        except Exception:
            permitted_cameras = set()
        if not permitted_cameras:
            raise HTTPException(
                status_code=403,
                detail="No cameras are authorized for this investigation.",
            )

    requested_cameras = {c.strip() for c in payload.camera_ids if c.strip()}
    if permitted_cameras is not None:
        if requested_cameras:
            unauthorized = requested_cameras - permitted_cameras
            if unauthorized:
                _audit(
                    db,
                    current_user,
                    "trace.unauthorized_camera_search_blocked",
                    investigation_id=inv.id,
                    details={"unauthorized_cameras": sorted(unauthorized)},
                )
                db.commit()
                raise HTTPException(
                    status_code=403,
                    detail=f"Unauthorized camera search requested: {', '.join(sorted(unauthorized))}",
                )
            search_cameras = requested_cameras
        else:
            search_cameras = permitted_cameras
    else:
        search_cameras = requested_cameras

    start_dt = payload.start_date or inv.search_start_date
    end_dt = payload.end_date or inv.search_end_date
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)
    if end_dt.tzinfo is None:
        end_dt = end_dt.replace(tzinfo=timezone.utc)

    q = db.query(RecordingArchive).filter(
        RecordingArchive.recorded_at >= start_dt,
        RecordingArchive.recorded_at <= end_dt,
    )
    if search_cameras:
        q = q.filter(RecordingArchive.camera_id.in_(search_cameras))
    if payload.recording_ids:
        q = q.filter(RecordingArchive.id.in_(payload.recording_ids))

    recordings = q.order_by(RecordingArchive.recorded_at.asc()).all()
    if not recordings:
        if inv.demo_data:
            demo_rows = (
                db.query(CandidateMatch, CameraSighting)
                .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
                .filter(
                    CandidateMatch.investigation_id == inv.id,
                    CandidateMatch.similarity_score >= payload.min_similarity,
                )
                .order_by(CandidateMatch.similarity_score.desc())
                .all()
            )
            if search_cameras:
                demo_rows = [(m, s) for m, s in demo_rows if s.camera_id in search_cameras]
            _audit(
                db,
                current_user,
                "trace.visual_search_demo",
                investigation_id=inv.id,
                resource_type="reference_evidence",
                resource_id=ref.id,
                details={"demo_data": True, "cameras": sorted(search_cameras), "matches": len(demo_rows)},
            )
            db.commit()
            return {
                "investigation_id": inv.id,
                "searched_cameras": sorted(search_cameras),
                "searched_recordings": len(search_cameras),
                "matches_found": len(demo_rows),
                "is_demo_result": True,
                "notice": "DEMONSTRATION RESULT - NOT REAL AI DETECTION. Sample candidates shown for demonstration only; human verification required.",
                "candidates": [_serialize_match(db, m, s) for m, s in demo_rows],
            }

        _audit(
            db,
            current_user,
            "trace.search_executed_no_recordings",
            investigation_id=inv.id,
            details={"cameras": sorted(search_cameras)},
        )
        db.commit()
        return {
            "investigation_id": inv.id,
            "searched_cameras": sorted(search_cameras),
            "searched_recordings": 0,
            "matches_found": 0,
            "is_demo_result": False,
            "notice": "No authorized recordings matched the selected cameras and date window. Absence of results is not proof of absence.",
            "candidates": [],
        }

    ref_embedding = json.loads(ref.embedding_json or "[]")
    cfg = get_settings()
    reid = get_reid_engine()

    hits = search_recordings_for_appearance(
        reference_embedding=ref_embedding,
        recordings=[
            {
                "id": r.id,
                "camera_id": r.camera_id,
                "camera_location": r.camera_location,
                "title": r.title,
                "file_path": r.file_path,
                "recorded_at": r.recorded_at,
                "is_staged_demo": r.is_staged_demo,
            }
            for r in recordings
        ],
        reid_engine=reid,
        weights_dir=cfg.resolved_storage_dir / "weights",
        min_similarity=payload.min_similarity,
    )

    created_matches = []
    for rank, hit in enumerate(hits, start=1):
        sight_id = f"SGT-{uuid.uuid4().hex[:8].upper()}"
        match_id = f"MAT-{uuid.uuid4().hex[:8].upper()}"
        rel_enc, sha_hex = encrypt_and_store(
            cfg.resolved_vault_dir,
            inv.id,
            "sightings",
            f"{sight_id}_{hit.camera_id}.jpg",
            hit.annotated_jpeg,
        )

        sight = CameraSighting(
            id=sight_id,
            investigation_id=inv.id,
            camera_id=hit.camera_id,
            camera_location=hit.camera_location,
            recording_ref=hit.recording_ref,
            sighting_timestamp=hit.sighting_timestamp,
            frame_index=hit.frame_index,
            track_id=hit.track_id,
            encrypted_screenshot_path=rel_enc,
            sha256_hash=sha_hex,
            image_quality_score=hit.quality_score,
            image_quality_label=hit.quality_label,
            similarity_score=hit.similarity_score,
            bbox_json=json.dumps([round(float(v), 1) for v in hit.bbox]),
            is_staged_demo=hit.is_staged_demo,
        )
        db.add(sight)
        db.flush()

        match = CandidateMatch(
            id=match_id,
            investigation_id=inv.id,
            reference_evidence_id=ref.id,
            sighting_id=sight_id,
            similarity_score=hit.similarity_score,
            rank_order=rank,
            verification_status="pending_review",
            alert_message="Possible visual match found. Human verification required.",
        )
        db.add(match)
        db.add(
            EvidenceRecord(
                id=f"EVR-{uuid.uuid4().hex[:8].upper()}",
                investigation_id=inv.id,
                record_type="sighting",
                source_ref_id=sight_id,
                camera_id=hit.camera_id,
                original_timestamp=hit.sighting_timestamp,
                recording_reference=hit.recording_ref,
                sha256_hash=sha_hex,
                encrypted_file_path=rel_enc,
                investigator_notes="Automated candidate appearance sighting (unverified).",
            )
        )
        created_matches.append((match, sight))

    if created_matches and inv.status == "active":
        inv.status = "awaiting_review"

    _audit(
        db,
        current_user,
        "trace.visual_search_executed",
        investigation_id=inv.id,
        resource_type="reference_evidence",
        resource_id=ref.id,
        details={
            "cameras": sorted(search_cameras),
            "recordings_scanned": len(recordings),
            "candidates_found": len(created_matches),
            "min_similarity": payload.min_similarity,
        },
    )
    db.commit()

    return {
        "investigation_id": inv.id,
        "searched_cameras": sorted(search_cameras),
        "searched_recordings": len(recordings),
        "matches_found": len(created_matches),
        "notice": (
            "Possible visual matches found. Human verification required."
            if created_matches
            else "No candidate appearances exceeded the similarity threshold. A missing result is not proof of absence."
        ),
        "candidates": [_serialize_match(db, m, s) for m, s in created_matches],
    }


@router.get("/api/investigations/{investigation_id}/sightings")
def list_case_sightings(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    rows = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.investigation_id == inv.id)
        .order_by(CandidateMatch.similarity_score.desc(), CameraSighting.sighting_timestamp.asc())
        .all()
    )
    return [_serialize_match(db, m, s) for m, s in rows]


@router.get("/api/sightings/{match_id}")
def get_sighting_detail(
    match_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    row = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.id == match_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Candidate sighting not found.")
    match, sight = row
    _check_case_access(db, current_user, match.investigation_id)

    verifs = (
        db.query(VerificationRecord)
        .filter(VerificationRecord.candidate_match_id == match.id)
        .order_by(VerificationRecord.verified_at.desc())
        .all()
    )
    return {
        **_serialize_match(db, match, sight),
        "verification_history": [
            {
                "id": v.id,
                "previous_status": v.previous_status,
                "new_status": v.new_status,
                "decision_notes": v.decision_notes,
                "verified_by": v.verified_by,
                "verified_at": v.verified_at.isoformat(),
            }
            for v in verifs
        ],
    }


@router.patch("/api/sightings/{match_id}/review")
def review_candidate_sighting(
    match_id: str,
    payload: SightingReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    row = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.id == match_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Candidate sighting not found.")
    match, sight = row
    _check_case_access(db, current_user, match.investigation_id, require_verify=True)

    prev_status = match.verification_status
    match.verification_status = payload.verification_status
    match.review_notes = payload.review_notes.strip()
    match.reviewed_by = current_user.username
    match.reviewed_at = datetime.now(timezone.utc)

    db.add(
        VerificationRecord(
            investigation_id=match.investigation_id,
            candidate_match_id=match.id,
            previous_status=prev_status,
            new_status=payload.verification_status,
            decision_notes=payload.review_notes.strip(),
            verified_by=current_user.username,
        )
    )
    _audit(
        db,
        current_user,
        "trace.candidate_verified",
        investigation_id=match.investigation_id,
        resource_type="candidate_match",
        resource_id=match.id,
        details={"from": prev_status, "to": payload.verification_status},
    )
    db.commit()
    db.refresh(match)
    return _serialize_match(db, match, sight)


@router.get("/api/investigations/{investigation_id}/timeline")
def get_investigation_timeline(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, perm = _check_case_access(db, current_user, investigation_id)
    entries: List[Dict[str, Any]] = []

    if inv.incident_reference:
        entries.append(
            {
                "entry_id": f"INC-REF-{inv.id}",
                "timestamp": inv.search_start_date.isoformat(),
                "camera_id": "INCIDENT-ORIGIN",
                "camera_location": inv.incident_reference,
                "event_type": "original_incident_reference",
                "title": f"Original Incident Evidence Reference ({inv.incident_reference})",
                "verification_status": "source_reference",
                "notes": inv.description,
            }
        )

    rows = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.investigation_id == inv.id)
        .order_by(CameraSighting.sighting_timestamp.asc())
        .all()
    )
    cameras_with_hits = set()
    for match, sight in rows:
        cameras_with_hits.add(sight.camera_id)
        entries.append(
            {
                "entry_id": match.id,
                "match_id": match.id,
                "sighting_id": sight.id,
                "timestamp": sight.sighting_timestamp.isoformat(),
                "camera_id": sight.camera_id,
                "camera_location": sight.camera_location,
                "event_type": "candidate_sighting",
                "title": f"{sight.camera_id} - Candidate sighting (Similarity {round(match.similarity_score * 100)}%)",
                "similarity_score": match.similarity_score,
                "image_quality_label": sight.image_quality_label,
                "verification_status": match.verification_status,
                "screenshot_url": f"/api/investigations/{inv.id}/sightings/{sight.id}/image",
                "notes": match.review_notes,
            }
        )

    # Note authorized cameras that yielded no candidate sightings (without inferring absence)
    if perm:
        try:
            allowed_cams = json.loads(perm.allowed_cameras_json or "[]")
        except Exception:
            allowed_cams = []
        for cam_id in allowed_cams:
            if cam_id not in cameras_with_hits:
                entries.append(
                    {
                        "entry_id": f"NO-CAND-{cam_id}",
                        "timestamp": inv.search_end_date.isoformat(),
                        "camera_id": cam_id,
                        "camera_location": "Authorized Camera",
                        "event_type": "no_candidate_found",
                        "title": f"{cam_id} - No candidate found",
                        "verification_status": "informational",
                        "notes": "No visual candidate exceeded threshold. Missing results do not prove absence.",
                    }
                )

    # Include verification review events chronologically on the timeline
    verifs = (
        db.query(VerificationRecord)
        .filter(VerificationRecord.investigation_id == inv.id)
        .order_by(VerificationRecord.verified_at.asc())
        .all()
    )
    for v in verifs:
        entries.append(
            {
                "entry_id": f"VER-{v.id}",
                "match_id": v.candidate_match_id,
                "timestamp": v.verified_at.isoformat(),
                "camera_id": "INVESTIGATOR-REVIEW",
                "camera_location": "Human Verification Desk",
                "event_type": "verification_decision",
                "title": f"Investigator reviewed {v.candidate_match_id} -> {v.new_status.replace('_', ' ')}",
                "verification_status": v.new_status,
                "notes": v.decision_notes,
            }
        )

    entries.sort(key=lambda e: e["timestamp"])
    return {
        "investigation_id": inv.id,
        "demo_data": inv.demo_data,
        "disclaimer": "Chronological sighting log only. Does not infer continuous travel or exact physical routes.",
        "entries": entries,
    }


@router.get("/api/investigations/{investigation_id}/network-map")
def get_camera_network_map(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    cameras = db.query(Camera).order_by(Camera.id.asc()).all()
    rows = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.investigation_id == inv.id)
        .all()
    )

    sightings_by_cam: Dict[str, List[Dict]] = {}
    for match, sight in rows:
        sightings_by_cam.setdefault(sight.camera_id, []).append(_serialize_match(db, match, sight))

    nodes = []
    seen_cam_ids = set()
    for idx, cam in enumerate(cameras):
        seen_cam_ids.add(cam.id)
        cam_hits = sightings_by_cam.get(cam.id, [])
        is_incident_cam = cam.id in (inv.incident_reference or "") or cam.id == inv.reference_camera
        marker_type = (
            "incident_camera"
            if is_incident_cam
            else ("candidate_sighting_camera" if cam_hits else "registered_camera")
        )
        x = cam.map_x if cam.map_x != 50.0 or len(cameras) == 1 else (18.0 + (idx % 4) * 21.0)
        y = cam.map_y if cam.map_y != 50.0 or len(cameras) == 1 else (28.0 + (idx // 4) * 32.0)
        nodes.append(
            {
                "camera_id": cam.id,
                "name": cam.name,
                "location": cam.location,
                "status": cam.status,
                "marker_type": marker_type,
                "map_x": x,
                "map_y": y,
                "demo_data": False,
                "sightings_count": len(cam_hits),
                "sightings": cam_hits,
            }
        )

    if inv.demo_data:
        for d in DEMO_CAMERA_ZONES:
            if d["camera_id"] in seen_cam_ids:
                continue
            cam_hits = sightings_by_cam.get(d["camera_id"], [])
            is_incident_cam = d["camera_id"] == inv.reference_camera or d["camera_id"] in (
                inv.incident_reference or ""
            )
            marker_type = (
                "incident_camera"
                if is_incident_cam
                else ("candidate_sighting_camera" if cam_hits else "registered_camera")
            )
            nodes.append(
                {
                    "camera_id": d["camera_id"],
                    "name": d["name"],
                    "location": d["location"],
                    "status": "demo",
                    "marker_type": marker_type,
                    "map_x": d["map_x"],
                    "map_y": d["map_y"],
                    "demo_data": True,
                    "sightings_count": len(cam_hits),
                    "sightings": cam_hits,
                }
            )

    return {
        "investigation_id": inv.id,
        "demo_environment": inv.demo_data,
        "disclaimer": "Displays registered camera locations and candidate sightings only; does not infer travel routes.",
        "cameras": nodes,
    }


@router.get("/api/investigations/{investigation_id}/evidence")
def list_evidence_repository(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.investigation_id == inv.id)
        .order_by(EvidenceRecord.original_timestamp.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "investigation_id": r.investigation_id,
            "record_type": r.record_type,
            "source_ref_id": r.source_ref_id,
            "camera_id": r.camera_id,
            "original_timestamp": r.original_timestamp.isoformat(),
            "recording_reference": r.recording_reference,
            "sha256_hash": r.sha256_hash,
            "investigator_notes": r.investigator_notes,
            "image_url": (
                f"/api/investigations/{inv.id}/reference/{r.source_ref_id}/image"
                if r.record_type == "reference"
                else f"/api/investigations/{inv.id}/sightings/{r.source_ref_id}/image"
            ),
            "created_at": r.created_at.isoformat(),
        }
        for r in records
    ]


@router.get("/api/investigations/{investigation_id}/audit")
def get_investigation_audit(
    investigation_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id)
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.investigation_id == inv.id)
        .order_by(AuditLog.created_at.desc())
        .limit(200)
        .all()
    )
    return [
        {
            "id": l.id,
            "actor_username": l.actor_username,
            "actor_role": l.actor_role,
            "action": l.action,
            "resource_type": l.resource_type,
            "resource_id": l.resource_id,
            "details_json": l.details_json,
            "created_at": l.created_at.isoformat(),
        }
        for l in logs
    ]


@router.get("/api/investigations/{investigation_id}/report")
def get_investigation_report(
    investigation_id: str,
    format: str = Query(default="json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_INVESTIGATOR, ROLE_ADMIN)),
):
    inv, _ = _check_case_access(db, current_user, investigation_id, require_export=True)
    inv_data = _serialize_investigation(db, inv)
    pois = (
        db.query(PersonOfInterestRecord)
        .filter(PersonOfInterestRecord.investigation_id == inv.id)
        .all()
    )
    refs = db.query(ReferenceEvidence).filter(ReferenceEvidence.investigation_id == inv.id).all()
    rows = (
        db.query(CandidateMatch, CameraSighting)
        .join(CameraSighting, CandidateMatch.sighting_id == CameraSighting.id)
        .filter(CandidateMatch.investigation_id == inv.id)
        .order_by(CandidateMatch.rank_order.asc())
        .all()
    )
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.investigation_id == inv.id)
        .order_by(AuditLog.created_at.desc())
        .limit(100)
        .all()
    )

    verified = []
    unverified_or_other = []
    for match, sight in rows:
        item = _serialize_match(db, match, sight)
        if match.verification_status == "relevant_evidence":
            verified.append(item)
        else:
            unverified_or_other.append(item)

    report_payload = {
        "investigation": inv_data,
        "disclaimer": "Non-facial appearance similarity leads only. Candidate matches require human verification and do not confirm identity.",
        "poi_records": [
            {
                "id": p.id,
                "poi_label": p.poi_label,
                "description": p.description,
                "status": p.status,
            }
            for p in pois
        ],
        "reference_evidence": [
            {
                "id": r.id,
                "filename": r.filename,
                "encrypted_path": r.encrypted_path,
                "sha256_hash": r.sha256_hash,
                "quality_score": r.quality_score,
                "quality_label": r.quality_label,
                "image_url": f"/api/investigations/{inv.id}/reference/{r.id}/image",
            }
            for r in refs
        ],
        "verified_evidence": verified,
        "unverified_or_other_candidates": unverified_or_other,
        "audit_logs": [
            {
                "actor_username": l.actor_username,
                "actor_role": l.actor_role,
                "action": l.action,
                "resource_type": l.resource_type,
                "resource_id": l.resource_id,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ],
    }

    if format.lower() == "pdf":
        _audit(
            db,
            current_user,
            "trace.report_exported_pdf",
            investigation_id=inv.id,
            resource_type="report",
            resource_id=inv.id,
        )
        db.commit()
        cfg = get_settings()
        pdf_bytes = build_investigation_pdf(report_payload, cfg.resolved_vault_dir)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="DCAM_TRACE_{inv.id}_Report.pdf"'
            },
        )

    return report_payload
