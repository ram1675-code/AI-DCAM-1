import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  Camera,
  Edit3,
  Plus,
  Power,
  Radio,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonCards } from '../components/LoadingSkeleton';
import ConfirmDialog from '../components/ConfirmDialog';
import { camerasApi } from '../services/api';
import { useAlerts } from '../context/AlertContext';
import { useToast } from '../context/ToastContext';

const EMPTY_FORM = {
  id: '',
  name: '',
  ip_address: '',
  stream_endpoint: ':81/stream',
  location: '',
  enabled: true,
  fps_target: 10,
  restricted_zone_enabled: true,
};

export default function CameraManagementPage() {
  const { cameraTelemetry } = useAlerts();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [testingId, setTestingId] = useState('');
  const [testResults, setTestResults] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadCameras = useCallback(async () => {
    try {
      const res = await camerasApi.list();
      setCameras(res.data);
    } catch {
      showToast({ type: 'error', title: 'Load Error', message: 'Failed to load camera inventory.' });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadCameras();
    const timer = window.setInterval(loadCameras, 5000);
    return () => window.clearInterval(timer);
  }, [loadCameras]);

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      id: `CAM-${String(cameras.length + 1).padStart(2, '0')}`,
    });
    setModalOpen(true);
  };

  const openEditModal = (cam) => {
    setEditingId(cam.id);
    setForm({
      id: cam.id,
      name: cam.name,
      ip_address: cam.ip_address,
      stream_endpoint: cam.stream_endpoint || ':81/stream',
      location: cam.location || '',
      enabled: Boolean(cam.enabled),
      fps_target: cam.fps_target ?? 10,
      restricted_zone_enabled: Boolean(cam.restricted_zone_enabled),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.id.trim() || !form.name.trim() || !form.ip_address.trim()) {
      showToast({
        type: 'warning',
        title: 'Missing Fields',
        message: 'Camera ID, Camera Name, and IP Address are required.',
      });
      return;
    }

    try {
      if (editingId) {
        await camerasApi.update(editingId, {
          name: form.name,
          ip_address: form.ip_address,
          stream_endpoint: form.stream_endpoint,
          location: form.location,
          enabled: form.enabled,
          fps_target: form.fps_target,
          restricted_zone_enabled: form.restricted_zone_enabled,
        });
        showToast({ type: 'success', title: 'Camera Updated', message: `Saved configuration for ${editingId}.` });
      } else {
        await camerasApi.configure(form);
        showToast({ type: 'success', title: 'Camera Added', message: `Registered ${form.id.toUpperCase()} for auto-monitoring.` });
      }
      setModalOpen(false);
      await loadCameras();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Save Failed',
        message: err.response?.data?.detail || 'Failed to save camera configuration.',
      });
    }
  };

  const handleToggleEnabled = async (cam) => {
    try {
      await camerasApi.update(cam.id, { enabled: !cam.enabled });
      showToast({
        type: 'info',
        title: cam.enabled ? 'Camera Disabled' : 'Camera Enabled',
        message: `${cam.id} automatic worker ${cam.enabled ? 'paused' : 'activated'}.`,
      });
      await loadCameras();
    } catch {
      showToast({ type: 'error', title: 'Update Failed', message: `Could not toggle ${cam.id}.` });
    }
  };

  const handleTestConnection = async (cam) => {
    setTestingId(cam.id);
    try {
      const res = await camerasApi.testConnection(cam.id);
      setTestResults((prev) => ({ ...prev, [cam.id]: res.data }));
      showToast({
        type: res.data.reachable ? 'success' : 'warning',
        title: res.data.reachable ? `${cam.id} Reachable` : `${cam.id} Unreachable`,
        message: res.data.detail,
      });
    } catch {
      showToast({ type: 'error', title: 'Test Failed', message: `Connection probe failed for ${cam.id}.` });
    } finally {
      setTestingId('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await camerasApi.remove(deleteTarget.id);
      showToast({ type: 'success', title: 'Camera Removed', message: `Deleted ${deleteTarget.id}.` });
      setDeleteTarget(null);
      await loadCameras();
    } catch {
      showToast({ type: 'error', title: 'Delete Failed', message: `Could not delete ${deleteTarget.id}.` });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · DEVICE REGISTRY"
        title="ESP32-CAM & Camera Management"
        description="Configure Wi-Fi ESP32-CAM endpoints. Enabled cameras automatically trigger OpenCV capture, YOLO inference, and ByteTrack tracking."
        badges={<StatusBadge status="live" label="Auto-Supervisor Active" pulse />}
        actions={
          <button type="button" onClick={openAddModal} className="btn-primary">
            <Plus className="w-4 h-4" />
            Add Camera
          </button>
        }
      />

      {loading ? (
        <SkeletonCards count={3} cols="grid-cols-1 md:grid-cols-2 xl:grid-cols-3" />
      ) : cameras.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Camera}
            title="No ESP32-CAM Devices Registered"
            description="Register your ESP32-CAM IP address and stream path (default :81/stream). The backend supervisor monitors reachability automatically."
            action={
              <button type="button" onClick={openAddModal} className="btn-primary">
                <Plus className="w-4 h-4" />
                Add Camera
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cameras.map((cam) => {
            const live = cameraTelemetry[cam.id] || {};
            const liveStatus = live.status || cam.status;
            const opencvStatus = live.opencv_status || cam.opencv_status;
            const yoloStatus = live.yolo_status || cam.yolo_status;
            const bytetrackStatus = live.bytetrack_status || cam.bytetrack_status;
            const probe = testResults[cam.id];

            return (
              <div key={cam.id} className="panel p-5 flex flex-col justify-between gap-4 hover:border-slate-600/80 transition-colors">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-[#60A5FA] font-semibold">
                          {cam.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#151F30] border border-[#1E293B] text-[10px] text-[#94A3B8]">
                          ESP32-CAM Wi-Fi
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#F8FAFC] mt-1 truncate">
                        {cam.name}
                      </h3>
                      <p className="text-xs text-[#94A3B8] truncate">
                        {cam.location || 'Location not specified'}
                      </p>
                    </div>
                    <StatusBadge
                      status={cam.enabled ? liveStatus : 'disabled'}
                      pulse={cam.enabled && liveStatus === 'online'}
                    />
                  </div>

                  <div className="panel-secondary p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">IP Address</span>
                      <span className="font-mono text-[#F8FAFC]">{cam.ip_address}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Stream URL</span>
                      <span className="font-mono text-[#94A3B8] truncate">
                        {cam.stream_url_masked}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Last Heartbeat</span>
                      <span className="font-mono text-[#F8FAFC]">
                        {cam.last_seen_at
                          ? new Date(cam.last_seen_at).toLocaleTimeString()
                          : 'Never seen'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#94A3B8]">Stream Status</span>
                      <span className="font-mono text-[11px] text-[#60A5FA]">
                        CV:{opencvStatus} · YOLO:{yoloStatus} · BT:{bytetrackStatus}
                      </span>
                    </div>
                  </div>

                  {probe && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
                        probe.reachable
                          ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                          : 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
                      }`}
                    >
                      <span className="truncate">{probe.detail}</span>
                      <span className="font-mono shrink-0">{probe.latency_ms}ms</span>
                    </div>
                  )}

                  {cam.last_error && liveStatus !== 'online' && (
                    <p className="text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-lg p-2.5">
                      {cam.last_error}
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-3 border-t border-[#1E293B]">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleTestConnection(cam)}
                      disabled={testingId === cam.id}
                      className="btn-secondary"
                    >
                      <Wifi className="w-3.5 h-3.5" />
                      {testingId === cam.id ? 'Testing...' : 'Test Connection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/live?camera=${encodeURIComponent(cam.id)}`)}
                      className="btn-primary"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      View Stream
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(cam)}
                      className="btn-secondary flex-1"
                    >
                      <Power className="w-3.5 h-3.5" />
                      {cam.enabled ? 'Disable Worker' : 'Enable Worker'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(cam)}
                      className="btn-secondary px-2.5"
                      title="Edit Camera"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cam)}
                      className="btn-danger px-2.5"
                      title="Remove Camera"
                      aria-label={`Remove ${cam.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="panel w-full max-w-lg">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  {editingId ? `Edit Camera ${editingId}` : 'Add ESP32-CAM Device'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Camera ID</label>
                  <input
                    type="text"
                    disabled={Boolean(editingId)}
                    value={form.id}
                    onChange={(e) => setForm({ ...form, id: e.target.value })}
                    className="input-dark font-mono text-xs"
                    placeholder="CAM-01"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Camera Name</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="input-dark text-xs"
                    placeholder="North Gate ESP32-CAM"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">IP Address (or Stream Host)</label>
                  <input
                    type="text"
                    value={form.ip_address}
                    onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                    className="input-dark font-mono text-xs"
                    placeholder="192.168.1.120"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Stream Endpoint</label>
                  <input
                    type="text"
                    value={form.stream_endpoint}
                    onChange={(e) => setForm({ ...form, stream_endpoint: e.target.value })}
                    className="input-dark font-mono text-xs"
                    placeholder=":81/stream"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">Location</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="input-dark text-xs"
                    placeholder="Main Entrance / Lobby"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Target FPS</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={form.fps_target}
                    onChange={(e) => setForm({ ...form, fps_target: Number(e.target.value) })}
                    className="input-dark text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="panel-secondary p-3 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  />
                  <span className="text-[#F8FAFC]">Enable Auto-Monitoring</span>
                </label>
                <label className="panel-secondary p-3 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.restricted_zone_enabled}
                    onChange={(e) =>
                      setForm({ ...form, restricted_zone_enabled: e.target.checked })
                    }
                  />
                  <span className="text-[#F8FAFC]">Restricted Zone Rules</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Camera Device"
        description={`Are you sure you want to remove ${deleteTarget?.id} (${deleteTarget?.name})? Active OpenCV/YOLO workers for this stream will stop immediately.`}
        confirmLabel="Remove Camera"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
