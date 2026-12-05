import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from ai_engine.tracking.object_tracker import TrackState, VEHICLE_CLASSES

CATEGORY_LABELS = {
    "vehicle_collision": "Possible Vehicle Collision",
    "restricted_area": "Restricted Area Entry",
    "unusual_movement": "Unusual Movement",
    "suspicious_activity": "Suspicious Activity",
    "unusual_object_movement": "Unusual Object Movement",
}


@dataclass
class DetectedIncidentEvent:
    category: str
    category_label: str
    camera_id: str
    timestamp: float
    confidence: float
    detected_classes: List[str]
    confidence_values: Dict[str, float]
    tracking_ids: List[int]
    movement_observations: str
    indicators: Dict[str, float] = field(default_factory=dict)


def _bbox_iou(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)
    if inter_x2 <= inter_x1 or inter_y2 <= inter_y1:
        return 0.0
    inter_area = (inter_x2 - inter_x1) * (inter_y2 - inter_y1)
    area_a = max(1.0, (ax2 - ax1) * (ay2 - ay1))
    area_b = max(1.0, (bx2 - bx1) * (by2 - by1))
    return inter_area / (area_a + area_b - inter_area)


def _direction_reversals(track: TrackState) -> int:
    pts = list(track.history)
    if len(pts) < 5:
        return 0
    reversals = 0
    prev_dx, prev_dy = None, None
    for i in range(1, len(pts)):
        dx = pts[i].cx - pts[i - 1].cx
        dy = pts[i].cy - pts[i - 1].cy
        mag = math.hypot(dx, dy)
        if mag < 3.0:
            continue
        if prev_dx is not None:
            dot = dx * prev_dx + dy * prev_dy
            prev_mag = math.hypot(prev_dx, prev_dy)
            if prev_mag > 0 and (dot / (mag * prev_mag)) < -0.35:
                reversals += 1
        prev_dx, prev_dy = dx, dy
    return reversals


