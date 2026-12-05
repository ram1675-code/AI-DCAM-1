import json
import os
import shutil
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    ALL_ROLES,
    ROLE_ADMIN,
    hash_password,
    normalize_role,
    require_roles,
)
from app.database.session import get_db
from app.models.models import (
    AuditLog,
    Investigation,
    InvestigationPermission,
    Role,
    User,
)
from app.schemas.trace_schemas import (
    AdminUserCreateRequest,
    AdminUserUpdateRequest,
    PermissionGrantRequest,
)

router = APIRouter(prefix="/api/admin", tags=["System Administration"])


@router.get("/roles")
def list_roles(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    return [
        {
            "id": r.id,
            "name": r.name,
            "display_name": r.display_name,
            "description": r.description,
            "permissions": json.loads(r.permissions_json or "[]"),
        }
        for r in db.query(Role).all()
    ]


@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    return [
        {
            "id": u.id,
            "username": u.username,
            "role": normalize_role(u.role),
            "full_name": u.full_name,
            "badge_or_id": u.badge_or_id,
            "session_version": u.session_version,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat(),
        }
        for u in db.query(User).order_by(User.id.asc()).all()
    ]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user(
    payload: AdminUserCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_ADMIN)),
):
    uname = payload.username.strip()
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status_code=400, detail="Username already exists.")

    norm_role = normalize_role(payload.role)
    if norm_role not in ALL_ROLES:
        raise HTTPException(status_code=400, detail="Unsupported role.")
    role_row = db.query(Role).filter(Role.name == norm_role).first()

    user = User(
        username=uname,
        hashed_password=hash_password(payload.password),
        role=norm_role,
        role_id=role_row.id if role_row else None,
        full_name=payload.full_name.strip(),
        badge_or_id=payload.badge_or_id.strip(),
        session_version=1,
        is_active=True,
    )
    db.add(user)
    db.add(
        AuditLog(
            actor_username=current_user.username,
            actor_role=ROLE_ADMIN,
            action="admin.user_created",
            resource_type="user",
            resource_id=uname,
            details_json=json.dumps({"role": norm_role}),
        )
    )
    db.commit()
    return {"id": user.id, "username": user.username, "role": user.role, "is_active": user.is_active}


@router.patch("/users/{username}")
def update_user(
    username: str,
    payload: AdminUserUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_ADMIN)),
):
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.role is not None:
        norm_role = normalize_role(payload.role)
        if norm_role not in ALL_ROLES:
            raise HTTPException(status_code=400, detail="Unsupported role.")
        role_row = db.query(Role).filter(Role.name == norm_role).first()
        user.role = norm_role
        user.role_id = role_row.id if role_row else None
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.badge_or_id is not None:
        user.badge_or_id = payload.badge_or_id.strip()
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.password:
        user.hashed_password = hash_password(payload.password)
        user.session_version = (user.session_version or 1) + 1
    if payload.revoke_sessions:
        user.session_version = (user.session_version or 1) + 1

    log_details = payload.model_dump(exclude_none=True, exclude={"password"})
    if payload.password:
        log_details["password_reset"] = True

    db.add(
        AuditLog(
            actor_username=current_user.username,
            actor_role=ROLE_ADMIN,
            action="admin.user_updated",
            resource_type="user",
            resource_id=username,
            details_json=json.dumps(log_details),
        )
    )
    db.commit()
    return {
        "username": user.username,
        "role": user.role,
        "is_active": user.is_active,
        "session_version": user.session_version,
    }


