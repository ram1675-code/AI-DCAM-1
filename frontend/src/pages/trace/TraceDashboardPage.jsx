import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Archive,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FolderOpen,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import { SkeletonCards, SkeletonTable } from '../../components/LoadingSkeleton';
import { authMediaUrl, traceApi } from '../../services/api';

const TOOLTIP_STYLE = {
  backgroundColor: '#090E19',
  borderColor: '#1E293B',
  borderRadius: '0.5rem',
  fontSize: '12px',
  color: '#F8FAFC',
};

export default function TraceDashboardPage() {
  const [data, setData] = useState(null);
  const [cases, setCases] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [recentSightings, setRecentSightings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [dashRes, casesRes, camsRes] = await Promise.all([
        traceApi.getDashboard(),
        traceApi.listCases(),
        traceApi.listCameras(),
      ]);
      setData(dashRes.data);
      setCases(casesRes.data);
      setCameras(camsRes.data);
      setError('');

      const primaryCase = casesRes.data.find((c) => c.candidate_count > 0) || casesRes.data[0];
      if (primaryCase) {
        const sRes = await traceApi.listSightings(primaryCase.id);
        setRecentSightings(sRes.data.slice(0, 5));
      } else {
        setRecentSightings([]);
      }
    } catch {
      setError('Failed to load DCAM TRACE investigation dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const statusBreakdown = useMemo(() => {
    const counts = { Active: 0, 'Under Review': 0, Closed: 0 };
    for (const c of cases) {
      if (c.status === 'active') counts.Active += 1;
      else if (c.status === 'awaiting_review') counts['Under Review'] += 1;
      else if (c.status === 'closed' || c.status === 'archived') counts.Closed += 1;
    }
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [cases]);

  const cameraOverviewData = useMemo(() => {
    const byCam = {};
    for (const c of cameras) {
      byCam[c.id] = { camera: c.id, cases: 0 };
    }
    for (const inv of cases) {
      for (const cid of inv.allowed_cameras || []) {
        if (!byCam[cid]) byCam[cid] = { camera: cid, cases: 0 };
        byCam[cid].cases += 1;
      }
    }
    return Object.values(byCam);
  }, [cameras, cases]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <SkeletonCards count={6} cols="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" />
        <SkeletonTable rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · DCAM TRACE / DIGITAL INVESTIGATION"
        title="DCAM TRACE - Investigation Overview"
        description="Forensic appearance retrieval workspace scoped to authorized investigations. Similarity scores are leads requiring human verification and never confirm identity."
        badges={
          <>
            <StatusBadge status="demo" label="DEMO DATA POPULATED" />
            <StatusBadge status="live" label="SQLite + Encrypted Vault" />
          </>
        }
        actions={
          <>
            <button type="button" onClick={load} className="btn-secondary">
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <Link to="/trace/search" className="btn-secondary">
              <Search className="w-3.5 h-3.5" />
              Visual Search
            </Link>
            <Link to="/trace/new" className="btn-primary">
              <FilePlus2 className="w-3.5 h-3.5" />
              New Investigation
            </Link>
          </>
        }
      />

      {error && (
        <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* 6 DB-Calculated KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Investigations"
          value={data?.total_cases ?? 0}
          subtitle="Authorized cases in DB"
          icon={FolderOpen}
          accent="blue"
          badge={<StatusBadge status="demo" />}
        />
        <StatCard
          title="Active Investigations"
          value={data?.active_cases ?? 0}
          subtitle="Open investigative scope"
          icon={Activity}
          accent="emerald"
        />
        <StatCard
          title="Under Review"
          value={data?.cases_awaiting_review ?? 0}
          subtitle="Pending investigator review"
          icon={Clock}
          accent="amber"
        />
        <StatCard
          title="Closed Investigations"
          value={data?.closed_cases ?? 0}
          subtitle="Completed case files"
          icon={Archive}
          accent="blue"
        />
        <StatCard
          title="Candidate Sightings"
          value={data?.candidate_sightings ?? 0}
          subtitle={`${data?.pending_candidate_sightings ?? 0} awaiting review`}
          icon={Eye}
          accent="amber"
        />
        <StatCard
          title="Verified Evidence"
          value={data?.verified_evidence_records ?? 0}
          subtitle="Confirmed relevant items"
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      {/* Investigation Trends & Camera Activity Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Investigation Trends</h3>
              <p className="text-xs text-[#94A3B8]">Case status breakdown across authorized investigations</p>
            </div>
            <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div className="p-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Cases" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Camera Activity Overview</h3>
              <p className="text-xs text-[#94A3B8]">Authorized investigation scope across camera zones</p>
            </div>
            <Camera className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="p-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cameraOverviewData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="camera" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="cases" name="Authorized Cases" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Investigations, Recent Sightings, Investigation Activity Timeline */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Recent Investigations</h3>
              <p className="text-xs text-[#94A3B8]">Latest case files &amp; categories</p>
            </div>
            <Link to="/trace/new" className="text-xs text-[#60A5FA] hover:underline">
              All Cases
            </Link>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {cases.slice(0, 5).map((inv) => (
              <div key={inv.id} className="p-4 flex items-center justify-between gap-3 hover:bg-[#151F30]/60">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#60A5FA]">{inv.id}</span>
                    {inv.demo_data && <StatusBadge status="demo" />}
                  </div>
                  <div className="text-xs text-[#F8FAFC] truncate">
                    {inv.category} · {inv.location || inv.reference_camera || 'Demo Zone'}
                  </div>
                </div>
                <StatusBadge status={inv.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Recent Sightings</h3>
              <p className="text-xs text-[#94A3B8]">Unconfirmed leads requiring human verification</p>
            </div>
            <Link to="/trace/sightings" className="text-xs text-[#60A5FA] hover:underline">
              Review Queue
            </Link>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {recentSightings.length === 0 ? (
              <EmptyState icon={Eye} title="No Sightings" description="Run visual search to generate leads." />
            ) : (
              recentSightings.map((s) => (
                <div key={s.id} className="p-3.5 flex items-center gap-3 hover:bg-[#151F30]/60">
                  <img
                    src={authMediaUrl(s.screenshot_url)}
                    alt={s.sighting_id}
                    className="w-14 h-12 rounded-lg object-cover bg-black border border-[#1E293B] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[#F8FAFC] font-medium truncate">
                        {s.camera_id}
                      </span>
                      <span className="font-mono text-[#60A5FA]">
                        {Math.round((s.similarity_score || 0) * 100)}% match
                      </span>
                    </div>
                    <div className="text-[11px] text-[#94A3B8] truncate">
                      {new Date(s.sighting_timestamp).toLocaleString()}
                    </div>
                    <StatusBadge status={s.verification_status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Investigation Activity Timeline</h3>
              <p className="text-xs text-[#94A3B8]">Immutable investigation audit feed</p>
            </div>
            <Link to="/trace/timeline" className="text-xs text-[#60A5FA] hover:underline">
              Timeline
            </Link>
          </div>
          <div className="p-4 max-h-[360px] overflow-y-auto space-y-3">
            {!data?.recent_activity?.length ? (
              <p className="text-xs text-[#94A3B8] text-center py-6">No recent activity logged.</p>
            ) : (
              data.recent_activity.map((ev) => (
                <div
                  key={ev.id}
                  className="panel-secondary p-3 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono text-[#60A5FA] truncate">{ev.action}</div>
                    <div className="text-[11px] text-[#94A3B8] truncate">
                      {ev.actor_username} · {ev.investigation_id || ev.resource_id}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#94A3B8] shrink-0">
                    {new Date(ev.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