class IncidentDetectionEngine:
    """
    Evaluates multi-frame YOLO + ByteTrack states against configurable incident rules
    with per-event cooldowns to prevent duplicate alert storms.
    """

    def __init__(
        self,
        cooldown_seconds: float = 20.0,
        collision_proximity_px: float = 85.0,
        speed_spike_threshold: float = 55.0,
        loitering_threshold_seconds: float = 10.0,
        enable_vehicle_collision: bool = True,
        enable_restricted_area: bool = True,
        enable_unusual_movement: bool = True,
        enable_suspicious_activity: bool = True,
        enable_unusual_object_movement: bool = True,
    ) -> None:
        self.cooldown_seconds = cooldown_seconds
        self.collision_proximity_px = collision_proximity_px
        self.speed_spike_threshold = speed_spike_threshold
        self.loitering_threshold_seconds = loitering_threshold_seconds
        self.enable_vehicle_collision = enable_vehicle_collision
        self.enable_restricted_area = enable_restricted_area
        self.enable_unusual_movement = enable_unusual_movement
        self.enable_suspicious_activity = enable_suspicious_activity
        self.enable_unusual_object_movement = enable_unusual_object_movement

        self._last_trigger_ts: Dict[str, float] = {}

    def update_thresholds(self, config: Dict) -> None:
        self.cooldown_seconds = float(config.get("cooldown_seconds", self.cooldown_seconds))
        self.collision_proximity_px = float(
            config.get("collision_proximity_px", self.collision_proximity_px)
        )
        self.speed_spike_threshold = float(
            config.get("speed_spike_threshold", self.speed_spike_threshold)
        )
        self.loitering_threshold_seconds = float(
            config.get("loitering_threshold_seconds", self.loitering_threshold_seconds)
        )
        self.enable_vehicle_collision = bool(
            config.get("enable_vehicle_collision", self.enable_vehicle_collision)
        )
        self.enable_restricted_area = bool(
            config.get("enable_restricted_area", self.enable_restricted_area)
        )
        self.enable_unusual_movement = bool(
            config.get("enable_unusual_movement", self.enable_unusual_movement)
        )
        self.enable_suspicious_activity = bool(
            config.get("enable_suspicious_activity", self.enable_suspicious_activity)
        )
        self.enable_unusual_object_movement = bool(
            config.get("enable_unusual_object_movement", self.enable_unusual_object_movement)
        )

    def _in_cooldown(self, key: str, now_ts: float) -> bool:
        prev = self._last_trigger_ts.get(key)
        if prev is not None and (now_ts - prev) < self.cooldown_seconds:
            return True
        self._last_trigger_ts[key] = now_ts
        return False

    def evaluate(
        self,
        camera_id: str,
        active_tracks: List[TrackState],
        timestamp: float,
        restricted_zone_enabled: bool = True,
    ) -> List[DetectedIncidentEvent]:
        events: List[DetectedIncidentEvent] = []
        if not active_tracks:
            return events

        if self.enable_vehicle_collision:
            ev = self._check_vehicle_collision(camera_id, active_tracks, timestamp)
            if ev:
                events.append(ev)

        if self.enable_restricted_area and restricted_zone_enabled:
            events.extend(self._check_restricted_area(camera_id, active_tracks, timestamp))

        if self.enable_unusual_movement:
            events.extend(self._check_unusual_movement(camera_id, active_tracks, timestamp))

        if self.enable_suspicious_activity:
            events.extend(self._check_suspicious_activity(camera_id, active_tracks, timestamp))

        if self.enable_unusual_object_movement:
            events.extend(self._check_unusual_object_movement(camera_id, active_tracks, timestamp))

        return events

    def _check_vehicle_collision(
        self, camera_id: str, tracks: List[TrackState], ts: float
    ) -> Optional[DetectedIncidentEvent]:
        vehicles = [t for t in tracks if t.class_name in VEHICLE_CLASSES and len(t.history) >= 4]
        if len(vehicles) < 2:
            return None

        for i in range(len(vehicles)):
            for j in range(i + 1, len(vehicles)):
                v1, v2 = vehicles[i], vehicles[j]
                p1, p2 = v1.latest_point, v2.latest_point
                if not p1 or not p2:
                    continue

                dist = math.hypot(p1.cx - p2.cx, p1.cy - p2.cy)
                iou = _bbox_iou(p1.bbox, p2.bbox)
                if dist > self.collision_proximity_px and iou < 0.05:
                    continue

                # Check sudden deceleration across recent history
                v1_speeds = [pt.speed_px for pt in list(v1.history)[-6:]]
                v2_speeds = [pt.speed_px for pt in list(v2.history)[-6:]]
                v1_peak = max(v1_speeds[:-1]) if len(v1_speeds) > 1 else 0.0
                v2_peak = max(v2_speeds[:-1]) if len(v2_speeds) > 1 else 0.0
                decel_1 = ((v1_peak - p1.speed_px) / v1_peak) if v1_peak > 25.0 else 0.0
                decel_2 = ((v2_peak - p2.speed_px) / v2_peak) if v2_peak > 25.0 else 0.0
                max_decel = max(decel_1, decel_2)

                if iou >= 0.06 or (dist <= self.collision_proximity_px and max_decel >= 0.45):
                    pair = sorted([v1.track_id, v2.track_id])
                    key = f"{camera_id}:vehicle_collision:{pair[0]}-{pair[1]}"
                    if self._in_cooldown(key, ts):
                        continue
                    mean_conf = (v1.confidence + v2.confidence) / 2.0
                    return DetectedIncidentEvent(
                        category="vehicle_collision",
                        category_label=CATEGORY_LABELS["vehicle_collision"],
                        camera_id=camera_id,
                        timestamp=ts,
                        confidence=mean_conf,
                        detected_classes=sorted({v1.class_name, v2.class_name}),
                        confidence_values={
                            f"{v1.class_name}#{v1.track_id}": round(v1.confidence, 3),
                            f"{v2.class_name}#{v2.track_id}": round(v2.confidence, 3),
                        },
                        tracking_ids=pair,
                        movement_observations=(
                            f"Vehicles #{pair[0]} and #{pair[1]} converged to {dist:.1f}px "
                            f"(bbox IoU={iou:.2f}, max deceleration ratio={max_decel:.2f})."
                        ),
                        indicators={
                            "distance_px": dist,
                            "bbox_iou": iou,
                            "deceleration_ratio": max_decel,
                        },
                    )
        return None

    def _check_restricted_area(
        self, camera_id: str, tracks: List[TrackState], ts: float
    ) -> List[DetectedIncidentEvent]:
        events: List[DetectedIncidentEvent] = []
        for tr in tracks:
            if tr.class_name != "person":
                continue
            if tr.zone_frames >= 3 and tr.zone_entry_ts is not None:
                dwell = ts - tr.zone_entry_ts
                key = f"{camera_id}:restricted_area:{tr.track_id}"
                if self._in_cooldown(key, ts):
                    continue
                events.append(
                    DetectedIncidentEvent(
                        category="restricted_area",
                        category_label=CATEGORY_LABELS["restricted_area"],
                        camera_id=camera_id,
                        timestamp=ts,
                        confidence=tr.confidence,
                        detected_classes=[tr.class_name],
                        confidence_values={f"{tr.class_name}#{tr.track_id}": round(tr.confidence, 3)},
                        tracking_ids=[tr.track_id],
                        movement_observations=(
                            f"Tracked person #{tr.track_id} entered configured restricted zone "
                            f"and remained inside for {tr.zone_frames} frames ({dwell:.1f}s)."
                        ),
                        indicators={
                            "zone_frames": float(tr.zone_frames),
                            "zone_dwell_seconds": dwell,
                        },
                    )
                )
        return events

    def _check_unusual_movement(
        self, camera_id: str, tracks: List[TrackState], ts: float
    ) -> List[DetectedIncidentEvent]:
        events: List[DetectedIncidentEvent] = []
        for tr in tracks:
            if len(tr.history) < 6 or not tr.latest_point:
                continue
            speeds = [pt.speed_px for pt in list(tr.history)[:-1]]
            baseline = sum(speeds) / max(1, len(speeds))
            current_speed = tr.latest_point.speed_px
            spike_ratio = current_speed / max(15.0, baseline)

            if current_speed >= self.speed_spike_threshold and spike_ratio >= 2.3:
                key = f"{camera_id}:unusual_movement:{tr.track_id}"
                if self._in_cooldown(key, ts):
                    continue
                events.append(
                    DetectedIncidentEvent(
                        category="unusual_movement",
                        category_label=CATEGORY_LABELS["unusual_movement"],
                        camera_id=camera_id,
                        timestamp=ts,
                        confidence=tr.confidence,
                        detected_classes=[tr.class_name],
                        confidence_values={f"{tr.class_name}#{tr.track_id}": round(tr.confidence, 3)},
                        tracking_ids=[tr.track_id],
                        movement_observations=(
                            f"{tr.class_name.title()} #{tr.track_id} exhibited an abrupt velocity spike "
                            f"({current_speed:.1f} px/s vs {baseline:.1f} px/s baseline)."
                        ),
                        indicators={
                            "speed_px": current_speed,
                            "speed_spike_ratio": spike_ratio,
                        },
                    )
                )
        return events

    def _check_suspicious_activity(
        self, camera_id: str, tracks: List[TrackState], ts: float
    ) -> List[DetectedIncidentEvent]:
        events: List[DetectedIncidentEvent] = []
        for tr in tracks:
            if tr.class_name != "person" or len(tr.history) < 10:
                continue
            dwell = tr.dwell_seconds
            reversals = _direction_reversals(tr)
            if dwell >= self.loitering_threshold_seconds and (
                tr.total_displacement < 120.0 or reversals >= 3
            ):
                key = f"{camera_id}:suspicious_activity:{tr.track_id}"
                if self._in_cooldown(key, ts):
                    continue
                events.append(
                    DetectedIncidentEvent(
                        category="suspicious_activity",
                        category_label=CATEGORY_LABELS["suspicious_activity"],
                        camera_id=camera_id,
                        timestamp=ts,
                        confidence=tr.confidence,
                        detected_classes=[tr.class_name],
                        confidence_values={f"{tr.class_name}#{tr.track_id}": round(tr.confidence, 3)},
                        tracking_ids=[tr.track_id],
                        movement_observations=(
                            f"Person #{tr.track_id} loitered/paced in frame for {dwell:.1f}s "
                            f"with {reversals} trajectory direction reversals."
                        ),
                        indicators={
                            "dwell_seconds": dwell,
                            "direction_reversals": float(reversals),
                        },
                    )
                )
        return events

    def _check_unusual_object_movement(
        self, camera_id: str, tracks: List[TrackState], ts: float
    ) -> List[DetectedIncidentEvent]:
        events: List[DetectedIncidentEvent] = []
        for tr in tracks:
            if tr.class_name not in VEHICLE_CLASSES or len(tr.history) < 15:
                continue
            pts = list(tr.history)
            early_speeds = [p.speed_px for p in pts[:5]]
            recent_speeds = [p.speed_px for p in pts[-6:]]
            was_moving = (sum(early_speeds) / len(early_speeds)) > 25.0
            now_stopped = (sum(recent_speeds) / len(recent_speeds)) < 4.0
            if was_moving and now_stopped and tr.dwell_seconds >= 8.0:
                key = f"{camera_id}:unusual_object_movement:{tr.track_id}"
                if self._in_cooldown(key, ts):
                    continue
                events.append(
                    DetectedIncidentEvent(
                        category="unusual_object_movement",
                        category_label=CATEGORY_LABELS["unusual_object_movement"],
                        camera_id=camera_id,
                        timestamp=ts,
                        confidence=tr.confidence,
                        detected_classes=[tr.class_name],
                        confidence_values={f"{tr.class_name}#{tr.track_id}": round(tr.confidence, 3)},
                        tracking_ids=[tr.track_id],
                        movement_observations=(
                            f"{tr.class_name.title()} #{tr.track_id} stopped abruptly after active motion "
                            f"and remained stationary inside the monitored view."
                        ),
                        indicators={"stationary_seconds": tr.dwell_seconds},
                    )
                )
        return events
