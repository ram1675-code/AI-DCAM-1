from datetime import datetime, timezone
from typing import Dict
import uuid

from ai_engine.events.incident_engine import DetectedIncidentEvent
from ai_engine.events.severity import assess_incident_severity

RECOMMENDED_ACTIONS: Dict[str, str] = {
    "vehicle_collision": "Inspect before/during/after screenshots immediately and verify whether roadway assistance or emergency dispatch is required.",
    "restricted_area": "Verify identity and authorization of the tracked person inside the perimeter zone.",
    "unusual_movement": "Review live feed and saved frames to determine whether rapid movement reflects an operational hazard.",
    "suspicious_activity": "Monitor ongoing camera feed and verify whether prolonged presence warrants security patrol.",
    "unusual_object_movement": "Check whether the stopped vehicle is obstructing an active lane or experiencing a breakdown.",
}


def build_incident_report(
    event: DetectedIncidentEvent,
    camera_location: str,
) -> Dict:
    """
    Generates a structured, rule-based incident report directly from detection
    and ByteTrack evidence without any external generative AI calls.
    """
    dt = datetime.fromtimestamp(event.timestamp, tz=timezone.utc)
    incident_id = f"INC-{dt.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:4].upper()}"

    assessment = assess_incident_severity(
        category=event.category,
        confidence=event.confidence,
        involved_count=len(event.tracking_ids),
        indicators=event.indicators,
    )

    description = (
        f"{event.category_label} flagged at camera {event.camera_id} "
        f"({camera_location or 'unspecified location'}) involving "
        f"{', '.join(event.detected_classes) or 'tracked object(s)'} "
        f"(ByteTrack IDs: {', '.join(f'#{tid}' for tid in event.tracking_ids)}). "
        f"Severity assessed as {assessment.severity}: {assessment.rationale}"
    )

    return {
        "id": incident_id,
        "category": event.category,
        "category_label": event.category_label,
        "camera_id": event.camera_id,
        "camera_location": camera_location or "",
        "timestamp": dt,
        "severity": assessment.severity,
        "confidence": round(float(event.confidence), 4),
        "detected_classes": event.detected_classes,
        "confidence_values": event.confidence_values,
        "tracking_ids": event.tracking_ids,
        "description": description,
        "movement_observations": event.movement_observations,
        "recommended_action": RECOMMENDED_ACTIONS.get(
            event.category,
            "Review attached screenshots and update incident verification status.",
        ),
        "review_status": "pending_review",
    }
