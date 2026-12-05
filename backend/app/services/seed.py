import json
import logging
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    ROLE_ADMIN,
    ROLE_INVESTIGATOR,
    ROLE_OPERATOR,
    hash_password,
    normalize_role,
)
from app.models.models import Role, SystemSetting, User
from app.services.settings_service import SETTINGS_KEY, default_settings_dict

logger = logging.getLogger("aidcam.seed")

ROLE_DEFINITIONS = [
    {
        "name": ROLE_OPERATOR,
        "display_name": "Security Operator",
        "description": "Access Live Monitoring, view camera status, view incident alerts, and manage security incident reports.",
        "permissions": [
            "monitoring:read",
            "cameras:read",
            "incidents:read",
            "incidents:review",
        ],
    },
    {
        "name": ROLE_INVESTIGATOR,
        "display_name": "Authorized Investigator",
        "description": "Access DCAM TRACE investigation workspace, manage authorized cases, upload reference evidence, search authorized recordings, verify candidate sightings, and generate reports.",
        "permissions": [
            "trace:read",
            "trace:case_create",
            "trace:evidence_upload",
            "trace:search",
            "trace:verify",
            "trace:report_export",
        ],
    },
    {
        "name": ROLE_ADMIN,
        "display_name": "System Administrator",
        "description": "Manage users and permissions, configure cameras, manage investigation access, view audit logs, and configure data retention.",
        "permissions": [
            "admin:users",
            "admin:cameras",
            "admin:investigation_access",
            "admin:audit",
            "admin:retention",
            "monitoring:read",
            "incidents:review",
            "trace:read",
            "trace:case_create",
            "trace:evidence_upload",
            "trace:search",
            "trace:verify",
            "trace:report_export",
        ],
    },
]


def seed_initial_data(db: Session) -> None:
    cfg = get_settings()

    role_map = {}
    for rd in ROLE_DEFINITIONS:
        role = db.query(Role).filter(Role.name == rd["name"]).first()
        if not role:
            role = Role(
                name=rd["name"],
                display_name=rd["display_name"],
                description=rd["description"],
                permissions_json=json.dumps(rd["permissions"]),
            )
            db.add(role)
            db.flush()
        role_map[rd["name"]] = role

    # Normalize any legacy "admin" role string to system_administrator
    for existing_user in db.query(User).all():
        norm = normalize_role(existing_user.role)
        if existing_user.role != norm or existing_user.role_id is None:
            existing_user.role = norm
            if norm in role_map:
                existing_user.role_id = role_map[norm].id

    # Seed default role accounts from environment if not present
    seed_accounts = [
        (cfg.ADMIN_USERNAME, cfg.ADMIN_PASSWORD, ROLE_ADMIN, "System Administrator", "ADM-001"),
        (
            cfg.INVESTIGATOR_USERNAME,
            cfg.INVESTIGATOR_PASSWORD,
            ROLE_INVESTIGATOR,
            "Lead Authorized Investigator",
            "INV-101",
        ),
        (
            cfg.OPERATOR_USERNAME,
            cfg.OPERATOR_PASSWORD,
            ROLE_OPERATOR,
            "Control Room Operator",
            "OPR-201",
        ),
    ]
    for username, password, role_name, full_name, badge in seed_accounts:
        uname = (username or "").strip()
        if not uname or not password:
            continue
        if not db.query(User).filter(User.username == uname).first():
            db.add(
                User(
                    username=uname,
                    hashed_password=hash_password(password),
                    role=role_name,
                    role_id=role_map[role_name].id,
                    full_name=full_name,
                    badge_or_id=badge,
                    session_version=1,
                    is_active=True,
                )
            )
            logger.info("Seeded user '%s' with role '%s'.", uname, role_name)

    if not db.query(SystemSetting).filter(SystemSetting.key == SETTINGS_KEY).first():
        db.add(SystemSetting(key=SETTINGS_KEY, value=json.dumps(default_settings_dict())))

    db.commit()
