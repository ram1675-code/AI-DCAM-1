import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  HelpCircle,
  LayoutGrid,
  List,
  X,
  XCircle,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import ConfirmDialog from '../../components/ConfirmDialog';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function PossibleSightingsPage() {
  const { showToast } = useToast();
  const [cases, setCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [sightings, setSightings] = useState([]);
  const [viewMode, setViewMode] = useState('table');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  useEffect(() => {
    traceApi
      .listCases()
      .then((res) => {
        setCases(res.data);
        if (res.data.length > 0) setSelectedCaseId(res.data[0].id);
      })
      .catch(() => setCases([]));
  }, []);

  const loadSightings = useCallback(async () => {
    if (!selectedCaseId) return;
    try {
      const res = await traceApi.listSightings(selectedCaseId);
      setSightings(res.data);
    } catch {
      setSightings([]);
    }
  }, [selectedCaseId]);

  useEffect(() => {
    loadSightings();
  }, [loadSightings]);

  const openInspect = async (matchId) => {
    try {
      const res = await traceApi.getSightingDetail(matchId);
      setSelectedDetail(res.data);
      setReviewNotes(res.data.review_notes || '');
    } catch {
      showToast({ type: 'error', title: 'Error', message: 'Failed to load candidate details.' });
    }
  };

  const handleDecision = async (status) => {
    if (!selectedDetail) return;
    setSaving(true);
    try {
      await traceApi.reviewSighting(selectedDetail.id, {
        verification_status: status,
        review_notes: reviewNotes,
      });
      await loadSightings();
      const refreshed = await traceApi.getSightingDetail(selectedDetail.id);
      setSelectedDetail(refreshed.data);
      showToast({
        type: 'success',
        title: 'Verification Recorded',
        message: `Candidate ${selectedDetail.sighting_id} marked as ${status.replace('_', ' ')}.`,
      });
    } catch {
      showToast({ type: 'error', title: 'Review Failed', message: 'Authorization required.' });
    } finally {
      setSaving(false);
      setConfirmReject(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · HUMAN VERIFICATION"
        title="Possible Sightings & Evidence Verification"
        description="Ranked non-facial candidate matches requiring authorized investigator verification before inclusion in formal reports."
        badges={
          <span className="inline-flex items-center gap-1.5 text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-2.5 py-0.5 rounded-full">
            <AlertTriangle className="w-3 h-3" /> Similarity Is Not Identity Proof
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#151F30] border border-[#1E293B] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1 ${
                  viewMode === 'table' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
                }`}
              >
                <List className="w-3.5 h-3.5" /> Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1 ${
                  viewMode === 'cards' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Cards
              </button>
            </div>

            <select
              value={selectedCaseId}
              onChange={(e) => {
                setSelectedCaseId(e.target.value);
                setSelectedDetail(null);
              }}
              className="input-dark w-auto min-w-[270px] text-xs"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.case_reference} ({c.candidate_count} sightings)
                </option>
              ))}
            </select>
          </div>
        }
      />

      {sightings.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Eye}
            title="No Candidate Sightings in Selected Case"
            description="Run a Visual Search scan or select another investigation case above."
          />
        </div>
      ) : viewMode === 'table' ? (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-shell">
              <thead>
                <tr>
                  <th>Sighting ID</th>
                  <th>Investigation ID</th>
                  <th>Camera ID</th>
                  <th>Location</th>
                  <th>Timestamp</th>
                  <th>Similarity</th>
                  <th>Image Quality</th>
                  <th>Review Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sightings.map((s) => (
                  <tr
                    key={s.id}
                    className={selectedDetail?.id === s.id ? 'bg-[#2563EB]/10' : ''}
                  >
                    <td className="font-mono text-[#60A5FA]">{s.sighting_id}</td>
                    <td className="font-mono text-[#F8FAFC]">{s.investigation_id}</td>
                    <td className="font-mono text-[#F8FAFC]">{s.camera_id}</td>
                    <td className="text-[#94A3B8]">{s.camera_location || '—'}</td>
                    <td className="font-mono text-[#94A3B8]">
                      {new Date(s.sighting_timestamp).toLocaleString()}
                    </td>
                    <td className="font-mono font-semibold text-[#F8FAFC]">
                      {Math.round((s.similarity_score || 0) * 100)}%
                    </td>
                    <td className="text-[#F8FAFC]">{s.image_quality_label}</td>
                    <td>
                      <StatusBadge status={s.verification_status} />
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => openInspect(s.id)}
                        className="btn-primary py-1 px-2.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Evidence
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {sightings.map((s) => (
            <div key={s.id} className="panel overflow-hidden flex flex-col justify-between">
              <div>
                <img
                  src={authMediaUrl(s.screenshot_url)}
                  alt={s.sighting_id}
                  className="w-full h-40 object-cover bg-black border-b border-[#1E293B]"
                />
                <div className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#60A5FA]">{s.sighting_id}</span>
                    <StatusBadge status={s.verification_status} />
                  </div>
                  <div className="text-[#F8FAFC] font-medium">
                    {s.camera_id} · {s.camera_location}
                  </div>
                  <div className="text-[11px] font-mono text-[#94A3B8]">
                    {new Date(s.sighting_timestamp).toLocaleString()}
                  </div>
                  <div className="flex justify-between text-[11px] pt-1 border-t border-[#1E293B]">
                    <span className="text-[#94A3B8]">Similarity: <strong className="text-[#F8FAFC]">{Math.round((s.similarity_score || 0) * 100)}%</strong></span>
                    <span className="text-[#94A3B8]">Quality: {s.image_quality_label}</span>
                  </div>
                </div>
              </div>
              <div className="px-4 py-2.5 border-t border-[#1E293B] bg-[#090E19]/60">
                <button
                  type="button"
                  onClick={() => openInspect(s.id)}
                  className="btn-secondary w-full"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View Evidence &amp; Verify
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Evidence Review Drawer / Modal */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm" onClick={() => setSelectedDetail(null)}>
          <div className="bg-[#101827] border-l border-[#1E293B] w-full max-w-2xl h-full overflow-y-auto p-6 space-y-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#1E293B] pb-4">
              <div>
                <div className="font-mono text-xs text-[#60A5FA]">{selectedDetail.sighting_id}</div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Authorized Human Verification
                </h2>
              </div>
              <button type="button" onClick={() => setSelectedDetail(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                  Reference Photograph
                </div>
                {selectedDetail.reference_image_url ? (
                  <img
                    src={authMediaUrl(selectedDetail.reference_image_url)}
                    alt="Reference"
                    className="w-full h-52 object-contain rounded-lg bg-black border border-[#1E293B]"
                  />
                ) : (
                  <div className="h-52 rounded-lg border border-[#1E293B] bg-[#090E19] flex items-center justify-center text-xs text-[#94A3B8]">
                    Unavailable
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                  Candidate Frame ({selectedDetail.camera_id})
                </div>
                <img
                  src={authMediaUrl(selectedDetail.screenshot_url)}
                  alt="Candidate Sighting"
                  className="w-full h-52 object-contain rounded-lg bg-black border border-[#1E293B]"
                />
              </div>
            </div>

            <div className="panel-secondary p-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#94A3B8]">Similarity Score:</span>{' '}
                <strong className="font-mono text-[#60A5FA]">
                  {Math.round((selectedDetail.similarity_score || 0) * 100)}%
                </strong>
              </div>
              <div>
                <span className="text-[#94A3B8]">Current Status:</span>{' '}
                <StatusBadge status={selectedDetail.verification_status} />
              </div>
              <div className="col-span-2 font-mono text-[11px] text-[#94A3B8]">
                Timestamp: {new Date(selectedDetail.sighting_timestamp).toLocaleString()} · Location: {selectedDetail.camera_location}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block text-[#94A3B8]">Investigator Verification Notes</label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Document objective clothing, timing, or observation notes..."
                className="input-dark text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#1E293B]">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('relevant_evidence')}
                className="btn-success py-2.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Mark Relevant
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('inconclusive')}
                className="btn-secondary py-2.5"
              >
                <HelpCircle className="w-4 h-4 text-purple-400" />
                Mark Inconclusive
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmReject(true)}
                className="btn-danger py-2.5"
              >
                <XCircle className="w-4 h-4" />
                Reject Candidate
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmReject}
        title="Reject Candidate Match"
        description="Confirm rejecting this candidate match? This decision will be written to the immutable case audit log."
        confirmLabel="Reject Candidate"
        loading={saving}
        onConfirm={() => handleDecision('rejected')}
        onCancel={() => setConfirmReject(false)}
      />
    </div>
  );
}
