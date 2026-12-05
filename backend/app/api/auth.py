from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    get_current_user,
    is_portal_allowed,
    normalize_role,
    verify_password,
)
from app.database.session import get_db
from app.models.models import AuditLog, User
from app.schemas.schemas import LoginRequest, LoginResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.strip()).first()
    if not user or not user.is_active or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    norm_role = normalize_role(user.role)
    portal = payload.portal or "unified"
    if portal != "unified" and not is_portal_allowed(norm_role, portal):
        db.add(
            AuditLog(
                actor_username=user.username,
                actor_role=norm_role,
                action="auth.portal_denied",
                resource_type="portal",
                resource_id=portal,
                details_json='{"reason":"role_not_permitted"}',
            )
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account role is not authorized to access this workspace.",
        )

    token = create_access_token(
        subject=user.username,
        role=norm_role,
        session_version=user.session_version or 1,
        portal=portal,
    )
    db.add(
        AuditLog(
            actor_username=user.username,
            actor_role=norm_role,
            action="auth.login_success",
            resource_type="session",
            resource_id=portal,
            details_json="{}",
        )
    )
    db.commit()

    return LoginResponse(
        access_token=token,
        portal=portal,
        user=UserOut(
            id=user.id,
            username=user.username,
            role=norm_role,
            full_name=user.full_name or "",
            badge_or_id=user.badge_or_id or "",
            is_active=user.is_active,
        ),
    )


@router.get("/me", response_model=UserOut)
def read_current_user(current_user: User = Depends(get_current_user)):
    return UserOut(
        id=current_user.id,
        username=current_user.username,
        role=normalize_role(current_user.role),
        full_name=current_user.full_name or "",
        badge_or_id=current_user.badge_or_id or "",
        is_active=current_user.is_active,
    )
