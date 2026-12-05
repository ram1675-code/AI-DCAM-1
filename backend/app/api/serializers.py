import json
from typing import List

from app.models.models import Camera, Incident
from app.schemas.schemas import CameraOut, EvidenceOut, IncidentOut, PolygonPoint
from app.services.camera_manager import build_stream_url, mask_stream_url


def serialize_camera(cam: Camera) -> CameraOut:
    try:
        raw_poly = json.loads(cam.restricted_zone_polygon or "[]")
        poly = [PolygonPoint(x=float(pt["x"]), y=float(pt["y"])) for pt in raw_poly]
    except Exception:
        poly = []

    full_url = build_stream_url(cam.ip_address, cam.stream_endpoint)
    return CameraOut(
        id=cam.id,
        name=cam.name,
        ip_address=cam.ip_address,
        stream_endpoint=cam.stream_endpoint,
        stream_url_masked=mask_stream_url(full_url),
        location=cam.location,
        enabled=cam.enabled,
        status=cam.status,
        opencv_status=cam.opencv_status,
        yolo_status=cam.yolo_status,
        bytetrack_status=cam.bytetrack_status,
        fps_target=cam.fps_target,
        current_fps=cam.current_fps,
        frame_count=cam.frame_count,
        restricted_zone_enabled=cam.restricted_zone_enabled,
        restricted_zone_polygon=poly,
        last_seen_at=cam.last_seen_at,
        last_error=cam.last_error or "",
    )


def serialize_incident(inc: Incident) -> IncidentOut:
    try:
        classes = json.loads(inc.detected_classes or "[]")
    except Exception:
        classes = []
    try:
        conf_vals = json.loads(inc.confidence_values or "{}")
    except Exception:
        conf_vals = {}
    try:
        track_ids = [int(t) for t in json.loads(inc.tracking_ids or "[]")]
    except Exception:
        track_ids = []

    evidence_list: List[EvidenceOut] = []
    during_url = None
    for ev in sorted(inc.evidence_items or [], key=lambda x: (x.frame_index, x.id)):
        url = f"/storage/incidents/{ev.file_path}"
        if ev.phase == "during" and during_url is None:
            during_url = url
        evidence_list.append(
            EvidenceOut(
                id=ev.id,
                phase=ev.phase,
                frame_index=ev.frame_index,
                url=url,
                captured_at=ev.captured_at,
            )
        )
    if during_url is None and evidence_list:
        during_url = evidence_list[0].url

    return IncidentOut(
        id=inc.id,
        category=inc.category,
        category_label=inc.category_label,
        camera_id=inc.camera_id,
        camera_location=inc.camera_location,
        timestamp=inc.timestamp,
        severity=inc.severity,
        confidence=inc.confidence,
        detected_classes=classes,
        confidence_values=conf_vals,
        tracking_ids=track_ids,
        description=inc.description,
        movement_observations=inc.movement_observations,
        recommended_action=inc.recommended_action,
        review_status=inc.review_status,
        reviewed_by=inc.reviewed_by,
        reviewed_at=inc.reviewed_at,
        review_notes=inc.review_notes or "",
        screenshot_url=during_url,
        evidence_items=evidence_list,
    )
