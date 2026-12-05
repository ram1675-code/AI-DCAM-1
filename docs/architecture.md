# AI DCAM – System Architecture

## 1. End-to-End Processing Pipeline

```text
React Frontend (Upload / RTSP URL / Monitoring Controls)
        │
        ▼  REST (Upload / Camera Config / Start-Stop)
FastAPI Backend (Non-blocking API + Background Worker Pool)
        │
        ▼
OpenCV Frame Processor (File or Authorized Stream + Rolling Frame Buffer)
        │
        ▼
Ultralytics YOLO Detector (Loaded once via ModelLoader; CPU/CUDA auto-select)
        │
        ▼
Object Tracker (Persistent Track IDs + Trajectory History)
        │
        ▼
Temporal Event Engine (Multi-frame analysis: Accident / Fall / Restricted Zone / Unusual)
        │
        ├──► No Incident ──► Stream annotated frame + detections over WebSocket
        │
        └──► Potential Incident (after cooldown check)
                ├──► Save screenshot & rolling video clip to storage/incidents/
                ├──► Persist Incident + Evidence rows in SQLite
                └──► Push real-time WebSocket alert to React Dashboard for human review
```

## 2. Design Principles

1. **Non-blocking Backend:** Video decoding, YOLO inference, and clip encoding run in dedicated worker threads/tasks outside FastAPI route handlers so REST calls remain responsive.
2. **Singleton Model Lifecycle:** `ai_engine/detection/model_loader.py` loads YOLO weights once and shares/manages inference across streams, supporting both CUDA GPU and CPU fallback.
3. **Multi-Frame Event Analysis:** Event detectors inspect sliding temporal windows of tracked object states (positions, velocities, aspect ratios, pose keypoints when enabled, and polygon intersections) rather than single-frame heuristics.
4. **Human-in-the-Loop:** All alerts are persisted with `status = "pending_review"` and accompanied by visual evidence (frame screenshot + short clip) for operator verification.
