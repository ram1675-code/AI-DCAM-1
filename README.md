# AI DCAM & DCAM TRACE — Intelligent CCTV Surveillance & Investigation Platform

A two-workspace surveillance and law enforcement investigation application built with **React + Vite + Tailwind CSS**, **FastAPI + SQLAlchemy + WebSockets**, **OpenCV**, **Ultralytics YOLO**, **ByteTrack**, and **PyTorch**.

---

## Workspaces & Role-Based Access Control

1. **AI DCAM — Security Monitoring** (`security_operator`, `system_administrator`):
   - Automatic ESP32-CAM Wi-Fi stream discovery (`OpenCV → YOLO → ByteTrack`), real-time WebSocket live monitoring, rule-based incident detection & severity scoring (`Minor`, `Moderate`, `Severe`, `Uncertain`), before/during/after evidence capture, and incident history review.
2. **DCAM TRACE — Intelligent Investigation & Visual Search** (`authorized_investigator`, `system_administrator`):
   - Separate Investigator login portal, case-scoped **Person of Interest** records, AES-256-CTR + HMAC-SHA256 encrypted evidence vault (`storage/trace_vault/`), non-facial PyTorch appearance Re-ID (`ai_engine/reid/appearance_reid.py`), authorized multi-camera recording search, human verification workflow (`"Possible visual match found. Human verification required."`), chronological timeline, camera network map, audit logs, and **PDF investigation report export** (`fpdf2`).
3. **System Administration** (`system_administrator`):
   - User/role management, session revocation, case access grant/revocation, system audit logs, camera configuration, and data retention cleanup.

---

## Running Locally

### 1. Start Backend (FastAPI + AI Engine)
```powershell
cd "c:\Software\birthday wish code\assets\AI D-cam\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Start Frontend (React + Vite)
```powershell
cd "c:\Software\birthday wish code\assets\AI D-cam\frontend"
npm run dev
```
Open `http://localhost:5173`. Default development accounts are configured in `backend/.env` (`ADMIN_USERNAME`, `INVESTIGATOR_USERNAME`, `OPERATOR_USERNAME`).

### 3. Run Verification Tests
```powershell
# All AI DCAM + DCAM TRACE end-to-end backend & AI tests
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Standalone YOLO + ByteTrack sample video test
.\backend\.venv\Scripts\python.exe ai_engine\test_yolo_pipeline.py --video sample_videos\cctv_pedestrians.avi --max-frames 60
```
