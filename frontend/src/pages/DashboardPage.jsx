import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  Cpu,
  Radio,
  RefreshCw,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonCards, SkeletonTable } from '../components/LoadingSkeleton';
import IncidentDetailModal from '../components/IncidentDetailModal';
import { analyticsApi, incidentsApi } from '../services/api';
import { useAlerts } from '../context/AlertContext';
import { useToast } from '../context/ToastContext';

const SEVERITY_COLORS = {
  Minor: '#60A5FA',
  Moderate: '#F59E0B',
  Major: '#EF4444',
  Uncertain: '#64748B',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#090E19',
  borderColor: '#1E293B',
  borderRadius: '0.5rem',
  fontSize: '12px',
  color: '#F8FAFC',
};

export default function DashboardPage() {
  const { wsStatus, liveAlerts, cameraTelemetry } = useAlerts();
  const { showToast } = useToast();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedIncident, setSelectedIncident] = useState(null);

  const loadAnalytics = useCallback(async (manual = false) => {
    try {
      const res = await analyticsApi.getAnalytics();
      setAnalytics(res.data);
      setError('');
      if (manual) {
        showToast({ type: 'info', title: 'Analytics Refreshed', message: 'Live SQLite metrics updated.' });
      }
    } catch {
      setError('Unable to load live analytics from FastAPI backend.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAnalytics(false);
    const timer = window.setInterval(() => loadAnalytics(false), 8000);
    return () => window.clearInterval(timer);
  }, [loadAnalytics]);

  const handleReviewUpdate = async (incidentId, payload) => {
    await incidentsApi.review(incidentId, payload);
    setSelectedIncident(null);
    showToast({ type: 'success', title: 'Incident Updated', message: `Review status saved for ${incidentId}.` });
    await loadAnalytics(false);
  };

  const severityChartData = useMemo(() => {
    if (!analytics?.severity_distribution) return [];
    return analytics.severity_distribution.map((item) => ({
      name: item.name === 'Severe' ? 'Major' : item.name,
      count: item.count,
    }));
  }, [analytics]);

  const cameraActivityData = useMemo(() => {
    if (!analytics?.cameras) return [];
    return analytics.cameras.map((cam) => {
      const live = cameraTelemetry[cam.id] || {};
      return {
        name: cam.id,
        frames: live.frame_number ?? cam.frame_count ?? 0,
        fps: Number(live.fps ?? cam.current_fps ?? 0),
        tracked: live.tracked_count ?? 0,
      };
    });
  }, [analytics, cameraTelemetry]);

  const activeWorkers = useMemo(() => {
    if (!analytics?.cameras) return 0;
    return analytics.cameras.filter((c) => {
      const st = cameraTelemetry[c.id]?.status || c.status;
      return c.enabled && st === 'online';
    }).length;
  }, [analytics, cameraTelemetry]);

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <SkeletonCards count={6} cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" />
        <SkeletonTable rows={5} />
      </div>
    );
  }

  if (error && !analytics) {
    return (
      <div className="panel p-6 text-xs text-red-300 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button type="button" onClick={() => loadAnalytics(true)} className="btn-secondary">
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · SECURITY MONITORING"
        title="Surveillance Overview & Analytics"
        description="Real-time ESP32-CAM health, OpenCV + Ultralytics YOLO + ByteTrack telemetry, and database-backed incident classification."
        badges={<StatusBadge status="live" label="SQLite + ByteTrack Live" pulse={wsStatus === 'connected'} />}
        actions={
          <>
            <button type="button" onClick={() => loadAnalytics(true)} className="btn-secondary">
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <Link to="/live" className="btn-primary">
              <Radio className="w-3.5 h-3.5" />
              Open Live Monitoring
            </Link>
          </>
        }
      />

      {error && (
        <div className="rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-4 py-2.5 text-xs text-amber-200">
          {error}
        </div>
      )}

      {/* 6 Required Statistic Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Cameras"
          value={analytics.total_cameras}
          subtitle={`${analytics.offline_cameras} offline`}
          icon={Camera}
          accent="blue"
        />
        <StatCard
          title="Cameras Online"
          value={analytics.online_cameras}
          subtitle="Active stream workers"
          icon={Wifi}
          accent="emerald"
        />
        <StatCard
          title="Total Incidents"
          value={analytics.total_incidents}
          subtitle={`${analytics.incidents_today} today · ${analytics.pending_reviews} pending`}
          icon={ShieldAlert}
          accent="red"
        />
        <StatCard
          title="Minor Incidents"
          value={analytics.minor_incidents}
          subtitle="Low-risk alerts"
          icon={CheckCircle2}
          accent="blue"
        />
        <StatCard
          title="Moderate Incidents"
          value={analytics.moderate_incidents}
          subtitle="Review recommended"
          icon={AlertTriangle}
          accent="amber"
        />
        <StatCard
          title="Major Incidents"
          value={analytics.severe_incidents}
          subtitle={`${analytics.uncertain_incidents} uncertain`}
          icon={AlertOctagon}
          accent="red"
        />
      </div>

      {/* 4 Required Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Incident Trends (7 Days)</h3>
              <p className="text-xs text-[#94A3B8]">Detected incidents vs operator-confirmed incidents</p>
            </div>
            <Activity className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div className="p-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.trend_series}>
                <defs>
                  <linearGradient id="incAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="incidents"
                  name="Detected"
                  stroke="#60A5FA"
                  fill="url(#incAreaGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="confirmed"
                  name="Confirmed"
                  stroke="#EF4444"
                  fill="transparent"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Incident Categories</h3>
              <p className="text-xs text-[#94A3B8]">Temporal rule-based classification counts</p>
            </div>
          </div>
          <div className="p-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.category_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Incidents" fill="#2563EB" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Camera Activity</h3>
              <p className="text-xs text-[#94A3B8]">Processed frame count per registered camera</p>
            </div>
            <Camera className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div className="p-5 h-64">
            {cameraActivityData.length === 0 ? (
              <EmptyState
                icon={Camera}
                title="No Cameras Registered"
                description="Add an ESP32-CAM under Camera Management to monitor live frame activity."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cameraActivityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="frames" name="Frames Processed" fill="#10B981" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Incident Severity Distribution</h3>
              <p className="text-xs text-[#94A3B8]">Minor, Moderate, Major, and Uncertain breakdown</p>
            </div>
          </div>
          <div className="p-5 h-64 flex flex-col sm:flex-row items-center gap-4">
            <div className="flex-1 w-full h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityChartData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {severityChartData.map((entry) => (
                      <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] || '#64748B'} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full sm:w-44 space-y-2 text-xs">
              {severityChartData.map((item) => (
                <div key={item.name} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#151F30] border border-[#1E293B]">
                  <span className="flex items-center gap-2 text-[#F8FAFC]">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: SEVERITY_COLORS[item.name] || '#64748B' }}
                    />
                    {item.name}
                  </span>
                  <span className="font-mono font-semibold text-[#F8FAFC]">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Lower Panels: Recent Incidents, Recent Alerts, Camera Connectivity, System Health */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Recent Incidents */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Recent Incidents</h3>
              <p className="text-xs text-[#94A3B8]">Database-logged events awaiting operator review</p>
            </div>
            <Link to="/history" className="text-xs text-[#60A5FA] hover:underline font-medium">
              View All
            </Link>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {analytics.recent_incidents.length === 0 ? (
              <EmptyState
                icon={ShieldAlert}
                title="No Incidents Recorded"
                description="Events triggered by connected cameras will appear here automatically."
              />
            ) : (
              analytics.recent_incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#151F30]/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={inc.category} label={inc.category_label} />
                      <StatusBadge status={inc.severity} />
                      <StatusBadge status={inc.review_status} />
                    </div>
                    <p className="text-xs text-[#F8FAFC] line-clamp-1">{inc.description}</p>
                    <p className="text-[11px] font-mono text-[#94A3B8]">
                      {inc.id} · {inc.camera_id} · {new Date(inc.timestamp).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIncident(inc)}
                    className="btn-secondary shrink-0"
                  >
                    Review
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Alerts */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Recent Alerts</h3>
              <p className="text-xs text-[#94A3B8]">Real-time WebSocket stream alerts in current session</p>
            </div>
            <Bell className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="divide-y divide-[#1E293B]">
            {liveAlerts.length === 0 ? (
              <EmptyState
                icon={Bell}
                title="No Live Session Alerts"
                description="Real-time alerts streamed over /ws/monitoring during live inference appear here."
              />
            ) : (
              liveAlerts.slice(0, 5).map((al) => (
                <div key={al.id} className="p-4 flex items-center justify-between gap-3 hover:bg-[#151F30]/60">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                        {al.category_label}
                      </span>
                      <StatusBadge status={al.severity} />
                    </div>
                    <p className="text-[11px] font-mono text-[#94A3B8]">
                      {al.camera_id} · {new Date(al.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIncident(al)}
                    className="btn-secondary shrink-0"
                  >
                    Inspect
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Camera Connectivity */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Camera Connectivity</h3>
              <p className="text-xs text-[#94A3B8]">Automatic ESP32-CAM reachability and pipeline state</p>
            </div>
            <Link to="/cameras" className="text-xs text-[#60A5FA] hover:underline font-medium">
              Configure
            </Link>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {analytics.cameras.length === 0 ? (
              <EmptyState
                icon={Camera}
                title="No Cameras Configured"
                description="Configure an ESP32-CAM under Camera Management to begin automatic monitoring."
              />
            ) : (
              analytics.cameras.map((cam) => {
                const live = cameraTelemetry[cam.id] || {};
                const st = live.status || cam.status;
                return (
                  <div key={cam.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F8FAFC] truncate">{cam.name}</div>
                      <div className="text-[11px] font-mono text-[#94A3B8] truncate">
                        {cam.id} · {cam.ip_address} · {cam.location || 'No location'}
                      </div>
                    </div>
                    <StatusBadge
                      status={cam.enabled ? st : 'disabled'}
                      pulse={cam.enabled && st === 'online'}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* System Health */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">System Health</h3>
              <p className="text-xs text-[#94A3B8]">AI engine telemetry, tracking totals &amp; transport status</p>
            </div>
            <Cpu className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="panel-secondary p-3.5 flex items-center justify-between">
              <span className="text-[#94A3B8]">Monitoring WebSocket</span>
              <StatusBadge
                status={wsStatus === 'connected' ? 'connected' : 'disconnected'}
                pulse={wsStatus === 'connected'}
              />
            </div>
            <div className="panel-secondary p-3.5 flex items-center justify-between">
              <span className="text-[#94A3B8]">Active AI Workers</span>
              <span className="font-mono font-semibold text-[#F8FAFC]">{activeWorkers}</span>
            </div>
            <div className="panel-secondary p-3.5 flex items-center justify-between">
              <span className="text-[#94A3B8]">Tracked People (ByteTrack)</span>
              <span className="font-mono font-semibold text-[#10B981]">
                {analytics.total_tracked_people}
              </span>
            </div>
            <div className="panel-secondary p-3.5 flex items-center justify-between">
              <span className="text-[#94A3B8]">Tracked Vehicles (ByteTrack)</span>
              <span className="font-mono font-semibold text-[#60A5FA]">
                {analytics.total_tracked_vehicles}
              </span>
            </div>
            <div className="panel-secondary p-3.5 flex items-center justify-between sm:col-span-2">
              <span className="text-[#94A3B8]">Gemini AI Analysis</span>
              <StatusBadge status="idle" label="Not Configured (Rule-Based Active)" />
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
