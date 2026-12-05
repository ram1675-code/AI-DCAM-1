Problem Statement

Conventional CCTV surveillance systems rely heavily on manual monitoring, resulting in delayed incident identification, inefficient video analysis and difficulties in retrieving relevant evidence during investigations.

Critical incidents such as vehicle overspeeding, restricted-area intrusion, road accidents, theft and physical altercations may go unnoticed without continuous human supervision.

Furthermore, reviewing recordings from multiple cameras during investigations is time-consuming and requires significant manual effort.

There is a need for an affordable, intelligent, secure and scalable surveillance platform that supports automated incident detection, timely alerts, organised evidence management and authorised investigations.

Proposed Solution

AI DCAM & DCAM TRACE is a unified AI-powered surveillance and investigation platform that combines computer vision, IoT, object tracking, event analysis and secure evidence management.

AI DCAM focuses on intelligent security monitoring and incident detection, while DCAM TRACE supports authorised, case-scoped investigations with human verification and auditability.

Project Objectives

- Reduce dependency on continuous manual CCTV monitoring.
- Detect potential safety and security incidents using AI.
- Generate timely alerts with supporting evidence.
- Provide centralised incident and investigation management.
- Reduce manual effort in reviewing recorded footage.
- Protect sensitive evidence through encryption and access control.
- Maintain accountability through human verification and audit logs.
- Develop an affordable and scalable surveillance platform.

Core Incident Detection Capabilities

Detection Module| Proposed Methodology
Overspeed Detection| Vehicle tracking, camera calibration and speed estimation
Restricted Area Detection| Region of Interest and virtual boundary monitoring
Accident Detection| Temporal vehicle movement and collision-pattern analysis
Theft Detection| Monitored object tracking and unexpected removal detection
Fight Detection| Human pose estimation and action recognition

Each detection module must be independently tested and validated. AI-generated alerts represent potential incidents and require human verification.

Problem Statement Alignment

Identified Problem| Project Solution
Continuous manual CCTV monitoring| AI DCAM automated video analysis
Delayed incident identification| Rule-based incident detection and alerts
Difficulty monitoring multiple cameras| Centralised monitoring workspace
Lack of organised evidence| Before, during and after incident evidence capture
Time-consuming investigations| Authorised, case-scoped recording search
Sensitive evidence exposure| Encrypted evidence vault
Unauthorised system access| Role-based access control
Incorrect AI predictions| Mandatory human verification
Fragmented investigation records| Case management and chronological timelines
Manual report preparation| PDF investigation report export
Lack of accountability| System audit logs and access management
Excessive data retention| Administrative data retention controls

Innovation and Uniqueness

- Unified security monitoring and investigation workspaces.
- Integration of AI-powered detection with affordable IoT hardware.
- Incident severity classification.
- Automated evidence capture surrounding potential incidents.
- Secure and case-scoped investigation management.
- Encrypted digital evidence storage.
- Human-reviewed visual search results.
- Automated investigation report generation.
- Modular architecture supporting future expansion.

Real-World Applications

- Smart cities and traffic monitoring.
- Educational institutions.
- Shopping malls and retail facilities.
- Industrial environments.
- Residential communities.
- Parking facilities.
- Authorised security investigations.

Expected Outcomes

- Reduced manual monitoring workload.
- Improved incident awareness.
- Faster evidence retrieval.
- More organised investigation workflows.
- Improved security and accountability.
- Affordable and scalable surveillance infrastructure.

Responsible AI and Privacy

The platform is designed to assist authorised personnel rather than independently determine criminal activity or guilt.

AI-generated alerts and possible visual matches require human verification. Investigation access must be case-scoped, authorised and auditable.

Detection accuracy, false-positive rates and processing performance must be evaluated before real-world deployment.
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
