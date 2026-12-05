import { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  Cpu,
  HardDrive,
  RotateCcw,
  Save,
  Sliders,
  Gauge,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import { settingsApi } from '../services/api';
import { DEFAULT_SETTINGS } from '../services/demoData';
import { useAlerts } from '../context/AlertContext';
import { useToast } from '../context/ToastContext';

const TABS = [
  { id: 'ai', label: 'AI Configuration', icon: Cpu },
  { id: 'thresholds', label: 'Detection Thresholds', icon: Gauge },
  { id: 'camera', label: 'Camera Processing', icon: Camera },
  { id: 'notifications', label: 'Notification Settings', icon: Bell },
  { id: 'storage', label: 'Video Storage', icon: HardDrive },
  { id: 'preferences', label: 'System Preferences', icon: Sliders },
];

export default function SettingsPage() {
  const { wsStatus } = useAlerts();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('ai');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      try {
        const res = await settingsApi.get();
        if (active) {
          setSettings({ ...DEFAULT_SETTINGS, ...res.data });
        }
      } catch {
        // Retain default thresholds if request fails
      }
    }
    loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await settingsApi.update(settings);
      setSettings({ ...DEFAULT_SETTINGS, ...res.data });
      showToast({
        type: 'success',
        title: 'Settings Saved',
        message: 'Pipeline configuration persisted to database and pushed to active camera workers.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: 'Requires System Administrator role or valid backend connection.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
    showToast({
      type: 'info',
      title: 'Defaults Loaded',
      message: 'Click Save Configuration to persist default parameters.',
    });
  };

  const updateVertex = (index, axis, value) => {
    const clamped = Math.max(0, Math.min(1, Number(value) || 0));
    setSettings((prev) => ({
      ...prev,
      restricted_zone_polygon: prev.restricted_zone_polygon.map((pt, i) =>
        i === index ? { ...pt, [axis]: clamped } : pt
      ),
    }));
  };

  const polygonPoints = settings.restricted_zone_polygon
    .map((pt) => `${pt.x * 100},${pt.y * 100}`)
    .join(' ');

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · CONFIGURATION"
        title="Detection Rules & System Settings"
        description="Configure Ultralytics YOLO inference weights, ByteTrack thresholds, restricted area polygons, and real-time alert triggers."
        badges={<StatusBadge status="live" label="Live Pipeline Configuration" />}
        actions={
          <>
            <button type="button" onClick={handleReset} className="btn-secondary">
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Defaults
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </>
        }
      />

      {/* Horizontal Settings Tabs */}
      <div className="panel p-2 flex flex-wrap gap-1.5">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
              activeTab === id
                ? 'bg-[#2563EB] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151F30]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: AI Configuration */}
      {activeTab === 'ai' && (
        <div className="panel p-6 space-y-5">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Ultralytics YOLO Model &amp; Inference</h3>
            <p className="text-xs text-[#94A3B8]">Select active YOLO object detection weights and compute backend.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[#94A3B8] mb-1.5">YOLO Weights</label>
              <select
                value={settings.yolo_model}
                onChange={(e) => setSettings({ ...settings, yolo_model: e.target.value })}
                className="input-dark text-xs"
              >
                <option value="yolo11n.pt">yolo11n.pt (Fast Nano)</option>
                <option value="yolo11s.pt">yolo11s.pt (Balanced Small)</option>
                <option value="yolo11m.pt">yolo11m.pt (High Accuracy)</option>
                <option value="yolov8n.pt">yolov8n.pt (YOLOv8 Nano)</option>
              </select>
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1.5">Inference Device</label>
              <select
                value={settings.device}
                onChange={(e) => setSettings({ ...settings, device: e.target.value })}
                className="input-dark text-xs"
              >
                <option value="auto">Auto (CUDA GPU if available)</option>
                <option value="cuda">CUDA GPU</option>
                <option value="cpu">CPU Only</option>
              </select>
            </div>
          </div>
          <div className="panel-secondary p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#94A3B8]">
              Tracked Target Classes: <strong className="text-[#F8FAFC] font-mono">person, car, motorcycle, bus, truck</strong>
            </span>
            <StatusBadge status="idle" label="Gemini Vision Summary: Not Configured" />
          </div>
        </div>
      )}

      {/* TAB 2: Detection Thresholds */}
      {activeTab === 'thresholds' && (
        <div className="panel p-6 space-y-5 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Detection &amp; Temporal Event Thresholds</h3>
            <p className="text-xs text-[#94A3B8]">Fine-tune confidence filtering, IoU suppression, and rule triggers.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <div className="flex justify-between mb-1.5">
                <span className="text-[#94A3B8]">Detection Confidence Threshold</span>
                <span className="font-mono text-[#60A5FA]">
                  {Number(settings.confidence_threshold).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min="0.15"
                max="0.90"
                step="0.05"
                value={settings.confidence_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, confidence_threshold: Number(e.target.value) })
                }
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1.5">
                <span className="text-[#94A3B8]">NMS IoU Threshold</span>
                <span className="font-mono text-[#60A5FA]">{Number(settings.iou_threshold).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.20"
                max="0.80"
                step="0.05"
                value={settings.iou_threshold}
                onChange={(e) => setSettings({ ...settings, iou_threshold: Number(e.target.value) })}
                className="w-full accent-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[#94A3B8] mb-1">Collision Proximity (px)</label>
              <input
                type="number"
                min={20}
                max={400}
                value={settings.collision_proximity_px}
                onChange={(e) =>
                  setSettings({ ...settings, collision_proximity_px: Number(e.target.value) })
                }
                className="input-dark text-xs"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Speed Spike Threshold (px/s)</label>
              <input
                type="number"
                min={10}
                max={500}
                value={settings.speed_spike_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, speed_spike_threshold: Number(e.target.value) })
                }
                className="input-dark text-xs"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Loitering Threshold (sec)</label>
              <input
                type="number"
                min={2}
                max={300}
                value={settings.loitering_threshold_seconds}
                onChange={(e) =>
                  setSettings({ ...settings, loitering_threshold_seconds: Number(e.target.value) })
                }
                className="input-dark text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Camera Processing */}
      {activeTab === 'camera' && (
        <div className="panel p-6 space-y-5 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Stream Frame Processing &amp; Restricted Zone Polygon</h3>
            <p className="text-xs text-[#94A3B8]">Control processing cadence and normalized frame zone vertices (0.0–1.0).</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[#94A3B8] mb-1">Process FPS</label>
              <input
                type="number"
                min={1}
                max={30}
                value={settings.process_fps}
                onChange={(e) => setSettings({ ...settings, process_fps: Number(e.target.value) })}
                className="input-dark text-xs"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1">Incident Cooldown (sec)</label>
              <input
                type="number"
                min={3}
                max={300}
                value={settings.cooldown_seconds}
                onChange={(e) =>
                  setSettings({ ...settings, cooldown_seconds: Number(e.target.value) })
                }
                className="input-dark text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
            <div className="aspect-video bg-[#05080F] border border-[#1E293B] rounded-lg overflow-hidden relative">
              <div className="absolute top-2.5 left-2.5 text-[10px] font-mono text-[#94A3B8]">
                Normalized Zone Preview
              </div>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
                <polygon
                  points={polygonPoints}
                  fill="rgba(37, 99, 235, 0.22)"
                  stroke="#60A5FA"
                  strokeWidth="1.2"
                />
              </svg>
            </div>
            <div className="space-y-2">
              {settings.restricted_zone_polygon.map((pt, idx) => (
                <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                  <span className="font-mono text-[#94A3B8]">Vertex {idx + 1}</span>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pt.x}
                    onChange={(e) => updateVertex(idx, 'x', e.target.value)}
                    className="input-dark text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pt.y}
                    onChange={(e) => updateVertex(idx, 'y', e.target.value)}
                    className="input-dark text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Notification Settings */}
      {activeTab === 'notifications' && (
        <div className="panel p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Real-Time Alert Rules</h3>
              <p className="text-xs text-[#94A3B8]">Toggle automated rule categories pushed over Monitoring WebSocket.</p>
            </div>
            <StatusBadge
              status={wsStatus === 'connected' ? 'connected' : 'disconnected'}
              pulse={wsStatus === 'connected'}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              ['enable_vehicle_collision', 'Possible Vehicle Collision'],
              ['enable_restricted_area', 'Restricted Area Entry'],
              ['enable_unusual_movement', 'Unusual Movement'],
              ['enable_suspicious_activity', 'Suspicious Activity'],
              ['enable_unusual_object_movement', 'Unusual Object Movement'],
            ].map(([key, label]) => (
              <label key={key} className="panel-secondary p-3.5 flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings[key])}
                  onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                />
                <span className="text-[#F8FAFC] font-medium">{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Video Storage */}
      {activeTab === 'storage' && (
        <div className="panel p-6 space-y-4 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Evidence &amp; Video Frame Storage</h3>
            <p className="text-xs text-[#94A3B8]">Status of local SQLite database and incident screenshot evidence vault.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="panel-secondary p-4 space-y-1">
              <div className="text-[#94A3B8]">Incident Evidence Directory</div>
              <div className="font-mono text-[#F8FAFC]">/storage/incidents</div>
              <StatusBadge status="connected" label="Mounted & Active" />
            </div>
            <div className="panel-secondary p-4 space-y-1">
              <div className="text-[#94A3B8]">Pre/Post Event Buffer</div>
              <div className="font-mono text-[#F8FAFC]">3 Before · 3 After Frames</div>
              <span className="text-[11px] text-[#94A3B8]">Managed by backend OpenCV pipeline</span>
            </div>
            <div className="panel-secondary p-4 space-y-1">
              <div className="text-[#94A3B8]">Cloud S3 / Remote Archive</div>
              <div className="font-mono text-[#F8FAFC]">Not Connected</div>
              <StatusBadge status="idle" label="Local Disk Only" />
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: System Preferences */}
      {activeTab === 'preferences' && (
        <div className="panel p-6 space-y-4 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Surveillance System Preferences</h3>
            <p className="text-xs text-[#94A3B8]">Operational theme and persistent backend configuration actions.</p>
          </div>
          <div className="panel-secondary p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-[#F8FAFC]">Enterprise Dark Navy Interface</div>
              <div className="text-[#94A3B8] mt-0.5">
                Standardized high-contrast monitoring UI (#05080F / #101827 / #2563EB).
              </div>
            </div>
            <StatusBadge status="online" label="Active Theme" />
          </div>
        </div>
      )}
    </form>
  );
}
