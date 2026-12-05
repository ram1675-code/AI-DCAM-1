# DCAM TRACE — Implementation Plan

## Workspace Separation
- **AI DCAM Security Monitoring** (`security_operator`, `system_administrator`): Live Monitoring, Incident Detection, Incident History, Camera Management, Settings.
- **DCAM TRACE Investigation Portal** (`authorized_investigator`, `system_administrator`): Investigation Dashboard, Person of Interest Records, New Investigation, Visual Search, Possible Sightings, Investigation Timeline, Evidence Repository, Camera Network Map, Investigation Reports.
- Both share registered camera metadata while strictly isolating investigation cases, reference images, sightings, and audit trails via RBAC and case-level `investigation_permissions`.

## Incremental Stages
1. **Separate Investigator Authentication & RBAC:** `roles` table (`security_operator`, `authorized_investigator`, `system_administrator`), portal-aware login, JWT session version validation, and role guards.
2. **Database & Vault Encryption:** Case, permission, POI, reference evidence, recording archive, sighting, candidate match, verification, and audit tables in SQLite + Fernet encryption at rest.
3. **Person Appearance Re-ID (`ai_engine/reid/`):** Image quality scoring, non-facial body appearance embedding (upper/lower garment + PyTorch multi-scale features), and multi-camera YOLO + ByteTrack search.
4. **Investigation APIs & PDF Export:** Full `/api/investigations*`, `/api/sightings*`, `/api/admin*`, timeline builder, audit logging, retention enforcement, and `fpdf2` PDF reports.
5. **DCAM TRACE Frontend & Verification:** Separate `DCAM TRACE` sidebar group, 9 pages/views, camera network map, human verification workflow, and end-to-end automated stage tests.
