import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Download,
  Eye,
  Film,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function VisualSearchPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [cases, setCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState(location.state?.caseId || '');
  const [caseDetail, setCaseDetail] = useState(null);
  const [selectedRefId, setSelectedRefId] = useState('');
  const [recordings, setRecordings] = useState([]);
  const [selectedCameras, setSelectedCameras] = useState([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minSimilarity, setMinSimilarity] = useState(0.58);

  const [searchState, setSearchState] = useState('idle'); // idle | running | paused | complete
  const [progressPct, setProgressPct] = useState(0);
  const [searchResult, setSearchResult] = useState(null);
  const timerRef = useRef(null);

  const [recForm, setRecForm] = useState({
    camera_id: '',
    title: 'Staged Demo Corridor Clip',
    file_path: 'sample_videos/cctv_pedestrians.avi',
    is_staged_demo: true,
  });

  const loadAll = useCallback(async () => {
    try {
      const [cRes, rRes] = await Promise.all([
        traceApi.listCases(),
        traceApi.listRecordings(),
      ]);
      setCases(cRes.data);
      setRecordings(rRes.data);
      if (cRes.data.length > 0) {
        setSelectedCaseId((prev) => prev || cRes.data[0].id);
      }
    } catch {
      setCases([]);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedCaseId) return;
    traceApi
      .getCase(selectedCaseId)
      .then((res) => {
        setCaseDetail(res.data);
        setSelectedCameras(res.data.allowed_cameras || []);
        setSelectedRefId(res.data.reference_evidence?.[0]?.id || '');
        setStartDate((res.data.search_start_date || '').slice(0, 16));
        setEndDate((res.data.search_end_date || '').slice(0, 16));
        setSearchResult(null);
        setSearchState('idle');
        setProgressPct(0);
        if (res.data.allowed_cameras?.[0]) {
          setRecForm((p) => ({ ...p, camera_id: p.camera_id || res.data.allowed_cameras[0] }));
        }
      })
      .catch(() => setCaseDetail(null));
  }, [selectedCaseId]);

  const handleStartSearch = async () => {
    if (!selectedCaseId || !selectedRefId) {
      showToast({
        type: 'warning',
        title: 'Selection Required',
        message: 'Select an authorized investigation and reference image first.',
      });
      return;
    }
    setSearchState('running');
    setProgressPct(25);
    timerRef.current = window.setInterval(() => {
      setProgressPct((p) => (p < 85 ? p + 15 : p));
    }, 220);

    try {
      const res = await traceApi.runSearch(selectedCaseId, {
        reference_evidence_id: selectedRefId,
        camera_ids: selectedCameras,
        start_date: startDate ? new Date(startDate).toISOString() : undefined,
        end_date: endDate ? new Date(endDate).toISOString() : undefined,
        min_similarity: minSimilarity,
      });
      setProgressPct(100);
      setSearchResult(res.data);
      setSearchState('complete');
      showToast({
        type: 'info',
        title: res.data.is_demo_result ? 'Demonstration Search Complete' : 'Visual Search Complete',
        message: `Returned ${res.data.matches_found} ranked appearance candidate(s).`,
      });
    } catch (err) {
      setSearchState('idle');
      showToast({
        type: 'error',
        title: 'Search Blocked / Failed',
        message: err.response?.data?.detail || 'Visual search failed.',
      });
    } finally {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const handlePauseSearch = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setSearchState('paused');
    showToast({ type: 'info', title: 'Search Paused', message: 'Visual scan paused by investigator.' });
  };

  const handleExportResults = () => {
    if (!searchResult?.candidates?.length) {
      showToast({ type: 'warning', title: 'No Results', message: 'Run a search first to export candidates.' });
      return;
    }
    const payload = JSON.stringify(
      {
        investigation_id: searchResult.investigation_id,
        is_demo_result: searchResult.is_demo_result,
        disclaimer: 'Appearance similarity leads only. Never identity proof.',
        exported_at: new Date().toISOString(),
        candidates: searchResult.candidates,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DCAM_TRACE_${searchResult.investigation_id}_search_results.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    showToast({ type: 'success', title: 'Results Exported', message: 'Candidate summary JSON downloaded.' });
  };

  const handleRegisterRecording = async (e) => {
    e.preventDefault();
    if (!recForm.camera_id || !recForm.file_path) return;
    try {
      await traceApi.registerRecording({
        ...recForm,
        recorded_at: new Date().toISOString(),
        duration_seconds: 30,
      });
      const rRes = await traceApi.listRecordings();
      setRecordings(rRes.data);
      showToast({ type: 'success', title: 'Recording Indexed', message: 'Staged clip added for Re-ID scan.' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Index Failed',
        message: err.response?.data?.detail || 'Failed to register recording.',
      });
    }
  };

  const activeRef = useMemo(
    () => caseDetail?.reference_evidence?.find((r) => r.id === selectedRefId) || null,
    [caseDetail, selectedRefId]
  );

  const reviewBreakdown = useMemo(() => {
    const list = searchResult?.candidates || [];
    return {
      relevant: list.filter((c) => c.verification_status === 'relevant_evidence').length,
      pending: list.filter((c) => c.verification_status === 'pending_review').length,
      inconclusive: list.filter((c) => c.verification_status === 'inconclusive').length,
    };
  }, [searchResult]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · APPEARANCE RE-IDENTIFICATION WORKSPACE"
        title="Forensic Visual Search"
        description="Non-facial appearance similarity search across authorized recording scopes. Ranked similarity scores never represent confirmed identity probabilities."
        badges={caseDetail?.demo_data ? <StatusBadge status="demo" label="DEMO DATASET" /> : null}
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

      {/* 3-Panel Forensic Visual Search Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL: Reference Photo, POI Details, Scope */}
        <div className="xl:col-span-3 panel p-5 space-y-5 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Reference &amp; Scope</h3>
            <p className="text-[11px] text-[#94A3B8]">Investigation ID: {selectedCaseId || '—'}</p>
          </div>

          {activeRef ? (
            <div className="panel-secondary p-3 space-y-2">
              <img
                src={authMediaUrl(activeRef.image_url)}
                alt={activeRef.filename}
                className="w-full h-44 object-contain rounded-lg bg-black border border-[#1E293B]"
              />
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-[#60A5FA]">{activeRef.id}</span>
                <span className="text-[#10B981]">{activeRef.quality_label}</span>
              </div>
              {caseDetail?.poi_records?.[0] && (
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  {caseDetail.poi_records[0].description}
                </p>
              )}
            </div>
          ) : (
            <div className="panel-secondary p-4 text-center text-[#94A3B8]">
              No reference image uploaded.{' '}
              <Link to="/trace/pois" className="text-[#60A5FA] underline">
                Upload in POI Records
              </Link>
            </div>
          )}

          {caseDetail?.reference_evidence?.length > 1 && (
            <div className="space-y-1.5">
              <label className="block text-[#94A3B8]">Select Reference Image</label>
              <select
                value={selectedRefId}
                onChange={(e) => setSelectedRefId(e.target.value)}
                className="input-dark text-xs font-mono"
              >
                {caseDetail.reference_evidence.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} ({r.quality_label})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-[#94A3B8]">Search Date Range</label>
            <input
              type="datetime-local"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-dark text-xs"
            />
            <input
              type="datetime-local"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-dark text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#94A3B8]">Authorized Cameras</label>
            <div className="space-y-1.5">
              {(caseDetail?.allowed_cameras || []).map((cid) => (
                <label
                  key={cid}
                  className="panel-secondary px-3 py-2 flex items-center gap-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedCameras.includes(cid)}
                    onChange={() =>
                      setSelectedCameras((prev) =>
                        prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
                      )
                    }
                  />
                  <span className="font-mono text-[#F8FAFC]">{cid}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span className="text-[#94A3B8]">Similarity Cutoff</span>
              <span className="font-mono text-[#60A5FA]">{Math.round(minSimilarity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.40"
              max="0.90"
              step="0.02"
              value={minSimilarity}
              onChange={(e) => setMinSimilarity(Number(e.target.value))}
              className="w-full accent-[#2563EB]"
            />
          </div>
        </div>

        {/* CENTER PANEL: Search Progress, Telemetry, Candidate Gallery */}
        <div className="xl:col-span-6 space-y-6">
          <div className="panel p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#60A5FA]" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Search Pipeline Status</h3>
              </div>
              <StatusBadge
                status={
                  searchState === 'running'
                    ? 'running'
                    : searchState === 'complete'
                    ? 'online'
                    : searchState === 'paused'
                    ? 'reconnecting'
                    : 'idle'
                }
                label={
                  searchState === 'running'
                    ? 'Scanning Authorized Footage'
                    : searchState === 'complete'
                    ? 'Scan Complete'
                    : searchState === 'paused'
                    ? 'Search Paused'
                    : 'Ready to Scan'
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono text-[#94A3B8]">
                <span>Processing: Appearance Embedding Comparison</span>
                <span>{progressPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#05080F] border border-[#1E293B] overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {searchResult && (
              <div
                className={`rounded-lg border p-3 text-xs flex items-start gap-2.5 ${
                  searchResult.is_demo_result
                    ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200'
                    : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    {searchResult.is_demo_result
                      ? 'DEMONSTRATION RESULT - NOT REAL AI DETECTION'
                      : 'LIVE RE-ID RECORDING SCAN COMPLETE'}
                  </div>
                  <p className="text-[11px] opacity-90">{searchResult.notice}</p>
                </div>
              </div>
            )}
          </div>

          <div className="panel p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E293B] pb-3">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Candidate Result Gallery ({searchResult?.candidates?.length || 0})
              </h3>
              <span className="text-[11px] text-[#94A3B8]">Ranked by appearance similarity</span>
            </div>

            {!searchResult ? (
              <EmptyState
                icon={Search}
                title="No Search Executed Yet"
                description="Verify the reference image and authorized camera scope, then click Start Search."
              />
            ) : !searchResult.candidates?.length ? (
              <EmptyState
                icon={Search}
                title="No Candidates Above Threshold"
                description={searchResult.notice}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {searchResult.candidates.map((cand) => (
                  <div key={cand.id} className="panel-secondary overflow-hidden flex flex-col">
                    <div className="relative">
                      <img
                        src={authMediaUrl(cand.screenshot_url)}
                        alt={cand.sighting_id}
                        className="w-full h-40 object-cover bg-black"
                      />
                      {cand.demo_data && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-indigo-950/90 border border-indigo-500/40 text-[10px] font-semibold text-indigo-200">
                          DEMO RESULT
                        </span>
                      )}
                    </div>
                    <div className="p-3.5 space-y-2 text-xs flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#60A5FA]">
                            {cand.camera_id}
                          </span>
                          <StatusBadge status={cand.verification_status} />
                        </div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {new Date(cand.sighting_timestamp).toLocaleString()}
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-[#1E293B]">
                          <span className="text-[#94A3B8]">Appearance Similarity</span>
                          <span className="font-mono font-semibold text-[#F8FAFC]">
                            {Math.round(cand.similarity_score * 100)}% (Lead Only)
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#94A3B8]">Image Quality</span>
                          <span className="text-[#F8FAFC]">{cand.image_quality_label}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/trace/sightings')}
                        className="btn-secondary w-full mt-2"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review Result
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Summary, Coverage, Controls */}
        <div className="xl:col-span-3 panel p-5 space-y-5 text-xs">
          <div className="border-b border-[#1E293B] pb-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Search Summary &amp; Controls</h3>
            <p className="text-[11px] text-[#94A3B8]">Execution &amp; verification breakdown</p>
          </div>

          <div className="space-y-2.5">
            {searchState === 'running' ? (
              <button type="button" onClick={handlePauseSearch} className="w-full btn-danger-solid py-2.5">
                <Pause className="w-4 h-4" />
                Pause Search
              </button>
            ) : (
              <button type="button" onClick={handleStartSearch} className="w-full btn-primary py-2.5">
                <Play className="w-4 h-4" />
                Start Search
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/trace/sightings')}
              className="w-full btn-secondary"
            >
              <Eye className="w-3.5 h-3.5" />
              Review Result Queue
            </button>

            <button
              type="button"
              onClick={handleExportResults}
              className="w-full btn-secondary"
            >
              <Download className="w-3.5 h-3.5" />
              Export Results (JSON)
            </button>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#1E293B]">
            <div className="panel-secondary p-3 flex justify-between">
              <span className="text-[#94A3B8]">Candidate Count</span>
              <span className="font-mono font-semibold text-[#F8FAFC]">
                {searchResult?.matches_found ?? 0}
              </span>
            </div>
            <div className="panel-secondary p-3 flex justify-between">
              <span className="text-[#94A3B8]">Camera Coverage</span>
              <span className="font-mono font-semibold text-[#60A5FA]">
                {selectedCameras.length} zone(s)
              </span>
            </div>
            <div className="panel-secondary p-3 space-y-1.5">
              <div className="text-[#94A3B8]">Review Status Summary</div>
              <div className="flex justify-between font-mono text-[11px]">
                <span className="text-[#10B981]">Relevant: {reviewBreakdown.relevant}</span>
                <span className="text-[#F59E0B]">Pending: {reviewBreakdown.pending}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#1E293B] space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#94A3B8]">
              <Camera className="w-3.5 h-3.5 text-[#60A5FA]" />
              Indexed Staged Clips ({recordings.length})
            </div>
            <form onSubmit={handleRegisterRecording} className="space-y-2">
              <input
                type="text"
                value={recForm.camera_id}
                onChange={(e) => setRecForm({ ...recForm, camera_id: e.target.value })}
                placeholder="Camera ID"
                className="input-dark text-xs font-mono"
              />
              <input
                type="text"
                value={recForm.file_path}
                onChange={(e) => setRecForm({ ...recForm, file_path: e.target.value })}
                placeholder="sample_videos/cctv_pedestrians.avi"
                className="input-dark text-xs font-mono"
              />
              <button type="submit" className="btn-secondary w-full">
                <Film className="w-3.5 h-3.5" /> Index Staged Clip
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
