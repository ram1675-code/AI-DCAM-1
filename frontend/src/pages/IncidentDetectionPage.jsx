import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Camera, Eye, ImageOff, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonCards } from '../components/LoadingSkeleton';
import IncidentDetailModal from '../components/IncidentDetailModal';
import { camerasApi, incidentsApi } from '../services/api';
import { INCIDENT_CATEGORIES, REVIEW_STATUSES, SEVERITY_LEVELS } from '../services/demoData';
import { useAlerts } from '../context/AlertContext';
import { useToast } from '../context/ToastContext';

export default function IncidentDetectionPage() {
  const { liveAlerts } = useAlerts();
  const { showToast } = useToast();
  const [cameras, setCameras] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedSeverity, setSelectedSeverity] = useState('all');
  const [selectedCamera, setSelectedCamera] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeIncident, setActiveIncident] = useState(null);

  const loadCameras = useCallback(async () => {
    try {
      const res = await camerasApi.list();
      setCameras(res.data);
    } catch {
      setCameras([]);
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await incidentsApi.list({
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        severity: selectedSeverity !== 'all' ? selectedSeverity : undefined,
        camera_id: selectedCamera !== 'all' ? selectedCamera : undefined,
        review_status: selectedStatus !== 'all' ? selectedStatus : undefined,
        date_from: selectedDate || undefined,
        date_to: selectedDate || undefined,
      });
      setIncidents(res.data);
    } catch {
      setIncidents([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedSeverity, selectedCamera, selectedStatus, selectedDate]);

  useEffect(() => {
    loadCameras();
  }, [loadCameras]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const combined = useMemo(() => {
    const existingIds = new Set(incidents.map((i) => i.id));
    const liveMatches = liveAlerts.filter((a) => {
      if (existingIds.has(a.id)) return false;
      if (selectedCategory !== 'all' && a.category !== selectedCategory) return false;
      if (selectedSeverity !== 'all' && a.severity !== selectedSeverity) return false;
      if (selectedCamera !== 'all' && a.camera_id !== selectedCamera) return false;
      if (selectedStatus !== 'all' && a.review_status !== selectedStatus) return false;
      if (selectedDate && !(a.timestamp || '').startsWith(selectedDate)) return false;
      return true;
    });
    return [...liveMatches, ...incidents];
  }, [incidents, liveAlerts, selectedCategory, selectedSeverity, selectedCamera, selectedStatus, selectedDate]);

  const handleReviewUpdate = async (id, payload) => {
    await incidentsApi.review(id, payload);
    setActiveIncident(null);
    showToast({ type: 'success', title: 'Classification Updated', message: `Incident ${id} review saved.` });
    await loadIncidents();
  };

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedSeverity('all');
    setSelectedCamera('all');
    setSelectedStatus('all');
    setSelectedDate('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · AUTOMATED DETECTION"
        title="Incident Detection & AI Triage"
        description="Potential security events flagged by YOLO + ByteTrack temporal rules. All detections require human verification."
        badges={
          <StatusBadge status="idle" label="Gemini AI: Not Connected (Rule-Based Summary Active)" />
        }
        actions={
          <button type="button" onClick={loadIncidents} className="btn-secondary">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Detections
          </button>
        }
      />

      {/* Category Pills & Multi-Field Filter Bar */}
      <div className="panel p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              selectedCategory === 'all'
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-[#151F30] text-[#94A3B8] border-[#1E293B] hover:text-[#F8FAFC]'
            }`}
          >
            All Categories
          </button>
          {INCIDENT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#151F30] text-[#94A3B8] border-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-[#1E293B]">
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">Date</label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="input-dark pl-9 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">Camera</label>
            <select
              value={selectedCamera}
              onChange={(e) => setSelectedCamera(e.target.value)}
              className="input-dark text-xs"
            >
              <option value="all">All Cameras</option>
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.id} — {cam.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">Severity Level</label>
            <select
              value={selectedSeverity}
              onChange={(e) => setSelectedSeverity(e.target.value)}
              className="input-dark text-xs"
            >
              <option value="all">All Severities</option>
              {SEVERITY_LEVELS.map((sev) => (
                <option key={sev} value={sev}>
                  {sev === 'Severe' ? 'Major' : sev}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">Review Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="input-dark text-xs"
            >
              <option value="all">All Review Statuses</option>
              {REVIEW_STATUSES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button type="button" onClick={resetFilters} className="btn-secondary w-full">
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonCards count={4} cols="grid-cols-1 md:grid-cols-2" />
      ) : combined.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={ShieldAlert}
            title="No Potential Incidents Matching Filters"
            description="When YOLO + ByteTrack triggers configured event rules on a live camera stream, classification cards and evidence thumbnails appear here automatically."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {combined.map((inc) => (
            <div key={inc.id} className="panel p-5 flex flex-col justify-between gap-4 hover:border-slate-600/80 transition-colors">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={inc.category} label={inc.category_label} />
                    <StatusBadge status={inc.severity} />
                    <StatusBadge status={inc.review_status} />
                  </div>
                  <span className="text-[11px] font-mono text-[#94A3B8]">{inc.id}</span>
                </div>

                <div className="flex flex-col sm:flex-row gap-4">
                  {inc.screenshot_url ? (
                    <img
                      src={inc.screenshot_url}
                      alt={`Evidence for ${inc.id}`}
                      className="w-full sm:w-40 h-28 object-cover rounded-lg border border-[#1E293B] bg-black shrink-0"
                    />
                  ) : (
                    <div className="w-full sm:w-40 h-28 rounded-lg border border-dashed border-[#1E293B] bg-[#090E19] flex flex-col items-center justify-center text-[#94A3B8] text-[10px] gap-1 shrink-0">
                      <ImageOff className="w-4 h-4" />
                      <span>No Thumbnail</span>
                    </div>
                  )}

                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#60A5FA]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Incident Summary (Rule-Based · Gemini Not Configured)</span>
                    </div>
                    <p className="text-xs text-[#F8FAFC] leading-relaxed line-clamp-3">
                      {inc.description}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs panel-secondary p-3">
                  <div>
                    <div className="text-[10px] text-[#94A3B8] flex items-center gap-1">
                      <Camera className="w-3 h-3" /> Camera ID
                    </div>
                    <div className="text-[#F8FAFC] font-mono font-medium mt-0.5">{inc.camera_id}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#94A3B8]">Confidence</div>
                    <div className="text-[#60A5FA] font-mono font-semibold mt-0.5">
                      {typeof inc.confidence === 'number'
                        ? `${Math.round(inc.confidence * 100)}%`
                        : 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#94A3B8]">Timestamp</div>
                    <div className="text-[#F8FAFC] text-[11px] mt-0.5 truncate">
                      {new Date(inc.timestamp).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#1E293B]">
                <span className="text-[11px] text-[#94A3B8] flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {inc.evidence_items?.length || 0} evidence frame(s)
                </span>
                <button
                  type="button"
                  onClick={() => setActiveIncident(inc)}
                  className="btn-primary"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Inspect Evidence &amp; Review
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <IncidentDetailModal
        incident={activeIncident}
        onClose={() => setActiveIncident(null)}
        onUpdateStatus={handleReviewUpdate}
      />
    </div>
  );
}
