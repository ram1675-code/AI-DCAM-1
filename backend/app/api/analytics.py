from collections import defaultdict
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload

from ai_engine.events.incident_engine import CATEGORY_LABELS
from app.api.serializers import serialize_camera, serialize_incident
from app.core.security import ROLE_ADMIN, ROLE_OPERATOR, require_roles
from app.database.session import get_db
from app.models.models import Camera, Incident, User
from app.schemas.schemas import AnalyticsOut
from app.services.camera_manager import camera_manager

router = APIRouter(prefix="/api", tags=["Analytics"])


@router.get("/analytics", response_model=AnalyticsOut)
def get_analytics(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    cameras = db.query(Camera).order_by(Camera.id.asc()).all()
    incidents = (
        db.query(Incident)
        .options(joinedload(Incident.evidence_items))
        .order_by(Incident.timestamp.desc())
        .all()
    )

    now = datetime.now(timezone.utc)
    today_date = now.date()

    online_cameras = sum(1 for c in cameras if c.status == "online")
    offline_cameras = len(cameras) - online_cameras

    incidents_today = 0
    pending_reviews = 0
    severity_counts = {"Minor": 0, "Moderate": 0, "Severe": 0, "Uncertain": 0}
    category_counts = {k: 0 for k in CATEGORY_LABELS.keys()}

    day_buckets = {}
    for offset in range(6, -1, -1):
        d = (now - timedelta(days=offset)).date()
        day_buckets[d] = {"day": d.strftime("%b %d"), "incidents": 0, "confirmed": 0}

    for inc in incidents:
        ts = inc.timestamp
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        d = ts.date()
        if d == today_date:
            incidents_today += 1
        if inc.review_status == "pending_review":
            pending_reviews += 1
        if inc.severity in severity_counts:
            severity_counts[inc.severity] += 1
        if inc.category in category_counts:
            category_counts[inc.category] += 1
        if d in day_buckets:
            day_buckets[d]["incidents"] += 1
            if inc.review_status == "confirmed":
                day_buckets[d]["confirmed"] += 1

    snapshots = camera_manager.get_all_snapshots()
    total_people = sum(s.get("total_tracked_people", 0) for s in snapshots)
    total_vehicles = sum(s.get("total_tracked_vehicles", 0) for s in snapshots)

    # Also include unique track counts stored in recent incidents if no active worker yet
    if not snapshots and incidents:
        seen_by_cat = defaultdict(set)
        for inc in incidents:
            s_inc = serialize_incident(inc)
            for cls_name in s_inc.detected_classes:
                for tid in s_inc.tracking_ids:
                    if cls_name == "person":
                        seen_by_cat["person"].add((inc.camera_id, tid))
                    else:
                        seen_by_cat["vehicle"].add((inc.camera_id, tid))
        total_people = len(seen_by_cat["person"])
        total_vehicles = len(seen_by_cat["vehicle"])

    return AnalyticsOut(
        total_cameras=len(cameras),
        online_cameras=online_cameras,
        offline_cameras=offline_cameras,
        total_incidents=len(incidents),
        incidents_today=incidents_today,
        pending_reviews=pending_reviews,
        minor_incidents=severity_counts["Minor"],
        moderate_incidents=severity_counts["Moderate"],
        severe_incidents=severity_counts["Severe"],
        uncertain_incidents=severity_counts["Uncertain"],
        total_tracked_people=total_people,
        total_tracked_vehicles=total_vehicles,
        category_distribution=[
            {"key": k, "name": label, "count": category_counts.get(k, 0)}
            for k, label in CATEGORY_LABELS.items()
        ],
        severity_distribution=[
            {"name": sev, "count": cnt} for sev, cnt in severity_counts.items()
        ],
        trend_series=list(day_buckets.values()),
        recent_incidents=[serialize_incident(inc) for inc in incidents[:6]],
        cameras=[serialize_camera(c) for c in cameras],
    )
