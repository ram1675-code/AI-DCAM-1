import json
import time
import urllib.request
from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.serializers import serialize_camera
from app.core.security import ROLE_ADMIN, ROLE_OPERATOR, require_roles
from app.database.session import get_db
from app.models.models import Camera, User
from app.schemas.schemas import CameraConfigureRequest, CameraOut, CameraUpdateRequest
from app.services.camera_manager import build_stream_url, camera_manager

router = APIRouter(prefix="/api/cameras", tags=["Cameras"])


@router.get("", response_model=List[CameraOut])
def list_cameras(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    cams = db.query(Camera).order_by(Camera.id.asc()).all()
    return [serialize_camera(c) for c in cams]


@router.get("/status")
def get_cameras_status(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    cams = db.query(Camera).order_by(Camera.id.asc()).all()
    snapshots = {s["camera_id"]: s for s in camera_manager.get_all_snapshots()}
    result = []
    for c in cams:
        snap = snapshots.get(c.id, {})
        result.append(
            {
                "id": c.id,
                "name": c.name,
                "location": c.location,
                "enabled": c.enabled,
                "status": snap.get("status", c.status),
                "opencv_status": snap.get("opencv_status", c.opencv_status),
                "yolo_status": snap.get("yolo_status", c.yolo_status),
                "bytetrack_status": snap.get("bytetrack_status", c.bytetrack_status),
                "fps": snap.get("fps", c.current_fps),
                "frame_number": snap.get("frame_number", c.frame_count),
                "detected_count": snap.get("detected_count", 0),
                "tracked_count": snap.get("tracked_count", 0),
                "last_seen_at": c.last_seen_at,
                "last_error": c.last_error or "",
            }
        )
    return result


@router.post("/configure", response_model=CameraOut, status_code=status.HTTP_201_CREATED)
def configure_camera(
    payload: CameraConfigureRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    cam_id = payload.id.strip().upper()
    existing = db.query(Camera).filter(Camera.id == cam_id).first()
    poly_json = (
        json.dumps([p.model_dump() for p in payload.restricted_zone_polygon])
        if payload.restricted_zone_polygon
        else '[{"x":0.15,"y":0.35},{"x":0.65,"y":0.35},{"x":0.65,"y":0.85},{"x":0.15,"y":0.85}]'
    )

    if existing:
        existing.name = payload.name.strip()
        existing.ip_address = payload.ip_address.strip()
        existing.stream_endpoint = payload.stream_endpoint.strip()
        existing.location = payload.location.strip()
        existing.enabled = payload.enabled
        existing.fps_target = payload.fps_target
        existing.restricted_zone_enabled = payload.restricted_zone_enabled
        existing.restricted_zone_polygon = poly_json
        cam = existing
    else:
        cam = Camera(
            id=cam_id,
            name=payload.name.strip(),
            ip_address=payload.ip_address.strip(),
            stream_endpoint=payload.stream_endpoint.strip(),
            location=payload.location.strip(),
            enabled=payload.enabled,
            fps_target=payload.fps_target,
            restricted_zone_enabled=payload.restricted_zone_enabled,
            restricted_zone_polygon=poly_json,
            status="offline" if payload.enabled else "disabled",
        )
        db.add(cam)

    db.commit()
    db.refresh(cam)
    camera_manager.reconcile_once()
    camera_manager.notify_settings_changed()
    return serialize_camera(cam)


@router.put("/{camera_id}", response_model=CameraOut)
def update_camera(
    camera_id: str,
    payload: CameraUpdateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    cam = db.query(Camera).filter(Camera.id == camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")

    if payload.name is not None:
        cam.name = payload.name.strip()
    if payload.ip_address is not None:
        cam.ip_address = payload.ip_address.strip()
    if payload.stream_endpoint is not None:
        cam.stream_endpoint = payload.stream_endpoint.strip()
    if payload.location is not None:
        cam.location = payload.location.strip()
    if payload.enabled is not None:
        cam.enabled = payload.enabled
        if not cam.enabled:
            cam.status = "disabled"
    if payload.fps_target is not None:
        cam.fps_target = payload.fps_target
    if payload.restricted_zone_enabled is not None:
        cam.restricted_zone_enabled = payload.restricted_zone_enabled
    if payload.restricted_zone_polygon is not None:
        cam.restricted_zone_polygon = json.dumps([p.model_dump() for p in payload.restricted_zone_polygon])

    db.commit()
    db.refresh(cam)
    camera_manager.reconcile_once()
    camera_manager.notify_settings_changed()
    return serialize_camera(cam)


@router.delete("/{camera_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_camera(
    camera_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    cam = db.query(Camera).filter(Camera.id == camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")
    db.delete(cam)
    db.commit()
    camera_manager.reconcile_once()
    return None


@router.post("/{camera_id}/test")
def test_camera_connection(
    camera_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    cam = db.query(Camera).filter(Camera.id == camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")
    url = build_stream_url(cam.ip_address, cam.stream_endpoint)
    started = time.perf_counter()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        req = urllib.request.Request(url, method="GET")
        with opener.open(req, timeout=3.0) as resp:
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            return {
                "camera_id": cam.id,
                "reachable": True,
                "status_code": resp.status,
                "latency_ms": latency_ms,
                "detail": f"Connected successfully ({resp.status}) in {latency_ms} ms.",
                "checked_at": datetime.now(timezone.utc).isoformat(),
            }
    except Exception as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 1)
        return {
            "camera_id": cam.id,
            "reachable": False,
            "status_code": None,
            "latency_ms": latency_ms,
            "detail": f"Unable to reach stream endpoint: {str(exc)[:180]}",
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
