import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Camera,
  Cpu,
  Eye,
  Gauge,
  Hash,
  Radio,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import IncidentDetailModal from '../components/IncidentDetailModal';
import { camerasApi, incidentsApi } from '../services/api';
import { useAlerts } from '../context/AlertContext';
import { useToast } from '../context/ToastContext';

export default function LiveMonitoringPage() {
  const { cameraTelemetry, liveAlerts } = useAlerts();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCamera = searchParams.get('camera') || '';

  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState(requestedCamera);
  const [loading, setLoading] = useState(true);
  const [selectedIncident, setSelectedIncident] = useState(null);

  const loadCameras = useCallback(async () => {
    try {
      const res = await camerasApi.list();
      setCameras(res.data);
      if (res.data.length > 0) {
        setSelectedCameraId((prev) => {
          if (requestedCamera && res.data.some((c) => c.id === requestedCamera)) {
            return requestedCamera;
          }
          if (prev && res.data.some((c) => c.id === prev)) return prev;
          const online = res.data.find((c) => c.status === 'online');
          return (online || res.data[0]).id;
        });
      }
    } catch {
      setCameras([]);
    } finally {
      setLoading(false);
    }
  }, [requestedCamera]);

  useEffect(() => {
    loadCameras();
    const timer = window.setInterval(loadCameras, 5000);
    return () => window.clearInterval(timer);
  }, [loadCameras]);

  const activeCamera = useMemo(
    () => cameras.find((c) => c.id === selectedCameraId) || cameras[0] || null,
    [cameras, selectedCameraId]
  );

  const live = activeCamera ? cameraTelemetry[activeCamera.id] || {} : {};
  const camStatus = live.status || activeCamera?.status || 'offline';
  const opencvStatus = live.opencv_status || activeCamera?.opencv_status || 'idle';
  const yoloStatus = live.yolo_status || activeCamera?.yolo_status || 'idle';
  const bytetrackStatus = live.bytetrack_status || activeCamera?.bytetrack_status || 'idle';
  const detectedCount = live.detected_count ?? 0;
  const trackedCount = live.tracked_count ?? 0;
  const currentFps = live.fps ?? activeCamera?.current_fps ?? 0;
  const currentFrame = live.frame_number ?? activeCamera?.frame_count ?? 0;
  const detections = Array.isArray(live.detections) ? live.detections : [];
  const trackingList = Array.isArray(live.tracking) ? live.tracking : [];
  const objectRows = trackingList.length > 0 ? trackingList : detections;
  const latestIncident = live.latest_incident || liveAlerts[0] || null;
  const frameSrc = live.frame_base64 ? `data:image/jpeg;base64,${live.frame_base64}` : null;

  const handleSelectCamera = (id) => {
    setSelectedCameraId(id);
    setSearchParams(id ? { camera: id } : {}, { replace: true });
  };

  const handleReviewUpdate = async (incidentId, payload) => {
    await incidentsApi.review(incidentId, payload);
    setSelectedIncident(null);
    showToast({ type: 'success', title: 'Incident Reviewed', message: `Saved review status for ${incidentId}.` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · LIVE SURVEILLANCE"
        title="Automated Live CCTV Monitoring"
        description="Automatic ESP32-CAM Wi-Fi stream ingestion processed continuously via OpenCV, Ultralytics YOLO, and ByteTrack."
        badges={
          activeCamera ? (
            <StatusBadge
              status={activeCamera.enabled ? camStatus : 'disabled'}
              pulse={activeCamera.enabled && camStatus === 'online'}
            />
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {cameras.length > 0 && (
              <select
                value={selectedCameraId}
                onChange={(e) => handleSelectCamera(e.target.value)}
                className="input-dark py-1.5 px-3 text-xs w-auto min-w-[230px]"
              >
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.id} — {cam.name} ({cam.ip_address})
                  </option>
                ))}
              </select>
            )}
            <Link to="/cameras" className="btn-secondary">
              <Camera className="w-3.5 h-3.5" />
              Camera Management
            </Link>
          </div>
        }
      />

      {/* Pipeline Status & Live Counters */}
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="panel-secondary px-3 py-1.5 flex items-center gap-2">
            <span className="text-[#94A3B8]">Camera:</span>
            <span className="font-mono text-[#F8FAFC] font-medium">
              {activeCamera ? `${activeCamera.name} (${activeCamera.id})` : 'None'}
            </span>
          </div>
          <div className="panel-secondary px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-[#94A3B8]">OpenCV:</span>
            <StatusBadge status={opencvStatus} />
          </div>
          <div className="panel-secondary px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-[#94A3B8]">YOLO:</span>
            <StatusBadge status={yoloStatus} />
          </div>
          <div className="panel-secondary px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-[#94A3B8]">ByteTrack:</span>
            <StatusBadge status={bytetrackStatus} />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 text-xs w-full sm:w-auto">
          <div className="panel-secondary px-3 py-1.5 text-center">
            <div className="text-[10px] uppercase text-[#94A3B8] flex items-center justify-center gap-1">
              <Gauge className="w-3 h-3 text-[#F59E0B]" /> FPS
            </div>
            <div className="font-mono font-semibold text-[#F8FAFC]">
              {Number(currentFps).toFixed(1)}
            </div>
          </div>
          <div className="panel-secondary px-3 py-1.5 text-center">
            <div className="text-[10px] uppercase text-[#94A3B8] flex items-center justify-center gap-1">
              <Hash className="w-3 h-3 text-[#60A5FA]" /> Frame
            </div>
            <div className="font-mono font-semibold text-[#F8FAFC]">#{currentFrame}</div>
          </div>
          <div className="panel-secondary px-3 py-1.5 text-center">
            <div className="text-[10px] uppercase text-[#94A3B8] flex items-center justify-center gap-1">
              <Cpu className="w-3 h-3 text-[#60A5FA]" /> Detected
            </div>
            <div className="font-mono font-semibold text-[#F8FAFC]">{detectedCount}</div>
          </div>
          <div className="panel-secondary px-3 py-1.5 text-center">
            <div className="text-[10px] uppercase text-[#94A3B8] flex items-center justify-center gap-1">
              <Activity className="w-3 h-3 text-[#10B981]" /> Tracked
            </div>
            <div className="font-mono font-semibold text-[#10B981]">{trackedCount}</div>
          </div>
        </div>
      </div>

      {/* Main Viewport + Object Detection & Alert Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="panel xl:col-span-2 overflow-hidden flex flex-col">
          <div className="panel-header">
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 text-[#60A5FA] shrink-0" />
              <h3 className="text-sm font-semibold text-[#F8FAFC] truncate">
                {activeCamera
                  ? `${activeCamera.name} (${activeCamera.id}) — Live Annotated Stream`
                  : 'Live Surveillance Viewport'}
              </h3>
            </div>
            {activeCamera && (
              <span className="text-xs font-mono text-[#94A3B8] truncate">
                {activeCamera.location || activeCamera.ip_address}
              </span>
            )}
          </div>

          <div className="bg-[#05080F] aspect-video flex items-center justify-center relative border-b border-[#1E293B]">
            {loading ? (
              <div className="text-xs text-[#94A3B8]">Connecting to camera telemetry...</div>
            ) : !activeCamera ? (
              <EmptyState
                icon={Camera}
                title="No ESP32-CAM Registered"
                description="Configure a camera IP under Camera Management. Once connected over Wi-Fi, OpenCV, YOLO, and ByteTrack start automatically."
                action={
                  <Link to="/cameras" className="btn-primary">
                    Configure ESP32-CAM
                  </Link>
                }
              />
            ) : frameSrc && camStatus === 'online' ? (
              <>
                <img
                  src={frameSrc}
                  alt={`Live annotated feed from ${activeCamera.name}`}
                  className="w-full h-full object-contain"
                />
                <div className="absolute top-3 left-3 flex items-center gap-2 px-2.5 py-1 rounded bg-[#05080F]/85 border border-[#1E293B] text-[11px] font-mono text-[#F8FAFC]">
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                  <span>LIVE · {activeCamera.id} · {Number(currentFps).toFixed(1)} FPS</span>
                </div>
              </>
            ) : (
              <EmptyState
                icon={WifiOff}
                title={`Camera ${activeCamera.id} is ${camStatus}`}
                description={
                  activeCamera.last_error ||
                  `Waiting for ESP32-CAM stream at ${activeCamera.stream_url_masked}. Processing begins automatically when reachable.`
                }
              />
            )}
          </div>

          <div className="px-5 py-3 bg-[#090E19]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
            <span>
              Pipeline: OpenCV Frame Capture → Ultralytics YOLO Detection → ByteTrack Object Tracking
            </span>
            <span className="font-mono">
              Stream Endpoint: {activeCamera ? activeCamera.stream_url_masked : '—'}
            </span>
          </div>
        </div>

        {/* Right Rail: Object Detection & Latest Incident Alert */}
        <div className="space-y-6">
          {/* Latest Incident Alert Panel */}
          <div className="panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#EF4444]" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Latest Incident Alert</h3>
              </div>
              <Link to="/history" className="text-xs text-[#60A5FA] hover:underline">
                Incident History
              </Link>
            </div>

            {latestIncident ? (
              <div className="panel-secondary p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={latestIncident.category}
                    label={latestIncident.category_label}
                  />
                  <StatusBadge status={latestIncident.severity} />
                </div>
                <p className="text-xs text-[#F8FAFC] leading-relaxed">
                  {latestIncident.description}
                </p>
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1 border-t border-[#1E293B]">
                  <span className="font-mono">
                    {latestIncident.camera_id} ·{' '}
                    {new Date(latestIncident.timestamp).toLocaleTimeString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIncident(latestIncident)}
                    className="text-[#60A5FA] hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    <Eye className="w-3.5 h-3.5" /> Inspect Report
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel-secondary p-4 text-xs text-[#94A3B8] text-center">
                No incident alerts triggered in this session.
              </div>
            )}

            {liveAlerts.length > 1 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Session Alert Feed ({liveAlerts.length})
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1.5">
                  {liveAlerts.slice(1, 5).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => setSelectedIncident(al)}
                      className="w-full text-left rounded-lg bg-[#05080F] hover:bg-[#151F30] border border-[#1E293B] px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate text-[#F8FAFC] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                        {al.category_label}
                      </span>
                      <StatusBadge status={al.severity} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Object Detection & Bounding Box Panel */}
          <div className="panel flex flex-col">
            <div className="panel-header">
              <div>
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Object Detection Panel</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Class, ByteTrack ID, confidence &amp; bounding box
                </p>
              </div>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#151F30] border border-[#1E293B] text-[#F8FAFC]">
                {objectRows.length}
              </span>
            </div>

            <div className="p-4 max-h-[340px] overflow-y-auto space-y-2">
              {objectRows.length === 0 ? (
                <p className="text-xs text-[#94A3B8] py-8 text-center">
                  {camStatus === 'online'
                    ? 'No target objects currently detected in frame.'
                    : 'Waiting for active ESP32-CAM stream.'}
                </p>
              ) : (
                objectRows.map((obj, idx) => {
                  const bbox = Array.isArray(obj.bbox)
                    ? obj.bbox.map((n) => Math.round(Number(n))).join(', ')
                    : '—';
                  return (
                    <div
                      key={`${obj.track_id ?? idx}-${obj.class_name}`}
                      className="panel-secondary p-3 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold uppercase text-[#F8FAFC]">
                            {obj.class_name}
                          </span>
                          {obj.track_id !== null && obj.track_id !== undefined && (
                            <span className="font-mono px-1.5 py-0.5 rounded bg-[#2563EB]/15 text-[#60A5FA] border border-[#2563EB]/30 text-[10px]">
                              Track #{obj.track_id}
                            </span>
                          )}
                          {obj.in_restricted_zone && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30 text-[10px]">
                              ZONE
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[#94A3B8]">
                          BBox: [{bbox}]
                        </div>
                        {typeof obj.speed_px === 'number' && (
                          <div className="text-[10px] font-mono text-[#94A3B8]">
                            Speed: {obj.speed_px.toFixed(1)} px/s · Dwell: {obj.dwell_seconds ?? 0}s
                          </div>
                        )}
                      </div>
                      <span className="font-mono font-semibold text-[#10B981] shrink-0">
                        {Math.round((obj.confidence ?? 0) * 100)}%
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <IncidentDetailModal
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onUpdateStatus={handleReviewUpdate}
      />
    </div>
  );
}
