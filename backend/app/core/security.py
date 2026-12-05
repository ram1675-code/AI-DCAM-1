from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional
import bcrypt
import jwt
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_db
from app.models.models import User

ROLE_OPERATOR = "security_operator"
ROLE_INVESTIGATOR = "authorized_investigator"
ROLE_ADMIN = "system_administrator"
ALL_ROLES = {ROLE_OPERATOR, ROLE_INVESTIGATOR, ROLE_ADMIN}

bearer_scheme = HTTPBearer(auto_error=False)


def normalize_role(role: Optional[str]) -> str:
    r = (role or "").strip().lower()
    if r in {"admin", "system_administrator"}:
        return ROLE_ADMIN
    if r in {"investigator", "authorized_investigator"}:
        return ROLE_INVESTIGATOR
    if r in {"operator", "security_operator"}:
        return ROLE_OPERATOR
    return r or ROLE_OPERATOR


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    subject: str,
    role: str,
    session_version: int = 1,
    portal: str = "security_monitoring",
    expires_delta: Optional[timedelta] = None,
) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload = {
        "sub": subject,
        "role": normalize_role(role),
        "sv": session_version,
        "portal": portal,
        "exp": expire,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc


def _resolve_user_from_token(token: str, db: Session) -> User:
    payload = decode_access_token(token)
    username = payload.get("sub")
    token_sv = payload.get("sv", 1)
    if not username:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
        )
    user = db.query(User).filter(User.username == username, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or disabled.",
        )
    if (user.session_version or 1) != token_sv:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked. Please sign in again.",
        )
    return user


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return _resolve_user_from_token(credentials.credentials, db)


def get_current_user_or_query_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> User:
    raw = credentials.credentials if credentials and credentials.credentials else token
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return _resolve_user_from_token(raw, db)


def require_roles(*allowed_roles: str):
    allowed = {normalize_role(r) for r in allowed_roles}

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        user_role = normalize_role(current_user.role)
        if user_role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: insufficient role permissions for this resource.",
            )
        return current_user

    return _checker


def require_roles_query_token(*allowed_roles: str):
    allowed = {normalize_role(r) for r in allowed_roles}

    def _checker(current_user: User = Depends(get_current_user_or_query_token)) -> User:
        user_role = normalize_role(current_user.role)
        if user_role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: insufficient role permissions for this resource.",
            )
        return current_user

    return _checker


def is_portal_allowed(role: str, portal: str) -> bool:
    norm = normalize_role(role)
    if portal == "dcam_trace":
        return norm in {ROLE_INVESTIGATOR, ROLE_ADMIN}
    return norm in {ROLE_OPERATOR, ROLE_ADMIN}
