import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Info,
  Search,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const EVENT_ICON_MAP = {
  incident: { icon: ShieldAlert, tone: 'text-[#EF4444] bg-[#EF4444]/15 border-[#EF4444]/30', label: 'Original Incident' },
  sighting: { icon: Eye, tone: 'text-[#60A5FA] bg-[#2563EB]/15 border-[#2563EB]/30', label: 'Camera Sighting' },
  upload: { icon: Upload, tone: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30', label: 'Evidence Upload' },
  search: { icon: Search, tone: 'text-[#F59E0B] bg-[#F59E0B]/15 border-[#F59E0B]/30', label: 'Search Event' },
  decision: { icon: CheckCircle2, tone: 'text-[#10B981] bg-[#10B981]/15 border-[#10B981]/30', label: 'Verification Decision' },
  update: { icon: FileText, tone: 'text-[#94A3B8] bg-[#151F30] border-[#1E293B]', label: 'Case Update' },
};

function inferCategory(entry) {
  const title = (entry.title || '').toLowerCase();
  if (entry.event_type === 'incident' || title.includes('incident')) return 'incident';
  if (title.includes('verify') || title.includes('relevant') || title.includes('inconclusive') || title.includes('rejected')) {
    return 'decision';
  }
  if (title.includes('search')) return 'search';
  if (title.includes('upload') || title.includes('reference')) return 'upload';
  if (entry.event_type === 'sighting' || entry.camera_id) return 'sighting';
  return 'update';
}

export default function InvestigationTimelinePage() {
  const { showToast } = useToast();
  const [cases, setCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [timeline, setTimeline] = useState(null);
  const [noteByMatch, setNoteByMatch] = useState({});

  const [dateFilter, setDateFilter] = useState('');
  const [cameraFilter, setCameraFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  useEffect(() => {
    traceApi
      .listCases()
      .then((res) => {
        setCases(res.data);
        if (res.data.length > 0) setSelectedCaseId(res.data[0].id);
      })
      .catch(() => setCases([]));
  }, []);

  const loadTimeline = useCallback(async () => {
    if (!selectedCaseId) return;
    try {
      const res = await traceApi.getTimeline(selectedCaseId);
      setTimeline(res.data);
    } catch {
      setTimeline(null);
    }
  }, [selectedCaseId]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const cameraOptions = useMemo(() => {
    const cams = new Set();
    for (const e of timeline?.entries || []) {
      if (e.camera_id) cams.add(e.camera_id);
    }
    return sortedList(Array.from(cams));
  }, [timeline]);

  const filteredEntries = useMemo(() => {
    return (timeline?.entries || []).filter((entry) => {
      const cat = inferCategory(entry);
      if (typeFilter !== 'all' && cat !== typeFilter) return false;
      if (cameraFilter !== 'all' && entry.camera_id !== cameraFilter) return false;
      if (dateFilter && !(entry.timestamp || '').startsWith(dateFilter)) return false;
      return true;
    });
  }, [timeline, typeFilter, cameraFilter, dateFilter]);

  const handleMarkReviewed = async (matchId) => {
    try {
      await traceApi.reviewSighting(matchId, {
        verification_status: 'reviewed',
        review_notes: noteByMatch[matchId] || 'Reviewed on chronological investigation timeline.',
      });
      showToast({ type: 'success', title: 'Timeline Reviewed', message: 'Verification note saved.' });
      await loadTimeline();
    } catch {
      showToast({ type: 'error', title: 'Update Failed', message: 'Authorization required.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · CHRONOLOGICAL AUDIT"
        title="Chronological Investigation Timeline"
        description={
          timeline?.disclaimer ||
          'Ordered timeline across incident references, sightings, reviews, and decisions. Does not infer continuous travel.'
        }
        badges={timeline?.demo_data ? <StatusBadge status="demo" /> : null}
        actions={
          <select
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="input-dark w-auto min-w-[270px] text-xs"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.case_reference}
              </option>
            ))}
          </select>
        }
      />

      {/* Timeline Filters */}
      <div className="panel p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">Filter by Date</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="input-dark text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">Filter by Camera</label>
          <select
            value={cameraFilter}
            onChange={(e) => setCameraFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Cameras</option>
            {cameraOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[#94A3B8] mb-1">Event Category</label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Event Types</option>
            <option value="incident">Original Incident</option>
            <option value="sighting">Camera Sighting</option>
            <option value="upload">Evidence Upload</option>
            <option value="search">Search Event</option>
            <option value="decision">Verification Decision</option>
            <option value="update">Case Update</option>
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setCameraFilter('all');
              setTypeFilter('all');
            }}
            className="btn-secondary w-full"
          >
            Reset Filters
          </button>
        </div>
      </div>

      <div className="panel p-3.5 flex items-center gap-2.5 text-xs text-[#94A3B8]">
        <Info className="w-4 h-4 text-[#60A5FA] shrink-0" />
        <span>
          Chronological display presents discrete timestamped events only and never implies continuous physical movement between cameras.
        </span>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Clock}
            title="No Timeline Events Matching Filters"
            description="Adjust date/camera/type filters or select an investigation case with recorded activity."
          />
        </div>
      ) : (
        <div className="relative pl-8 ml-3 space-y-5 border-l-2 border-[#1E293B]">
          {filteredEntries.map((entry) => {
            const catKey = inferCategory(entry);
            const meta = EVENT_ICON_MAP[catKey] || EVENT_ICON_MAP.update;
            const Icon = meta.icon;

            return (
              <div key={entry.entry_id} className="panel p-5 relative space-y-3">
                <div
                  className={`w-8 h-8 rounded-full border flex items-center justify-center absolute -left-[49px] top-4 ${meta.tone}`}
                  title={meta.label}
                >
                  <Icon className="w-4 h-4" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#151F30] border border-[#1E293B] text-[10px] uppercase tracking-wider text-[#94A3B8]">
                      {meta.label}
                    </span>
                    {entry.camera_id && (
                      <span className="font-mono text-xs text-[#60A5FA] inline-flex items-center gap-1">
                        <Camera className="w-3 h-3" /> {entry.camera_id}
                      </span>
                    )}
                    <h3 className="text-sm font-semibold text-[#F8FAFC]">{entry.title}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <StatusBadge status={entry.verification_status} />
                    <span className="text-[11px] font-mono text-[#94A3B8]">
                      {new Date(entry.timestamp).toLocaleString()}
                    </span>
                  </div>
                </div>

                {entry.notes && <p className="text-xs text-[#94A3B8] leading-relaxed">{entry.notes}</p>}

                {entry.screenshot_url && (
                  <div className="flex flex-col sm:flex-row gap-4 items-start pt-1">
                    <img
                      src={authMediaUrl(entry.screenshot_url)}
                      alt={entry.title}
                      className="w-44 h-28 object-cover rounded-lg border border-[#1E293B] bg-black shrink-0"
                    />
                    {entry.match_id && (
                      <div className="flex-1 w-full space-y-2">
                        <div className="text-[11px] font-mono text-[#94A3B8]">
                          Similarity: {Math.round((entry.similarity_score || 0) * 100)}% (Lead Only)
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={noteByMatch[entry.match_id] || ''}
                            onChange={(e) =>
                              setNoteByMatch({ ...noteByMatch, [entry.match_id]: e.target.value })
                            }
                            placeholder="Add timeline verification note..."
                            className="input-dark text-xs flex-1 min-w-[200px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleMarkReviewed(entry.match_id)}
                            className="btn-primary"
                          >
                            Mark Reviewed
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function sortedList(arr) {
  return [...arr].sort((a, b) => a.localeCompare(b));
}
