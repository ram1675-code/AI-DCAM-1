from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()
db_url = settings.resolved_database_url
connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}

engine = create_engine(db_url, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_column(conn, table: str, column: str, ddl_type: str) -> None:
    rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
    existing = {r[1] for r in rows}
    if column not in existing:
        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl_type}"))


def init_db() -> None:
    from app.models import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    if db_url.startswith("sqlite"):
        with engine.begin() as conn:
            _ensure_column(conn, "users", "role_id", "INTEGER")
            _ensure_column(conn, "users", "full_name", "VARCHAR(120) NOT NULL DEFAULT ''")
            _ensure_column(conn, "users", "badge_or_id", "VARCHAR(64) NOT NULL DEFAULT ''")
            _ensure_column(conn, "users", "session_version", "INTEGER NOT NULL DEFAULT 1")
            _ensure_column(conn, "cameras", "map_x", "FLOAT NOT NULL DEFAULT 50.0")
            _ensure_column(conn, "cameras", "map_y", "FLOAT NOT NULL DEFAULT 50.0")
            _ensure_column(conn, "cameras", "retention_days", "INTEGER NOT NULL DEFAULT 90")
            _ensure_column(conn, "investigations", "location", "VARCHAR(200) NOT NULL DEFAULT ''")
            _ensure_column(conn, "investigations", "reference_camera", "VARCHAR(64) NOT NULL DEFAULT ''")
            _ensure_column(conn, "investigations", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
            _ensure_column(conn, "person_of_interest_records", "person_name", "VARCHAR(120) NOT NULL DEFAULT ''")
            _ensure_column(conn, "person_of_interest_records", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
            _ensure_column(conn, "reference_evidence", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
            _ensure_column(conn, "camera_sightings", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
            _ensure_column(conn, "candidate_matches", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
            _ensure_column(conn, "evidence_records", "uploaded_by", "VARCHAR(64) NOT NULL DEFAULT 'investigator'")
            _ensure_column(conn, "evidence_records", "verification_status", "VARCHAR(32) NOT NULL DEFAULT 'pending_review'")
            _ensure_column(conn, "evidence_records", "demo_data", "BOOLEAN NOT NULL DEFAULT 0")
