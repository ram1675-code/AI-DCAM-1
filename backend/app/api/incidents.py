from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.serializers import serialize_incident
from app.core.security import ROLE_ADMIN, ROLE_OPERATOR, require_roles
from app.database.session import get_db
from app.models.models import Incident, User
from app.schemas.schemas import EvidenceOut, IncidentOut, IncidentReviewRequest

router = APIRouter(prefix="/api/incidents", tags=["Incidents"])


@router.get("", response_model=List[IncidentOut])
def list_incidents(
    category: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    camera_id: Optional[str] = Query(default=None),
    review_status: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    q = db.query(Incident).options(joinedload(Incident.evidence_items))
    if category and category != "all":
        q = q.filter(Incident.category == category)
    if severity and severity != "all":
        q = q.filter(Incident.severity == severity)
    if camera_id and camera_id != "all":
        q = q.filter(Incident.camera_id == camera_id)
    if review_status and review_status != "all":
        q = q.filter(Incident.review_status == review_status)
    if date_from:
        try:
            start_dt = datetime.fromisoformat(date_from).replace(tzinfo=timezone.utc)
            q = q.filter(Incident.timestamp >= start_dt)
        except ValueError:
            pass
    if date_to:
        try:
            end_dt = datetime.fromisoformat(date_to).replace(
                hour=23, minute=59, second=59, tzinfo=timezone.utc
            )
            q = q.filter(Incident.timestamp <= end_dt)
        except ValueError:
            pass

    items = q.order_by(Incident.timestamp.desc()).limit(250).all()
    serialized = [serialize_incident(inc) for inc in items]
    if search and search.strip():
        needle = search.strip().lower()
        serialized = [
            inc
            for inc in serialized
            if needle in inc.id.lower()
            or needle in inc.camera_id.lower()
            or needle in inc.description.lower()
            or needle in inc.category_label.lower()
        ]
    return serialized


@router.get("/{incident_id}", response_model=IncidentOut)
def get_incident(
    incident_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    inc = (
        db.query(Incident)
        .options(joinedload(Incident.evidence_items))
        .filter(Incident.id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found.")
    return serialize_incident(inc)


@router.get("/{incident_id}/evidence", response_model=List[EvidenceOut])
def get_incident_evidence(
    incident_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    inc = (
        db.query(Incident)
        .options(joinedload(Incident.evidence_items))
        .filter(Incident.id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found.")
    return serialize_incident(inc).evidence_items


@router.patch("/{incident_id}/review", response_model=IncidentOut)
def review_incident(
    incident_id: str,
    payload: IncidentReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    inc = (
        db.query(Incident)
        .options(joinedload(Incident.evidence_items))
        .filter(Incident.id == incident_id)
        .first()
    )
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found.")

    if payload.review_status is not None:
        inc.review_status = payload.review_status
    if payload.severity is not None:
        inc.severity = payload.severity
    if payload.review_notes is not None:
        inc.review_notes = payload.review_notes.strip()

    inc.reviewed_by = current_user.username
    inc.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(inc)
    return serialize_incident(inc)
