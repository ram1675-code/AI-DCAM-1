from dataclasses import dataclass
from typing import Dict


@dataclass
class SeverityAssessment:
    severity: str  # Minor | Moderate | Severe | Uncertain
    rationale: str


def assess_incident_severity(
    category: str,
    confidence: float,
    involved_count: int,
    indicators: Dict[str, float],
) -> SeverityAssessment:
    """
    Rule-based incident severity assessment using detection confidence,
    involved tracked entities, and kinematic/temporal indicators.
    Never uses Gemini AI and never claims medical diagnosis.
    """
    if confidence < 0.42:
        return SeverityAssessment(
            severity="Uncertain",
            rationale=(
                f"Mean detection confidence ({confidence:.2f}) is below high-certainty threshold; "
                "requires operator verification."
            ),
        )

    if category == "vehicle_collision":
        iou_overlap = indicators.get("bbox_iou", 0.0)
        decel_ratio = indicators.get("deceleration_ratio", 0.0)
        if involved_count >= 2 and (iou_overlap >= 0.12 or decel_ratio >= 0.65) and confidence >= 0.65:
            return SeverityAssessment(
                severity="Severe",
                rationale=(
                    f"Multiple vehicles ({involved_count}) showed overlapping proximity "
                    f"(IoU={iou_overlap:.2f}) and abrupt deceleration (ratio={decel_ratio:.2f})."
                ),
            )
        if involved_count >= 2 and confidence >= 0.50:
            return SeverityAssessment(
                severity="Moderate",
                rationale=(
                    f"Close vehicle proximity and speed change observed across {involved_count} tracked vehicles."
                ),
            )
        return SeverityAssessment(
            severity="Uncertain",
            rationale="Insufficient kinematic overlap to confirm collision severity automatically.",
        )

    if category == "restricted_area":
        dwell_sec = indicators.get("zone_dwell_seconds", 0.0)
        if involved_count >= 2 or dwell_sec >= 8.0:
            return SeverityAssessment(
                severity="Severe",
                rationale=(
                    f"Sustained restricted-zone intrusion ({dwell_sec:.1f}s, {involved_count} tracked object(s))."
                ),
            )
        if dwell_sec >= 2.0:
            return SeverityAssessment(
                severity="Moderate",
                rationale=f"Confirmed multi-frame entry into restricted perimeter ({dwell_sec:.1f}s).",
            )
        return SeverityAssessment(
            severity="Minor",
            rationale="Brief boundary crossing inside configured restricted zone.",
        )

    if category == "suspicious_activity":
        dwell_sec = indicators.get("dwell_seconds", 0.0)
        reversals = indicators.get("direction_reversals", 0.0)
        if dwell_sec >= 25.0 or reversals >= 4:
            return SeverityAssessment(
                severity="Moderate",
                rationale=(
                    f"Extended loitering/pacing observed ({dwell_sec:.1f}s, {int(reversals)} direction changes)."
                ),
            )
        if dwell_sec >= 10.0:
            return SeverityAssessment(
                severity="Minor",
                rationale=f"Person lingered in monitored area for {dwell_sec:.1f}s.",
            )
        return SeverityAssessment(
            severity="Uncertain",
            rationale="Short duration observation; verify intent manually.",
        )

    if category == "unusual_movement":
        speed_px = indicators.get("speed_px", 0.0)
        spike_ratio = indicators.get("speed_spike_ratio", 1.0)
        if spike_ratio >= 3.2 and speed_px >= 140.0 and confidence >= 0.6:
            return SeverityAssessment(
                severity="Moderate",
                rationale=f"Sharp speed spike ({speed_px:.1f} px/s, {spike_ratio:.1f}x baseline).",
            )
        if spike_ratio >= 2.2:
            return SeverityAssessment(
                severity="Minor",
                rationale=f"Abrupt trajectory velocity shift observed ({speed_px:.1f} px/s).",
            )
        return SeverityAssessment(
            severity="Uncertain",
            rationale="Marginal velocity deviation; requires visual review.",
        )

    if category == "unusual_object_movement":
        stationary_sec = indicators.get("stationary_seconds", 0.0)
        if stationary_sec >= 20.0:
            return SeverityAssessment(
                severity="Moderate",
                rationale=f"Vehicle remained stopped in active lane for {stationary_sec:.1f}s.",
            )
        return SeverityAssessment(
            severity="Minor",
            rationale=f"Unusual object motion/stop pattern observed ({stationary_sec:.1f}s).",
        )

    return SeverityAssessment(
        severity="Uncertain",
        rationale="Event evidence did not match a higher severity rule.",
    )
