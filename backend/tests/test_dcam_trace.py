import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(BACKEND_DIR), str(PROJECT_ROOT)):
    if p not in sys.path:
        sys.path.insert(0, p)

from ai_engine.reid.appearance_reid import AppearanceReIDEngine
from app.core.config import get_settings
from app.database.session import SessionLocal
from app.main import app
from app.models.models import (
    AuditLog,
    CameraSighting,
    CandidateMatch,
    EvidenceRecord,
    Investigation,
    InvestigationPermission,
    PersonOfInterestRecord,
    RecordingArchive,
    ReferenceEvidence,
    VerificationRecord,
)
from app.services.trace_demo_seed import seed_dcam_trace_demo_data


def test_dcam_trace_rbac_reid_search_verify_and_pdf_e2e():
    sample_video = PROJECT_ROOT / "sample_videos" / "cctv_pedestrians.avi"
    if not sample_video.exists():
        pytest.skip("sample_videos/cctv_pedestrians.avi not present")

    cfg = get_settings()
    created_inv_ids = []
    created_cam_id = "CAM-TRACE-01"

    try:
        with TestClient(app) as client:
            # 1. Unified single login + strict role-based authorization checks
            op_login = client.post(
                "/api/auth/login",
                json={
                    "username": cfg.OPERATOR_USERNAME,
                    "password": cfg.OPERATOR_PASSWORD,
                },
            )
            assert op_login.status_code == 200
            op_headers = {"Authorization": f"Bearer {op_login.json()['access_token']}"}

            # Security operator cannot access DCAM TRACE investigations or Admin
            assert client.get("/api/investigations", headers=op_headers).status_code == 403
            assert client.get("/api/admin/users", headers=op_headers).status_code == 403

            inv_login = client.post(
                "/api/auth/login",
                json={
                    "username": cfg.INVESTIGATOR_USERNAME,
                    "password": cfg.INVESTIGATOR_PASSWORD,
                },
            )
            assert inv_login.status_code == 200
            inv_headers = {"Authorization": f"Bearer {inv_login.json()['access_token']}"}

            # Authorized investigator cannot access Security Monitoring or Admin routes
            assert client.get("/api/cameras", headers=inv_headers).status_code == 403
            assert client.get("/api/admin/users", headers=inv_headers).status_code == 403

            admin_login = client.post(
                "/api/auth/login",
                json={
                    "username": cfg.ADMIN_USERNAME,
                    "password": cfg.ADMIN_PASSWORD,
                },
            )
            assert admin_login.status_code == 200
            admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

            # Admin uses the SAME single session across all 3 segments without re-logging in
            assert client.get("/api/analytics", headers=admin_headers).status_code == 200
            assert client.get("/api/investigations", headers=admin_headers).status_code == 200
            assert client.get("/api/admin/users", headers=admin_headers).status_code == 200
            assert client.get("/api/admin/audit-logs", headers=admin_headers).status_code == 200

            # 2. Admin configures camera & registers staged demo recording
            client.post(
                "/api/cameras/configure",
                headers=admin_headers,
                json={
                    "id": created_cam_id,
                    "name": "Trace Demo Walkway",
                    "ip_address": "192.168.1.210",
                    "stream_endpoint": ":81/stream",
                    "location": "West Plaza",
                    "enabled": False,
                    "fps_target": 10,
                },
            )
            now = datetime.now(timezone.utc)
            rec_resp = client.post(
                "/api/investigations/recordings/register",
                headers=inv_headers,
                json={
                    "camera_id": created_cam_id,
                    "title": "Staged Pedestrian Clip",
                    "file_path": str(sample_video),
                    "recorded_at": (now - timedelta(hours=1)).isoformat(),
                    "duration_seconds": 30.0,
                    "is_staged_demo": True,
                },
            )
            assert rec_resp.status_code == 201

            # 3. Investigator creates authorized case scoped ONLY to CAM-TRACE-01
            case_resp = client.post(
                "/api/investigations",
                headers=inv_headers,
                json={
                    "case_reference": "CASE-E2E-001",
                    "category": "Missing Person Inquiry",
                    "incident_reference": "INC-REF-001",
                    "description": "Staged E2E appearance inquiry.",
                    "authorization_reference": "AUTH-COURT-2026-99",
                    "search_start_date": (now - timedelta(days=1)).isoformat(),
                    "search_end_date": (now + timedelta(days=1)).isoformat(),
                    "allowed_cameras": [created_cam_id],
                    "poi_description": "Person wearing jacket in walkway clip",
                },
            )
            assert case_resp.status_code == 201
            inv_id = case_resp.json()["id"]
            created_inv_ids.append(inv_id)

            # 4. Extract a real person crop from frame #1 of sample_video to use as reference image
            cap = cv2.VideoCapture(str(sample_video))
            ok, frame1 = cap.read()
            cap.release()
            assert ok and frame1 is not None
            reid = AppearanceReIDEngine(weights_dir=cfg.resolved_storage_dir / "weights")
            crop, _ = reid.locate_person_crop(frame1)
            ok_enc, jpg_buf = cv2.imencode(".jpg", crop)
            assert ok_enc

            up_resp = client.post(
                f"/api/investigations/{inv_id}/evidence",
                headers=inv_headers,
                files={"file": ("poi_ref.jpg", jpg_buf.tobytes(), "image/jpeg")},
                data={"notes": "Staged reference crop"},
            )
            assert up_resp.status_code == 201
            ref_id = up_resp.json()["id"]

            # Decrypted image retrieval works for authorized investigator and blocks operator
            assert (
                client.get(
                    f"/api/investigations/{inv_id}/reference/{ref_id}/image",
                    headers=inv_headers,
                ).status_code
                == 200
            )
            assert (
                client.get(
                    f"/api/investigations/{inv_id}/reference/{ref_id}/image",
                    headers=op_headers,
                ).status_code
                == 403
            )

            # 5. Unauthorized camera search must be blocked
            unauth_search = client.post(
                f"/api/investigations/{inv_id}/search",
                headers=inv_headers,
                json={
                    "reference_evidence_id": ref_id,
                    "camera_ids": ["CAM-UNAUTHORIZED"],
                    "min_similarity": 0.60,
                },
            )
            assert unauth_search.status_code == 403

            # 6. Authorized visual search finds ranked non-facial candidates
            search_resp = client.post(
                f"/api/investigations/{inv_id}/search",
                headers=inv_headers,
                json={
                    "reference_evidence_id": ref_id,
                    "camera_ids": [created_cam_id],
                    "min_similarity": 0.55,
                },
            )
            assert search_resp.status_code == 200
            search_data = search_resp.json()
            assert search_data["matches_found"] >= 1
            top_match = search_data["candidates"][0]
            assert "Human verification required" in top_match["alert_message"]

            # 7. Human verification + Timeline + Network Map + PDF Report
            verif_resp = client.patch(
                f"/api/sightings/{top_match['id']}/review",
                headers=inv_headers,
                json={
                    "verification_status": "relevant_evidence",
                    "review_notes": "Clothing matches staged demonstration subject.",
                },
            )
            assert verif_resp.status_code == 200
            assert verif_resp.json()["verification_status"] == "relevant_evidence"

            tl_resp = client.get(f"/api/investigations/{inv_id}/timeline", headers=inv_headers)
            assert tl_resp.status_code == 200
            assert len(tl_resp.json()["entries"]) >= 1

            map_resp = client.get(f"/api/investigations/{inv_id}/network-map", headers=inv_headers)
            assert map_resp.status_code == 200

            pdf_resp = client.get(
                f"/api/investigations/{inv_id}/report?format=pdf", headers=inv_headers
            )
            assert pdf_resp.status_code == 200
            assert pdf_resp.headers["content-type"] == "application/pdf"
            assert pdf_resp.content.startswith(b"%PDF-")

            # 8. Session revocation immediately invalidates investigator token
            rev_resp = client.patch(
                f"/api/admin/users/{cfg.INVESTIGATOR_USERNAME}",
                headers=admin_headers,
                json={"revoke_sessions": True},
            )
            assert rev_resp.status_code == 200
            assert client.get("/api/investigations", headers=inv_headers).status_code == 401

            # Cleanup test camera & retention artifacts
            client.delete(f"/api/cameras/{created_cam_id}", headers=admin_headers)
    finally:
        with SessionLocal() as db:
            stale_e2e = [
                c.id
                for c in db.query(Investigation)
                .filter(Investigation.case_reference == "CASE-E2E-001")
                .all()
            ]
            cleanup_ids = list(set(created_inv_ids + stale_e2e))
            if cleanup_ids:
                db.query(VerificationRecord).filter(VerificationRecord.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(EvidenceRecord).filter(EvidenceRecord.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(CandidateMatch).filter(CandidateMatch.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(CameraSighting).filter(CameraSighting.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(ReferenceEvidence).filter(ReferenceEvidence.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(PersonOfInterestRecord).filter(PersonOfInterestRecord.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(InvestigationPermission).filter(InvestigationPermission.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(AuditLog).filter(AuditLog.investigation_id.in_(cleanup_ids)).delete(synchronize_session=False)
                db.query(Investigation).filter(Investigation.id.in_(cleanup_ids)).delete(synchronize_session=False)
            db.query(RecordingArchive).filter(RecordingArchive.camera_id == created_cam_id).delete(synchronize_session=False)
            db.commit()
        for inv_id in cleanup_ids:
            vdir = cfg.resolved_vault_dir / inv_id
            if vdir.exists():
                shutil.rmtree(vdir, ignore_errors=True)


def test_dcam_trace_demo_seed_idempotency_and_isolation():
    cfg = get_settings()
    with TestClient(app) as client:
        # Running seed twice must be strictly idempotent
        with SessionLocal() as db:
            seed_dcam_trace_demo_data(db)
            seed_dcam_trace_demo_data(db)

        inv_login = client.post(
            "/api/auth/login",
            json={
                "username": cfg.INVESTIGATOR_USERNAME,
                "password": cfg.INVESTIGATOR_PASSWORD,
            },
        )
        assert inv_login.status_code == 200
        headers = {"Authorization": f"Bearer {inv_login.json()['access_token']}"}

        # 1. Dashboard stats calculated from DB
        dash = client.get("/api/investigations/dashboard", headers=headers)
        assert dash.status_code == 200
        d = dash.json()
        assert d["total_cases"] == 12
        assert d["active_cases"] == 5
        assert d["cases_awaiting_review"] == 3
        assert d["closed_cases"] == 4
        assert d["candidate_sightings"] == 28
        assert d["verified_evidence_records"] == 9
        assert len(d["recent_activity"]) >= 5

        # 2. 5 Fictional POI records with valid synthetic images
        pois = client.get("/api/investigations/pois/all", headers=headers)
        assert pois.status_code == 200
        poi_items = pois.json()
        assert len(poi_items) == 5
        for p in poi_items:
            assert p["demo_data"] is True
            assert client.get(p["image_url"], headers=headers).status_code == 200

        # 3. Investigations list & 5 named cases
        cases = client.get("/api/investigations", headers=headers)
        assert cases.status_code == 200
        case_ids = {c["id"] for c in cases.json()}
        for cid in ("CASE-DCAM-001", "CASE-DCAM-002", "CASE-DCAM-003", "CASE-DCAM-004", "CASE-DCAM-005"):
            assert cid in case_ids

        # 4. Visual search on demo case returns labeled demonstration results
        case1 = client.get("/api/investigations/CASE-DCAM-001", headers=headers)
        assert case1.status_code == 200
        ref_id = case1.json()["reference_evidence"][0]["id"]
        search = client.post(
            "/api/investigations/CASE-DCAM-001/search",
            headers=headers,
            json={"reference_evidence_id": ref_id, "camera_ids": ["CAM-01", "CAM-02"], "min_similarity": 0.55},
        )
        assert search.status_code == 200
        s_data = search.json()
        assert s_data["is_demo_result"] is True
        assert "DEMONSTRATION RESULT - NOT REAL AI DETECTION" in s_data["notice"]
        assert s_data["matches_found"] >= 1

        # 5. Possible Sightings on CASE-DCAM-001 (8 items + valid images)
        sightings = client.get("/api/investigations/CASE-DCAM-001/sightings", headers=headers)
        assert sightings.status_code == 200
        s_items = sightings.json()
        assert len(s_items) == 8
        assert client.get(s_items[0]["screenshot_url"], headers=headers).status_code == 200

        # 6. Timeline chronological entries
        tl = client.get("/api/investigations/CASE-DCAM-001/timeline", headers=headers)
        assert tl.status_code == 200
        assert len(tl.json()["entries"]) >= 8

        # 7. Evidence Repository (10 demo records)
        ev = client.get("/api/investigations/evidence/all", headers=headers)
        assert ev.status_code == 200
        assert len(ev.json()) == 10

        # 8. Camera Network Map (5 Demo Zone locations)
        nmap = client.get("/api/investigations/CASE-DCAM-001/network-map", headers=headers)
        assert nmap.status_code == 200
        nodes = nmap.json()["cameras"]
        assert nmap.json()["demo_environment"] is True
        assert len(nodes) == 5

        # 9. Investigation Reports table & PDF download
        reps = client.get("/api/investigations/reports/list", headers=headers)
        assert reps.status_code == 200
        assert len(reps.json()) == 5
        pdf = client.get("/api/investigations/CASE-DCAM-001/report?format=pdf", headers=headers)
        assert pdf.status_code == 200
        assert pdf.content.startswith(b"%PDF-")

        # 10. Isolation check: Security Monitoring cameras table has zero Demo Zone cameras
        admin_login = client.post(
            "/api/auth/login",
            json={"username": cfg.ADMIN_USERNAME, "password": cfg.ADMIN_PASSWORD},
        )
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        cams = client.get("/api/cameras", headers=admin_headers)
        assert cams.status_code == 200
        for cam in cams.json():
            assert not cam["id"].startswith("CAM-0")
