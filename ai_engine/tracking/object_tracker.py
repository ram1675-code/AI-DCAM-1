import math
from collections import deque
from dataclasses import dataclass, field
from typing import Deque, Dict, List, Optional, Sequence, Set, Tuple

from ai_engine.detection.yolo_detector import DetectionItem

VEHICLE_CLASSES = {"car", "motorcycle", "bus", "truck"}


@dataclass
class TrackPoint:
    frame_index: int
    timestamp: float
    cx: float
    cy: float
    foot_x: float
    foot_y: float
    bbox: Tuple[float, float, float, float]
    speed_px: float = 0.0


@dataclass
class TrackState:
    track_id: int
    class_name: str
    first_seen_ts: float
    last_seen_ts: float
    last_frame_index: int
    confidence: float
    history: Deque[TrackPoint] = field(default_factory=lambda: deque(maxlen=60))
    zone_entry_ts: Optional[float] = None
    zone_frames: int = 0
    outside_zone_frames: int = 0

    @property
    def latest_point(self) -> Optional[TrackPoint]:
        return self.history[-1] if self.history else None

    @property
    def total_displacement(self) -> float:
        if len(self.history) < 2:
            return 0.0
        first = self.history[0]
        last = self.history[-1]
        return math.hypot(last.cx - first.cx, last.cy - first.cy)

    @property
    def dwell_seconds(self) -> float:
        return max(0.0, self.last_seen_ts - self.first_seen_ts)


def point_in_polygon(
    point: Tuple[float, float],
    polygon_px: Sequence[Tuple[float, float]],
) -> bool:
    """Ray-casting point-in-polygon check."""
    if len(polygon_px) < 3:
        return False
    x, y = point
    inside = False
    n = len(polygon_px)
    j = n - 1
    for i in range(n):
        xi, yi = polygon_px[i]
        xj, yj = polygon_px[j]
        intersects = ((yi > y) != (yj > y)) and (
            x < (xj - xi) * (y - yi) / ((yj - yi) if (yj - yi) != 0 else 1e-9) + xi
        )
        if intersects:
            inside = not inside
        j = i
    return inside


class ObjectTracker:
    """Maintains persistent ByteTrack trajectories, velocities, and zone state."""

    def __init__(self, max_stale_seconds: float = 15.0) -> None:
        self.max_stale_seconds = max_stale_seconds
        self.tracks: Dict[int, TrackState] = {}
        self.unique_people_ids: Set[int] = set()
        self.unique_vehicle_ids: Set[int] = set()
        self.active_track_ids: List[int] = []

    def update(
        self,
        detections: List[DetectionItem],
        frame_index: int,
        timestamp: float,
        restricted_polygon_px: Optional[Sequence[Tuple[float, float]]] = None,
    ) -> List[TrackState]:
        active_states: List[TrackState] = []
        self.active_track_ids = []

        for det in detections:
            if det.track_id is None:
                continue

            tid = det.track_id
            self.active_track_ids.append(tid)

            if det.class_name == "person":
                self.unique_people_ids.add(tid)
            elif det.class_name in VEHICLE_CLASSES:
                self.unique_vehicle_ids.add(tid)

            state = self.tracks.get(tid)
            if state is None:
                state = TrackState(
                    track_id=tid,
                    class_name=det.class_name,
                    first_seen_ts=timestamp,
                    last_seen_ts=timestamp,
                    last_frame_index=frame_index,
                    confidence=det.confidence,
                )
                self.tracks[tid] = state

            prev = state.latest_point
            speed_px = 0.0
            if prev is not None:
                dt = max(1e-3, timestamp - prev.timestamp)
                dist = math.hypot(det.center[0] - prev.cx, det.center[1] - prev.cy)
                speed_px = dist / dt

            state.class_name = det.class_name
            state.confidence = det.confidence
            state.last_seen_ts = timestamp
            state.last_frame_index = frame_index
            state.history.append(
                TrackPoint(
                    frame_index=frame_index,
                    timestamp=timestamp,
                    cx=det.center[0],
                    cy=det.center[1],
                    foot_x=det.footpoint[0],
                    foot_y=det.footpoint[1],
                    bbox=det.bbox,
                    speed_px=speed_px,
                )
            )

            if restricted_polygon_px:
                inside = point_in_polygon(det.footpoint, restricted_polygon_px)
                if inside:
                    if state.zone_entry_ts is None:
                        state.zone_entry_ts = timestamp
                    state.zone_frames += 1
                    state.outside_zone_frames = 0
                else:
                    state.outside_zone_frames += 1
                    if state.outside_zone_frames >= 5:
                        state.zone_entry_ts = None
                        state.zone_frames = 0

            active_states.append(state)

        stale_ids = [
            tid
            for tid, st in self.tracks.items()
            if (timestamp - st.last_seen_ts) > self.max_stale_seconds
        ]
        for tid in stale_ids:
            self.tracks.pop(tid, None)

        return active_states

    def summary(self) -> Dict[str, int]:
        return {
            "active_tracked_count": len(self.active_track_ids),
            "unique_people_total": len(self.unique_people_ids),
            "unique_vehicles_total": len(self.unique_vehicle_ids),
        }

    def get_active_tracks_snapshot(self) -> List[Dict]:
        snapshots: List[Dict] = []
        for tid in self.active_track_ids:
            st = self.tracks.get(tid)
            if not st or not st.latest_point:
                continue
            lp = st.latest_point
            snapshots.append(
                {
                    "track_id": st.track_id,
                    "class_name": st.class_name,
                    "confidence": round(st.confidence, 4),
                    "bbox": [round(float(v), 1) for v in lp.bbox],
                    "speed_px": round(lp.speed_px, 2),
                    "dwell_seconds": round(st.dwell_seconds, 2),
                    "in_restricted_zone": st.zone_frames > 0,
                    "trajectory": [[round(p.cx, 1), round(p.cy, 1)] for p in list(st.history)[-15:]],
                }
            )
        return snapshots