@router.get("/permissions")
def list_permissions(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    perms = db.query(InvestigationPermission).order_by(InvestigationPermission.granted_at.desc()).all()
    return [
        {
            "id": p.id,
            "investigation_id": p.investigation_id,
            "username": p.username,
            "allowed_cameras": json.loads(p.allowed_cameras_json or "[]"),
            "can_search": p.can_search,
            "can_verify": p.can_verify,
            "can_export": p.can_export,
            "revoked": p.revoked,
            "granted_by": p.granted_by,
            "granted_at": p.granted_at.isoformat(),
        }
        for p in perms
    ]


@router.post("/permissions/grant")
def grant_permission(
    payload: PermissionGrantRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_ADMIN)),
):
    inv = db.query(Investigation).filter(Investigation.id == payload.investigation_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found.")

    perm = (
        db.query(InvestigationPermission)
        .filter(
            InvestigationPermission.investigation_id == payload.investigation_id,
            InvestigationPermission.username == payload.username,
        )
        .first()
    )
    cams_json = json.dumps([c.strip() for c in payload.allowed_cameras if c.strip()])
    if perm:
        perm.allowed_cameras_json = cams_json
        perm.can_search = payload.can_search
        perm.can_verify = payload.can_verify
        perm.can_export = payload.can_export
        perm.revoked = False
        perm.revoked_at = None
        perm.granted_by = current_user.username
    else:
        perm = InvestigationPermission(
            investigation_id=payload.investigation_id,
            username=payload.username,
            allowed_cameras_json=cams_json,
            can_search=payload.can_search,
            can_verify=payload.can_verify,
            can_export=payload.can_export,
            granted_by=current_user.username,
        )
        db.add(perm)

    db.add(
        AuditLog(
            actor_username=current_user.username,
            actor_role=ROLE_ADMIN,
            action="admin.permission_granted",
            investigation_id=payload.investigation_id,
            resource_type="permission",
            resource_id=payload.username,
            details_json=cams_json,
        )
    )
    db.commit()
    return {"status": "granted", "id": perm.id}


@router.post("/permissions/{perm_id}/revoke")
def revoke_permission(
    perm_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_ADMIN)),
):
    perm = db.query(InvestigationPermission).filter(InvestigationPermission.id == perm_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission record not found.")
    perm.revoked = True
    perm.revoked_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_username=current_user.username,
            actor_role=ROLE_ADMIN,
            action="admin.permission_revoked",
            investigation_id=perm.investigation_id,
            resource_type="permission",
            resource_id=perm.username,
        )
    )
    db.commit()
    return {"status": "revoked", "id": perm.id}


@router.get("/audit-logs")
def list_system_audit_logs(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(300).all()
    return [
        {
            "id": l.id,
            "investigation_id": l.investigation_id,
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


@router.post("/retention/cleanup")
def purge_expired_investigations(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(ROLE_ADMIN)),
):
    now = datetime.now(timezone.utc)
    expired = (
        db.query(Investigation)
        .filter(Investigation.retention_until.isnot(None), Investigation.retention_until <= now)
        .all()
    )
    cfg = get_settings()
    purged_ids = []
    for inv in expired:
        purged_ids.append(inv.id)
        vault_case_dir = cfg.resolved_vault_dir / inv.id
        if vault_case_dir.exists():
            shutil.rmtree(vault_case_dir, ignore_errors=True)
        db.delete(inv)

    db.add(
        AuditLog(
            actor_username=current_user.username,
            actor_role=ROLE_ADMIN,
            action="admin.retention_cleanup",
            resource_type="retention",
            resource_id="vault",
            details_json=json.dumps({"purged_count": len(purged_ids), "purged_ids": purged_ids}),
        )
    )
    db.commit()
    return {"purged_count": len(purged_ids), "purged_ids": purged_ids}


@router.get("/system-status")
def get_system_status(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(ROLE_ADMIN)),
):
    cfg = get_settings()
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {
        "app_name": cfg.APP_NAME,
        "app_env": cfg.APP_ENV,
        "database_connected": db_ok,
        "database_engine": "sqlite" if cfg.DATABASE_URL.startswith("sqlite") else "sql",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")),
        "gemini_status": "Connected" if (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")) else "Not Configured (Rule-based AI Active)",
        "storage_dir_exists": cfg.resolved_storage_dir.exists(),
        "evidence_dir_exists": cfg.resolved_evidence_dir.exists(),
        "vault_dir_exists": cfg.resolved_vault_dir.exists(),
        "retention_days": cfg.TRACE_RETENTION_DAYS,
        "yolo_model": cfg.YOLO_MODEL_NAME,
        "yolo_device": cfg.YOLO_DEVICE,
        "websocket_path": "/ws/monitoring",
    }
