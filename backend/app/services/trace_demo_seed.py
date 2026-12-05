import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Tuple

import cv2
import numpy as np
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.vault import encrypt_and_store
from app.models.models import (
    AuditLog,
    CameraSighting,
    CandidateMatch,
    EvidenceRecord,
    Investigation,
    InvestigationPermission,
    PersonOfInterestRecord,
    ReferenceEvidence,
    VerificationRecord,
)

logger = logging.getLogger("aidcam.trace_demo_seed")

DEMO_CAMERA_ZONES: List[Dict] = [
    {"camera_id": "CAM-01", "name": "Demo North Gate", "location": "Demo Zone A", "map_x": 18.0, "map_y": 26.0},
    {"camera_id": "CAM-02", "name": "Demo West Courtyard", "location": "Demo Zone B", "map_x": 45.0, "map_y": 22.0},
    {"camera_id": "CAM-03", "name": "Demo Transit Lobby", "location": "Demo Zone C", "map_x": 76.0, "map_y": 30.0},
    {"camera_id": "CAM-04", "name": "Demo South Walkway", "location": "Demo Zone D", "map_x": 32.0, "map_y": 72.0},
    {"camera_id": "CAM-05", "name": "Demo Loading Perimeter", "location": "Demo Zone E", "map_x": 70.0, "map_y": 74.0},
]


