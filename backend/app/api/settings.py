from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import ROLE_ADMIN, ROLE_OPERATOR, require_roles
from app.database.session import get_db
from app.models.models import User
from app.schemas.schemas import SystemSettingsPayload
from app.services.camera_manager import camera_manager
from app.services.settings_service import get_system_settings, save_system_settings

router = APIRouter(prefix="/api/settings", tags=["Settings"])


@router.get("")
def read_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_OPERATOR, ROLE_ADMIN)),
):
    return get_system_settings(db)


@router.put("")
def update_settings(
    payload: SystemSettingsPayload,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    saved = save_system_settings(db, payload.model_dump())
    camera_manager.notify_settings_changed()
    return saved
