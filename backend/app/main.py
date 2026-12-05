import asyncio
import logging
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# Ensure workspace root is importable so `ai_engine` can be imported cleanly
PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.api import (
    admin,
    analytics,
    auth,
    cameras,
    incidents,
    investigations,
    monitoring,
    settings as settings_api,
)
from app.core.config import get_settings
from app.database.session import SessionLocal, init_db
from app.services.camera_manager import camera_manager
from app.services.seed import seed_initial_data
from app.services.trace_demo_seed import seed_dcam_trace_demo_data
from app.websocket.manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("aidcam.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    cfg = get_settings()
    cfg.resolved_storage_dir.mkdir(parents=True, exist_ok=True)
    cfg.resolved_evidence_dir.mkdir(parents=True, exist_ok=True)
    cfg.resolved_vault_dir.mkdir(parents=True, exist_ok=True)

    init_db()
    db = SessionLocal()
    try:
        seed_initial_data(db)
        seed_dcam_trace_demo_data(db)
    finally:
        db.close()

    ws_manager.set_event_loop(asyncio.get_running_loop())
    camera_manager.start_supervisor()
    logger.info("AI DCAM FastAPI backend initialized.")
    try:
        yield
    finally:
        camera_manager.stop_supervisor()
        logger.info("AI DCAM FastAPI backend shut down cleanly.")


cfg = get_settings()
app = FastAPI(title=cfg.APP_NAME, version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

cfg.resolved_evidence_dir.mkdir(parents=True, exist_ok=True)
app.mount(
    "/storage/incidents",
    StaticFiles(directory=str(cfg.resolved_evidence_dir)),
    name="incident_storage",
)

app.include_router(auth.router)
app.include_router(cameras.router)
app.include_router(monitoring.router)
app.include_router(incidents.router)
app.include_router(analytics.router)
app.include_router(settings_api.router)
app.include_router(investigations.router)
app.include_router(admin.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": cfg.APP_NAME}


@app.websocket("/ws/monitoring")
async def websocket_monitoring(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        snapshots = camera_manager.get_all_snapshots()
        await websocket.send_json({"type": "initial_state", "cameras": snapshots})
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)


FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if (FRONTEND_DIST / "assets").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=str(FRONTEND_DIST / "assets")),
        name="frontend_assets",
    )


@app.get("/{full_path:path}", include_in_schema=False)
def serve_frontend_spa(full_path: str):
    if full_path.startswith(("api/", "ws/", "storage/")) or full_path in {"api", "ws", "storage"}:
        raise HTTPException(status_code=404, detail="Not found")
    index_file = FRONTEND_DIST / "index.html"
    if not index_file.exists():
        return {"status": "ok", "app": cfg.APP_NAME, "ui_dist": "not built"}
    candidate = (FRONTEND_DIST / full_path).resolve()
    try:
        candidate.relative_to(FRONTEND_DIST.resolve())
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
    except ValueError:
        pass
    return FileResponse(str(index_file))
