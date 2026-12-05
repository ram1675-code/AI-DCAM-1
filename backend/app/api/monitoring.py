import time
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.core.security import ROLE_ADMIN, ROLE_OPERATOR, decode_access_token, require_roles
from app.models.models import User
from app.services.camera_manager import camera_manager

router = APIRouter(prefix="/api", tags=["Live Stream & Detections"])


def _mjpeg_generator(camera_id: Optional[str]):
    boundary = b"--frame\r\nContent-Type: image/jpeg\r\n\r\n"
    while True:
        worker = camera_manager.get_worker(camera_id)
        if worker is None:
            break
        jpeg = worker.get_latest_jpeg()
        if jpeg:
            yield boundary + jpeg + b"\r\n"
        time.sleep(0.08)


@router.get("/camera/stream")
def stream_camera_feed(
    camera_id: Optional[str] = Query(default=None),
    token: Optional[str] = Query(default=None),
):
    if token:
        decode_access_token(token)
    worker = camera_manager.get_worker(camera_id)
    if worker is None or worker.get_latest_jpeg() is None:
        raise HTTPException(
            status_code=503,
            detail="No active live camera stream available. Connect an ESP32-CAM in Camera Management.",
        )
    return StreamingResponse(
        _mjpeg_generator(camera_id),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.get("/detections")
def get_current_detections(
    camera_id: Optional[str] = Query(default=None),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    snapshots = camera_manager.get_all_snapshots()
    if camera_id:
        snapshots = [s for s in snapshots if s["camera_id"] == camera_id]
    return [
        {
            "camera_id": s["camera_id"],
            "status": s["status"],
            "yolo_status": s["yolo_status"],
            "frame_number": s["frame_number"],
            "detected_count": s["detected_count"],
            "detections": s["detections"],
        }
        for s in snapshots
    ]


@router.get("/tracking")
def get_current_tracking(
    camera_id: Optional[str] = Query(default=None),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    snapshots = camera_manager.get_all_snapshots()
    if camera_id:
        snapshots = [s for s in snapshots if s["camera_id"] == camera_id]
    return [
        {
            "camera_id": s["camera_id"],
            "bytetrack_status": s["bytetrack_status"],
            "tracked_count": s["tracked_count"],
            "total_tracked_people": s["total_tracked_people"],
            "total_tracked_vehicles": s["total_tracked_vehicles"],
            "tracks": s["tracking"],
        }
        for s in snapshots
    ]