def _render_synthetic_poi_image(
    ref_id: str,
    person_name: str,
    jacket_bgr: Tuple[int, int, int],
    pants_bgr: Tuple[int, int, int],
) -> bytes:
    """Renders a clearly synthetic, non-photorealistic appearance avatar card (not a real person)."""
    canvas = np.full((260, 200, 3), (24, 32, 52), dtype=np.uint8)
    # Grid accent
    for x in range(0, 200, 25):
        cv2.line(canvas, (x, 0), (x, 260), (35, 48, 76), 1)
    for y in range(0, 260, 25):
        cv2.line(canvas, (0, y), (200, y), (35, 48, 76), 1)

    # Neutral abstract silhouette (non-facial)
    cv2.circle(canvas, (100, 62), 20, (148, 163, 184), -1)
    cv2.rectangle(canvas, (64, 88), (136, 155), jacket_bgr, -1)
    cv2.rectangle(canvas, (72, 155), (96, 218), pants_bgr, -1)
    cv2.rectangle(canvas, (104, 155), (128, 218), pants_bgr, -1)

    # Explicit synthetic demo banner
    cv2.rectangle(canvas, (0, 0), (200, 24), (37, 99, 235), -1)
    cv2.putText(canvas, "SYNTHETIC DEMO PROFILE", (10, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1, cv2.LINE_AA)
    cv2.rectangle(canvas, (0, 230), (200, 260), (15, 23, 42), -1)
    cv2.putText(canvas, f"{ref_id} | {person_name[:18]}", (8, 249), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (226, 232, 240), 1, cv2.LINE_AA)

    ok, buf = cv2.imencode(".jpg", canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    assert ok
    return buf.tobytes()


def _render_synthetic_sighting_frame(
    sight_id: str,
    camera_id: str,
    location: str,
    similarity: float,
    jacket_bgr: Tuple[int, int, int],
    pants_bgr: Tuple[int, int, int],
) -> bytes:
    """Renders a clearly labeled synthetic demonstration sighting thumbnail."""
    canvas = np.full((240, 360, 3), (14, 20, 36), dtype=np.uint8)
    # Perspective schematic floor lines
    cv2.line(canvas, (0, 180), (360, 180), (45, 62, 95), 1)
    cv2.line(canvas, (40, 240), (140, 120), (35, 50, 78), 1)
    cv2.line(canvas, (320, 240), (220, 120), (35, 50, 78), 1)

    # Synthetic candidate silhouette + bounding box
    cv2.circle(canvas, (180, 92), 13, (148, 163, 184), -1)
    cv2.rectangle(canvas, (158, 108), (202, 155), jacket_bgr, -1)
    cv2.rectangle(canvas, (163, 155), (178, 202), pants_bgr, -1)
    cv2.rectangle(canvas, (182, 155), (197, 202), pants_bgr, -1)
    cv2.rectangle(canvas, (146, 72), (214, 210), (245, 158, 11), 2)

    cv2.rectangle(canvas, (0, 0), (360, 24), (180, 83, 9), -1)
    cv2.putText(
        canvas,
        "DEMONSTRATION RESULT - NOT REAL AI DETECTION",
        (8, 16),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.41,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )
    cv2.rectangle(canvas, (0, 214), (360, 240), (10, 15, 28), -1)
    cv2.putText(
        canvas,
        f"{sight_id} | {camera_id} ({location}) | Sim {int(similarity*100)}%",
        (8, 231),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.4,
        (226, 232, 240),
        1,
        cv2.LINE_AA,
    )

    ok, buf = cv2.imencode(".jpg", canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    assert ok
    return buf.tobytes()


def seed_dcam_trace_demo_data(db: Session) -> None:
    """
    Idempotently seeds DCAM TRACE demonstration records ONLY.
    Never modifies users, roles, cameras, security incidents, or admin settings.
    """
    if db.query(Investigation).filter(Investigation.demo_data.is_(True)).count() > 0:
        return

    cfg = get_settings()
    vault_root = cfg.resolved_vault_dir
    vault_root.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)

    # 12 Demo Investigations: 5 active, 3 awaiting_review (Under Review), 4 closed
    case_specs = [
        ("CASE-DCAM-001", "Property Theft", "Demo Zone A", "CAM-01", "active", "Demo Case 001: Unattended equipment reported missing near Demo Zone A entrance."),
        ("CASE-DCAM-002", "Vehicle Theft", "Demo Zone B", "CAM-02", "awaiting_review", "Demo Case 002: Demonstration inquiry regarding unauthorized vehicle access at Demo Zone B."),
        ("CASE-DCAM-003", "Suspicious Activity", "Demo Zone C", "CAM-03", "active", "Demo Case 003: Repeated after-hours access inquiry in Demo Zone C lobby."),
        ("CASE-DCAM-004", "Missing Property", "Demo Zone D", "CAM-04", "closed", "Demo Case 004: Archived parcel misplacement inquiry at Demo Zone D."),
        ("CASE-DCAM-005", "Property Theft", "Demo Zone E", "CAM-05", "awaiting_review", "Demo Case 005: Demonstration perimeter package inquiry at Demo Zone E."),
        ("CASE-DCAM-006", "Missing Property", "Demo Zone A", "CAM-01", "active", "Demo Case 006: Lost transit badge inquiry in Demo Zone A."),
        ("CASE-DCAM-007", "Suspicious Activity", "Demo Zone B", "CAM-02", "active", "Demo Case 007: Perimeter loitering review in Demo Zone B."),
        ("CASE-DCAM-008", "Vehicle Theft", "Demo Zone C", "CAM-03", "closed", "Demo Case 008: Resolved fleet key recovery inquiry in Demo Zone C."),
        ("CASE-DCAM-009", "Property Theft", "Demo Zone D", "CAM-04", "awaiting_review", "Demo Case 009: Storage locker inspection follow-up in Demo Zone D."),
        ("CASE-DCAM-010", "Missing Property", "Demo Zone E", "CAM-05", "closed", "Demo Case 010: Closed courier misrouting check in Demo Zone E."),
        ("CASE-DCAM-011", "Suspicious Activity", "Demo Zone A", "CAM-01", "active", "Demo Case 011: Demonstration night-shift corridor inquiry."),
        ("CASE-DCAM-012", "Property Theft", "Demo Zone B", "CAM-02", "closed", "Demo Case 012: Closed equipment return verification."),
    ]

    demo_cams = [c["camera_id"] for c in DEMO_CAMERA_ZONES]
    for idx, (cid, cat, loc, ref_cam, st, desc) in enumerate(case_specs):
        created_ts = now - timedelta(days=14 - idx)
        inv = Investigation(
            id=cid,
            case_reference=cid,
            category=cat,
            incident_reference=f"{ref_cam}-INC-DEMO-{idx+1:02d}",
            description=desc,
            investigator_username="investigator",
            authorization_reference=f"DEMO-AUTH-2026-{100+idx}",
            search_start_date=created_ts - timedelta(days=1),
            search_end_date=now,
            status=st,
            location=loc,
            reference_camera=ref_cam,
            demo_data=True,
            retention_until=now + timedelta(days=90),
            created_by="investigator",
            created_at=created_ts,
        )
        db.add(inv)
        db.flush()

        for uname in ("investigator", "admin"):
            db.add(
                InvestigationPermission(
                    investigation_id=cid,
                    username=uname,
                    allowed_cameras_json=json.dumps(demo_cams),
                    can_search=True,
                    can_verify=True,
                    can_export=True,
                    granted_by="admin",
                )
            )

    # 5 Fictional POI profiles + Synthetic Encrypted Reference Photographs
    poi_specs = [
        ("POI-DEMO-01", "CASE-DCAM-001", "Liam Mercer (Demo)", "Property Theft", "active", "Fictional demo profile: Navy jacket, slate trousers, dark shoulder bag.", (140, 72, 40), (75, 85, 99)),
        ("POI-DEMO-02", "CASE-DCAM-002", "Nadia Vance (Demo)", "Vehicle Theft", "awaiting_review", "Fictional demo profile: Crimson windbreaker, charcoal trousers.", (60, 60, 190), (50, 58, 70)),
        ("POI-DEMO-03", "CASE-DCAM-003", "Owen Reyes (Demo)", "Suspicious Activity", "active", "Fictional demo profile: Olive parka, khaki trousers.", (65, 115, 80), (110, 145, 165)),
        ("POI-DEMO-04", "CASE-DCAM-004", "Priya Nair (Demo)", "Missing Property", "closed", "Fictional demo profile: Teal coat, dark denim.", (145, 130, 45), (90, 65, 50)),
        ("POI-DEMO-05", "CASE-DCAM-005", "Caleb Brooks (Demo)", "Property Theft", "awaiting_review", "Fictional demo profile: Amber vest over dark pullover.", (45, 145, 220), (45, 55, 70)),
    ]

    ref_by_case: Dict[str, str] = {}
    ev_counter = 1
    for p_idx, (poi_id, cid, pname, cat, st, desc, j_col, p_col) in enumerate(poi_specs):
        created_ts = now - timedelta(days=10 - p_idx)
        db.add(
            PersonOfInterestRecord(
                id=poi_id,
                investigation_id=cid,
                poi_label=f"Person of Interest #{p_idx + 1}",
                person_name=pname,
                case_reference=cid,
                category=cat,
                description=desc,
                authorization_reference=f"DEMO-AUTH-2026-{100+p_idx}",
                search_permissions_summary="DEMO SCOPE: CAM-01, CAM-02, CAM-03, CAM-04, CAM-05",
                status=st,
                demo_data=True,
                created_by="investigator",
                created_at=created_ts,
            )
        )

        ref_id = f"REF-DEMO-{p_idx + 1:02d}"
        ref_bytes = _render_synthetic_poi_image(poi_id, pname, j_col, p_col)
        rel_path, sha_hex = encrypt_and_store(vault_root, cid, "reference", f"{ref_id}.jpg", ref_bytes)
        dummy_emb = [0.2 if (k % 5 == p_idx) else 0.05 for k in range(32)]
        db.add(
            ReferenceEvidence(
                id=ref_id,
                investigation_id=cid,
                poi_id=poi_id,
                filename=f"{poi_id}_synthetic.jpg",
                encrypted_path=rel_path,
                sha256_hash=sha_hex,
                quality_score=0.91 - p_idx * 0.03,
                quality_label="High",
                embedding_json=json.dumps(dummy_emb),
                notes=f"DEMO DATA: {desc}",
                demo_data=True,
                uploaded_by="investigator",
                created_at=created_ts,
            )
        )
        ref_by_case[cid] = ref_id

        # First 5 of the 10 Evidence Repository entries (Reference Evidence)
        db.add(
            EvidenceRecord(
                id=f"EVR-DEMO-{ev_counter:02d}",
                investigation_id=cid,
                record_type="reference",
                source_ref_id=ref_id,
                camera_id=f"CAM-0{p_idx + 1}",
                original_timestamp=created_ts,
                recording_reference=f"DEMO-REF-{p_idx + 1:02d} (DEMO HASH)",
                sha256_hash=sha_hex,
                encrypted_file_path=rel_path,
                investigator_notes=f"DEMO DATA: Synthetic reference photograph for {pname}.",
                uploaded_by="investigator",
                verification_status="relevant_evidence" if p_idx < 3 else "reviewed",
                demo_data=True,
                created_at=created_ts,
            )
        )
        ev_counter += 1

    # Add reference placeholders for CASE-DCAM-006..011 so all 28 sightings link cleanly to a reference
    for extra_idx in range(6, 12):
        cid = f"CASE-DCAM-{extra_idx:03d}"
        ref_id = f"REF-DEMO-{extra_idx:02d}"
        ref_bytes = _render_synthetic_poi_image(f"POI-DEMO-{extra_idx:02d}", f"Demo Subject {extra_idx}", (100, 110, 130), (60, 70, 85))
        rel_path, sha_hex = encrypt_and_store(vault_root, cid, "reference", f"{ref_id}.jpg", ref_bytes)
        db.add(
            ReferenceEvidence(
                id=ref_id,
                investigation_id=cid,
                poi_id=None,
                filename=f"demo_ref_{extra_idx:02d}.jpg",
                encrypted_path=rel_path,
                sha256_hash=sha_hex,
                quality_score=0.82,
                quality_label="High",
                embedding_json=json.dumps([0.1] * 32),
                notes="DEMO DATA synthetic reference.",
                demo_data=True,
                uploaded_by="investigator",
            )
        )
        ref_by_case[cid] = ref_id

    # 28 Synthetic Candidate Sightings total:
    # - 8 sightings on CASE-DCAM-001 (with exact Day 1, Day 2, Day 3 progression + inconclusive)
    # - 20 sightings across CASE-DCAM-002..CASE-DCAM-011 (2 each)
    # - Exactly 9 total marked 'relevant_evidence' -> Verified Evidence Records = 9
    day1 = (now - timedelta(days=3)).replace(hour=9, minute=15, second=0, microsecond=0)
    case1_sightings = [
        # (cam_idx, offset_hours, sim, qual_score, qual_label, verif_status, notes)
        (0, 0.0, 0.91, 0.89, "High", "relevant_evidence", "Day 1: CAM-01 original incident evidence frame (DEMO)."),
        (1, 2.5, 0.84, 0.85, "High", "relevant_evidence", "Day 1: CAM-02 candidate visual similarity (DEMO)."),
        (2, 26.0, 0.79, 0.78, "Medium", "relevant_evidence", "Day 2: CAM-03 additional candidate sighting (DEMO)."),
        (2, 49.0, 0.68, 0.64, "Medium", "inconclusive", "Day 3: Investigator reviews evidence; candidate marked inconclusive due to partial occlusion (DEMO)."),
        (3, 50.5, 0.64, 0.59, "Medium", "rejected", "Day 3: Rejected candidate — garment pattern mismatch (DEMO)."),
        (4, 52.0, 0.74, 0.76, "Medium", "pending_review", "Awaiting investigator verification (DEMO)."),
        (0, 54.0, 0.71, 0.72, "Medium", "pending_review", "Awaiting investigator verification (DEMO)."),
        (1, 56.0, 0.69, 0.66, "Medium", "reviewed", "Reviewed for baseline context (DEMO)."),
    ]

    sighting_counter = 0
    for s_idx, (cam_i, hrs, sim, q_score, q_label, verif, note) in enumerate(case1_sightings):
        sighting_counter += 1
        cam_info = DEMO_CAMERA_ZONES[cam_i]
        sight_id = f"SGT-DEMO-{sighting_counter:03d}"
        match_id = f"MAT-DEMO-{sighting_counter:03d}"
        ts = day1 + timedelta(hours=hrs)
        img_bytes = _render_synthetic_sighting_frame(
            sight_id, cam_info["camera_id"], cam_info["location"], sim, (140, 72, 40), (75, 85, 99)
        )
        rel_path, sha_hex = encrypt_and_store(
            vault_root, "CASE-DCAM-001", "sightings", f"{sight_id}.jpg", img_bytes
        )

        db.add(
            CameraSighting(
                id=sight_id,
                investigation_id="CASE-DCAM-001",
                camera_id=cam_info["camera_id"],
                camera_location=cam_info["location"],
                recording_ref=f"DEMO-REC-{cam_info['camera_id']}-01",
                sighting_timestamp=ts,
                frame_index=120 + s_idx * 45,
                track_id=101 + s_idx,
                encrypted_screenshot_path=rel_path,
                sha256_hash=sha_hex,
                image_quality_score=q_score,
                image_quality_label=q_label,
                similarity_score=sim,
                bbox_json=json.dumps([146, 72, 214, 210]),
                is_staged_demo=True,
                demo_data=True,
                created_at=ts,
            )
        )
        db.flush()

        db.add(
            CandidateMatch(
                id=match_id,
                investigation_id="CASE-DCAM-001",
                reference_evidence_id=ref_by_case["CASE-DCAM-001"],
                sighting_id=sight_id,
                similarity_score=sim,
                rank_order=s_idx + 1,
                verification_status=verif,
                alert_message="DEMONSTRATION RESULT - NOT REAL AI DETECTION. Possible visual match found. Human verification required.",
                reviewed_by="investigator" if verif != "pending_review" else None,
                reviewed_at=(ts + timedelta(hours=1)) if verif != "pending_review" else None,
                review_notes=note,
                demo_data=True,
                created_at=ts,
            )
        )

        if verif != "pending_review":
            db.add(
                VerificationRecord(
                    investigation_id="CASE-DCAM-001",
                    candidate_match_id=match_id,
                    previous_status="pending_review",
                    new_status=verif,
                    decision_notes=note,
                    verified_by="investigator",
                    verified_at=day1 + timedelta(days=2, hours=2 + s_idx),
                )
            )

        # Add 5 sighting EvidenceRecords to bring total Evidence Repository demo records to 10 (5 ref + 5 sighting)
        if ev_counter <= 10:
            db.add(
                EvidenceRecord(
                    id=f"EVR-DEMO-{ev_counter:02d}",
                    investigation_id="CASE-DCAM-001",
                    record_type="sighting",
                    source_ref_id=sight_id,
                    camera_id=cam_info["camera_id"],
                    original_timestamp=ts,
                    recording_reference=f"DEMO-REC-{cam_info['camera_id']}-01 (DEMO HASH)",
                    sha256_hash=sha_hex,
                    encrypted_file_path=rel_path,
                    investigator_notes=note,
                    uploaded_by="system_demo_indexer",
                    verification_status=verif,
                    demo_data=True,
                    created_at=ts,
                )
            )
            ev_counter += 1

    # Remaining 20 sightings across CASE-DCAM-002..CASE-DCAM-011 (2 each)
    # 3 are already 'relevant_evidence' on CASE-DCAM-001; mark 6 more as 'relevant_evidence' => total 9
    for c_num in range(2, 12):
        cid = f"CASE-DCAM-{c_num:03d}"
        for pair_idx in range(2):
            sighting_counter += 1
            cam_info = DEMO_CAMERA_ZONES[(c_num + pair_idx) % len(DEMO_CAMERA_ZONES)]
            sight_id = f"SGT-DEMO-{sighting_counter:03d}"
            match_id = f"MAT-DEMO-{sighting_counter:03d}"
            ts = now - timedelta(days=12 - c_num, hours=pair_idx * 3 + 1)
            sim = round(0.86 - pair_idx * 0.08 - (c_num % 3) * 0.03, 2)
            # First sighting of CASE-002..CASE-007 (6 items) => 'relevant_evidence' (3 + 6 = 9 total)
            verif = "relevant_evidence" if (pair_idx == 0 and c_num <= 7) else (
                "inconclusive" if pair_idx == 1 and c_num % 2 == 0 else "pending_review"
            )
            img_bytes = _render_synthetic_sighting_frame(
                sight_id, cam_info["camera_id"], cam_info["location"], sim, (60, 80, 175), (50, 58, 70)
            )
            rel_path, sha_hex = encrypt_and_store(
                vault_root, cid, "sightings", f"{sight_id}.jpg", img_bytes
            )
            db.add(
                CameraSighting(
                    id=sight_id,
                    investigation_id=cid,
                    camera_id=cam_info["camera_id"],
                    camera_location=cam_info["location"],
                    recording_ref=f"DEMO-REC-{cam_info['camera_id']}-{c_num:02d}",
                    sighting_timestamp=ts,
                    frame_index=80 + pair_idx * 35,
                    track_id=200 + sighting_counter,
                    encrypted_screenshot_path=rel_path,
                    sha256_hash=sha_hex,
                    image_quality_score=0.81 if pair_idx == 0 else 0.67,
                    image_quality_label="High" if pair_idx == 0 else "Medium",
                    similarity_score=sim,
                    bbox_json=json.dumps([146, 72, 214, 210]),
                    is_staged_demo=True,
                    demo_data=True,
                    created_at=ts,
                )
            )
            db.flush()
            db.add(
                CandidateMatch(
                    id=match_id,
                    investigation_id=cid,
                    reference_evidence_id=ref_by_case[cid],
                    sighting_id=sight_id,
                    similarity_score=sim,
                    rank_order=pair_idx + 1,
                    verification_status=verif,
                    alert_message="DEMONSTRATION RESULT - NOT REAL AI DETECTION. Possible visual match found. Human verification required.",
                    reviewed_by="investigator" if verif != "pending_review" else None,
                    reviewed_at=(ts + timedelta(hours=1)) if verif != "pending_review" else None,
                    review_notes=f"Synthetic demo match for {cid} (DEMO DATA).",
                    demo_data=True,
                    created_at=ts,
                )
            )

    # Scoped Investigation Audit Activity (only investigation_id != None)
    demo_audits = [
        ("CASE-DCAM-001", "trace.demo_case_created", "investigation", "CASE-DCAM-001"),
        ("CASE-DCAM-001", "trace.candidate_verified", "candidate_match", "MAT-DEMO-001"),
        ("CASE-DCAM-001", "trace.candidate_marked_inconclusive", "candidate_match", "MAT-DEMO-004"),
        ("CASE-DCAM-002", "trace.demo_case_created", "investigation", "CASE-DCAM-002"),
        ("CASE-DCAM-003", "trace.visual_search_demo", "reference_evidence", "REF-DEMO-03"),
        ("CASE-DCAM-004", "trace.report_exported_pdf", "report", "CASE-DCAM-004"),
        ("CASE-DCAM-005", "trace.reference_uploaded", "reference_evidence", "REF-DEMO-05"),
    ]
    for a_idx, (inv_id, act, rtype, rid) in enumerate(demo_audits):
        db.add(
            AuditLog(
                investigation_id=inv_id,
                actor_username="investigator",
                actor_role="authorized_investigator",
                action=act,
                resource_type=rtype,
                resource_id=rid,
                details_json=json.dumps({"demo_data": True}),
                created_at=now - timedelta(hours=len(demo_audits) - a_idx),
            )
        )

    db.commit()
    logger.info("Seeded idempotent DCAM TRACE demonstration dataset (12 cases, 5 POIs, 28 sightings, 9 verified).")
