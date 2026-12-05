export const INCIDENT_CATEGORIES = [
  { id: 'vehicle_collision', label: 'Possible Vehicle Collision' },
  { id: 'restricted_area', label: 'Restricted Area Entry' },
  { id: 'unusual_movement', label: 'Unusual Movement' },
  { id: 'suspicious_activity', label: 'Suspicious Activity' },
  { id: 'unusual_object_movement', label: 'Unusual Object Movement' },
];

export const SEVERITY_LEVELS = ['Minor', 'Moderate', 'Severe', 'Uncertain'];

export const REVIEW_STATUSES = [
  { id: 'pending_review', label: 'Pending Review' },
  { id: 'confirmed', label: 'Confirmed Incident' },
  { id: 'false_positive', label: 'False Positive' },
  { id: 'reviewed', label: 'Reviewed' },
];

export const DEFAULT_SETTINGS = {
  confidence_threshold: 0.35,
  iou_threshold: 0.45,
  yolo_model: 'yolo11n.pt',
  device: 'auto',
  process_fps: 10,
  cooldown_seconds: 20,
  enable_vehicle_collision: true,
  enable_restricted_area: true,
  enable_unusual_movement: true,
  enable_suspicious_activity: true,
  enable_unusual_object_movement: true,
  loitering_threshold_seconds: 10,
  collision_proximity_px: 85,
  speed_spike_threshold: 55,
  restricted_zone_polygon: [
    { x: 0.15, y: 0.35 },
    { x: 0.65, y: 0.35 },
    { x: 0.65, y: 0.85 },
    { x: 0.15, y: 0.85 },
  ],
};
