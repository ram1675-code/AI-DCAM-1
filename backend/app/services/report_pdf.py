from pathlib import Path
from typing import Any, Dict, List
import tempfile
from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app.core.vault import read_decrypted


def _ascii(text: Any) -> str:
    return str(text or "").encode("latin-1", "replace").decode("latin-1")


class TracePDF(FPDF):
    def header(self):
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "B", 13)
        self.set_text_color(30, 58, 138)
        self.cell(
            0,
            8,
            "DCAM TRACE - Law Enforcement Investigation Report",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.set_font("Helvetica", "", 8)
        self.set_text_color(100, 116, 139)
        self.cell(
            0,
            5,
            "CONFIDENTIAL | Authorized Investigation Record | Non-Biometric Appearance Similarity Only",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        self.ln(3)

    def footer(self):
        self.set_y(-14)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(100, 116, 139)
        self.cell(0, 10, f"Page {self.page_no()}", align="C")


def build_investigation_pdf(
    report_data: Dict[str, Any],
    vault_root: Path,
) -> bytes:
    pdf = TracePDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    inv = report_data["investigation"]
    if inv.get("demo_data"):
        pdf.set_x(pdf.l_margin)
        pdf.set_fill_color(254, 243, 199)
        pdf.set_font("Helvetica", "B", 10)
        pdf.set_text_color(146, 64, 14)
        pdf.multi_cell(
            0,
            6,
            _ascii("DEMONSTRATION DOCUMENT - SAMPLE DATA ONLY (NOT REAL CCTV OR REAL INVESTIGATION EVIDENCE)"),
            border=1,
            fill=True,
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        pdf.ln(3)

    # Disclaimer banner
    pdf.set_x(pdf.l_margin)
    pdf.set_fill_color(241, 245, 249)
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(15, 23, 42)
    pdf.multi_cell(
        0,
        5,
        _ascii(
            "NOTICE: Visual similarity results are non-facial appearance leads for investigative review only. "
            "Candidate similarity is NOT proof of identity, guilt, or presence. All final evidence requires human verification."
        ),
        border=1,
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(4)

    # Case summary
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(15, 23, 42)
    pdf.cell(0, 7, "1. Investigation Metadata", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    meta_rows = [
        ("Investigation ID", inv["id"]),
        ("Case Reference", inv["case_reference"]),
        ("Category", inv["category"]),
        ("Incident Reference", inv["incident_reference"] or "N/A"),
        ("Authorized Investigator", inv["investigator_username"]),
        ("Legal Authorization Ref", inv["authorization_reference"]),
        ("Search Window", f"{inv['search_start_date']} to {inv['search_end_date']}"),
        ("Case Status", inv["status"]),
        ("Description", inv["description"] or "N/A"),
    ]
    for label, val in meta_rows:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 9)
        pdf.cell(52, 6, _ascii(f"{label}:"))
        pdf.set_font("Helvetica", "", 9)
        pdf.multi_cell(0, 6, _ascii(val), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(
        0,
        7,
        "2. Person of Interest & Reference Evidence",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_font("Helvetica", "", 9)
    for poi in report_data.get("poi_records", []):
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(
            0,
            5,
            _ascii(
                f"- {poi['poi_label']} ({poi['id']}) | Status: {poi['status']} | Notes: {poi['description']}"
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    for ref in report_data.get("reference_evidence", []):
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(
            0,
            5,
            _ascii(
                f"- Ref {ref['id']} ({ref['filename']}) | Quality: {ref['quality_label']} ({ref['quality_score']}) | SHA256: {ref['sha256_hash'][:24]}..."
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
        try:
            raw_bytes = read_decrypted(vault_root, ref["encrypted_path"])
            with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
                tmp.write(raw_bytes)
                tmp_path = tmp.name
            pdf.set_x(pdf.l_margin)
            pdf.image(tmp_path, w=30)
            Path(tmp_path).unlink(missing_ok=True)
            pdf.ln(2)
        except Exception:
            pass

    # Verified vs Unverified separation
    verified: List[Dict] = report_data.get("verified_evidence", [])
    candidates: List[Dict] = report_data.get("unverified_or_other_candidates", [])

    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(21, 128, 61)
    pdf.cell(
        0,
        7,
        f"3. Human-Verified Relevant Evidence ({len(verified)})",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_text_color(15, 23, 42)
    pdf.set_font("Helvetica", "", 9)
    if not verified:
        pdf.set_x(pdf.l_margin)
        pdf.cell(
            0,
            6,
            "No candidate sightings have been verified as relevant evidence yet.",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )
    for item in verified:
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(
            0,
            5,
            _ascii(
                f"- Match {item['id']} | Camera: {item['camera_id']} ({item['camera_location']}) | "
                f"Timestamp: {item['sighting_timestamp']} | Similarity: {round(item['similarity_score']*100)}% | "
                f"Quality: {item['image_quality_label']} | Verified By: {item['reviewed_by']} | "
                f"Notes: {item['review_notes']}"
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(180, 83, 9)
    pdf.cell(
        0,
        7,
        f"4. Unverified / Rejected / Inconclusive Candidate Sightings ({len(candidates)})",
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_text_color(15, 23, 42)
    pdf.set_font("Helvetica", "", 9)
    if not candidates:
        pdf.set_x(pdf.l_margin)
        pdf.cell(0, 6, "No unverified candidate sightings recorded.", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    for item in candidates:
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(
            0,
            5,
            _ascii(
                f"- Candidate {item['id']} | Status: {item['verification_status']} | Camera: {item['camera_id']} | "
                f"Timestamp: {item['sighting_timestamp']} | Similarity: {round(item['similarity_score']*100)}% | "
                f"Quality: {item['image_quality_label']} | SHA256: {item['sha256_hash'][:20]}..."
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    pdf.ln(3)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(0, 7, "5. Audit History (Latest 25 Events)", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 8)
    for log in report_data.get("audit_logs", [])[:25]:
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(
            0,
            4.5,
            _ascii(
                f"[{log['created_at']}] {log['actor_username']} ({log['actor_role']}) -> {log['action']} ({log['resource_type']} {log['resource_id']})"
            ),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
        )

    return bytes(pdf.output())
