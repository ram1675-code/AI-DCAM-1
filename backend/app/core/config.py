from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    APP_NAME: str = "AI DCAM"
    APP_ENV: str = "development"
    LOG_LEVEL: str = "INFO"

    SECRET_KEY: str = "dev-secret-key-please-override"
    VAULT_ENCRYPTION_KEY: str = ""
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: str = "Admin@12345"
    INVESTIGATOR_USERNAME: str = "investigator"
    INVESTIGATOR_PASSWORD: str = "Trace@12345"
    OPERATOR_USERNAME: str = "operator"
    OPERATOR_PASSWORD: str = "Operator@12345"

    DATABASE_URL: str = f"sqlite:///{(PROJECT_ROOT / 'storage' / 'aidcam.db').as_posix()}"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    STORAGE_DIR: str = str(PROJECT_ROOT / "storage")
    INCIDENT_EVIDENCE_DIR: str = str(PROJECT_ROOT / "storage" / "incidents")
    TRACE_VAULT_DIR: str = str(PROJECT_ROOT / "storage" / "trace_vault")
    TRACE_RETENTION_DAYS: int = 90
    REID_SIMILARITY_THRESHOLD: float = 0.62

    YOLO_MODEL_NAME: str = "yolo11n.pt"
    YOLO_DEVICE: str = "auto"
    YOLO_CONF_THRESHOLD: float = 0.35
    YOLO_IOU_THRESHOLD: float = 0.45
    BYTETRACK_CONFIG: str = "bytetrack.yaml"
    TARGET_CLASSES: str = "person,car,motorcycle,bus,truck"

    CAMERA_HEALTH_INTERVAL_SECONDS: float = 3.0
    CAMERA_RECONNECT_DELAY_SECONDS: float = 4.0
    CAMERA_CONNECT_TIMEOUT_SECONDS: float = 4.0
    PROCESS_FPS: int = 10
    FRAME_WIDTH: int = 640
    FRAME_HEIGHT: int = 480
    INCIDENT_COOLDOWN_SECONDS: int = 20
    PRE_EVENT_FRAMES: int = 3
    POST_EVENT_FRAMES: int = 3

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def target_classes_list(self) -> List[str]:
        return [c.strip().lower() for c in self.TARGET_CLASSES.split(",") if c.strip()]

    @property
    def resolved_storage_dir(self) -> Path:
        p = Path(self.STORAGE_DIR)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def resolved_evidence_dir(self) -> Path:
        p = Path(self.INCIDENT_EVIDENCE_DIR)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def resolved_vault_dir(self) -> Path:
        p = Path(self.TRACE_VAULT_DIR)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def resolved_database_url(self) -> str:
        if self.DATABASE_URL.startswith("sqlite:///"):
            raw = self.DATABASE_URL.replace("sqlite:///", "", 1)
            p = Path(raw)
            if not p.is_absolute():
                p = (BACKEND_DIR / p).resolve()
            p.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{p.as_posix()}"
        return self.DATABASE_URL


@lru_cache
def get_settings() -> Settings:
    return Settings()
