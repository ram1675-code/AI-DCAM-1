import { useEffect, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  Eye,
  LayoutGrid,
  List,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function EvidenceRepositoryPage() {
  const { showToast } = useToast();
  const [cases, setCases] = useState([]);
  const [caseFilter, setCaseFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [records, setRecords] = useState([]);
  const [viewMode, setViewMode] = useState('cards');

  const [previewRecord, setPreviewRecord] = useState(null);
  const [auditTrail, setAuditTrail] = useState([]);

  useEffect(() => {
    traceApi
      .listCases()
      .then((res) => setCases(res.data))
      .catch(() => setCases([]));
  }, []);

  useEffect(() => {
    traceApi
      .listAllEvidence({
        investigation_id: caseFilter !== 'all' ? caseFilter : undefined,
        record_type: typeFilter !== 'all' ? typeFilter : undefined,
        verification_status: statusFilter !== 'all' ? statusFilter : undefined,
        search: searchQuery.trim() || undefined,
      })
      .then((res) => setRecords(res.data))
      .catch(() => setRecords([]));
  }, [caseFilter, typeFilter, statusFilter, searchQuery]);

  const openDetails = async (rec) => {
    setPreviewRecord(rec);
    try {
      const res = await traceApi.getAudit(rec.investigation_id);
      setAuditTrail(res.data);
    } catch {
      setAuditTrail([]);
    }
  };

  const handleCopyHash = async (hash) => {
    try {
      await navigator.clipboard.writeText(hash);
      showToast({ type: 'info', title: 'SHA-256 Copied', message: `${hash.slice(0, 16)}... copied.` });
    } catch {
      showToast({ type: 'warning', title: 'Clipboard Blocked', message: hash });
    }
  };

  const handleDownloadEvidence = (rec) => {
    if (!rec.image_url) return;
    const a = document.createElement('a');
    a.href = authMediaUrl(rec.image_url);
    a.download = `${rec.id}_${rec.camera_id || 'evidence'}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast({ type: 'success', title: 'Evidence Downloaded', message: `Exported ${rec.id}.` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · DIGITAL FORENSICS VAULT"
        title="Encrypted Evidence Repository"
        description="Immutable AES-256-CTR encrypted evidence frames and reference exhibits with SHA-256 integrity verification and access audit trails."
        badges={
          <>
            <StatusBadge status="demo" />
            <span className="inline-flex items-center gap-1.5 text-xs text-[#10B981]">
              <Lock className="w-3.5 h-3.5" /> Original Recordings Preserved
            </span>
          </>
        }
        actions={
          <div className="inline-flex rounded-lg bg-[#151F30] border border-[#1E293B] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1 ${
                viewMode === 'cards' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1 ${
                viewMode === 'table' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>
        }
      />

      {/* Search & Filters */}
      <div className="panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, camera, hash, notes..."
            className="input-dark pl-9 text-xs"
          />
        </div>

        <select value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)} className="input-dark text-xs">
          <option value="all">All Investigations</option>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} — {c.case_reference}
            </option>
          ))}
        </select>

        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="input-dark text-xs">
          <option value="all">All Evidence Types</option>
          <option value="reference">Reference Image</option>
          <option value="sighting">Candidate Sighting</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-dark text-xs"
        >
          <option value="all">All Verification Statuses</option>
          <option value="relevant_evidence">Relevant Evidence</option>
          <option value="pending_review">Pending Review</option>
          <option value="inconclusive">Inconclusive</option>
          <option value="rejected">Rejected</option>
          <option value="reviewed">Reviewed</option>
        </select>
      </div>

      {records.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Archive}
            title="No Evidence Records Found"
            description="No encrypted evidence records match the current filters."
          />
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {records.map((rec) => (
            <div key={rec.id} className="panel overflow-hidden flex flex-col justify-between">
              <div>
                <div className="relative">
                  <img
                    src={authMediaUrl(rec.image_url)}
                    alt={rec.id}
                    className="w-full h-44 object-cover bg-black border-b border-[#1E293B]"
                  />
                  {rec.demo_data && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-indigo-950/90 border border-indigo-500/40 text-[10px] font-semibold text-indigo-200">
                      DEMO EVIDENCE
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#60A5FA]">{rec.id}</span>
                    <StatusBadge status={rec.verification_status || rec.record_type} />
                  </div>
                  <div className="flex justify-between text-[11px] text-[#94A3B8]">
                    <span className="font-mono text-[#F8FAFC]">{rec.investigation_id}</span>
                    <span>{rec.camera_id || 'Reference'}</span>
                  </div>
                  <p className="text-[#94A3B8] line-clamp-2">{rec.investigator_notes}</p>
                  <div className="panel-secondary p-2 flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="truncate text-[#94A3B8]">SHA256: {rec.sha256_hash}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyHash(rec.sha256_hash)}
                      className="text-[#60A5FA] hover:text-white shrink-0"
                      title="Copy SHA-256"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex justify-between text-[10px] text-[#94A3B8]">
                    <span>By {rec.uploaded_by || 'investigator'}</span>
                    <span>{new Date(rec.original_timestamp).toLocaleString()}</span>
                  </div>
                </div>
              </div>
              <div className="px-4 py-2.5 border-t border-[#1E293B] bg-[#090E19]/60 flex gap-2">
                <button type="button" onClick={() => openDetails(rec)} className="btn-secondary flex-1">
                  <Eye className="w-3.5 h-3.5" /> Details &amp; Audit
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadEvidence(rec)}
                  className="btn-primary px-3"
                  title="Download Evidence"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-shell">
              <thead>
                <tr>
                  <th>Evidence ID</th>
                  <th>Investigation</th>
                  <th>Type</th>
                  <th>Camera</th>
                  <th>Timestamp</th>
                  <th>Uploaded By</th>
                  <th>SHA-256 Hash</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => (
                  <tr key={rec.id}>
                    <td className="font-mono text-[#60A5FA]">{rec.id}</td>
                    <td className="font-mono text-[#F8FAFC]">{rec.investigation_id}</td>
                    <td className="uppercase text-[#94A3B8]">{rec.record_type}</td>
                    <td className="font-mono text-[#F8FAFC]">{rec.camera_id || 'REF'}</td>
                    <td className="font-mono text-[#94A3B8]">
                      {new Date(rec.original_timestamp).toLocaleString()}
                    </td>
                    <td className="text-[#F8FAFC]">{rec.uploaded_by || 'investigator'}</td>
                    <td className="font-mono text-[11px] text-[#94A3B8]">
                      {rec.sha256_hash.slice(0, 14)}...
                    </td>
                    <td>
                      <StatusBadge status={rec.verification_status || rec.record_type} />
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1.5">
                        <button type="button" onClick={() => openDetails(rec)} className="btn-secondary py-1 px-2.5">
                          Preview
                        </button>
                        <button type="button" onClick={() => handleDownloadEvidence(rec)} className="btn-primary py-1 px-2.5">
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Evidence Detail & Chain-of-Custody Audit Modal */}
      {previewRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={() => setPreviewRecord(null)}>
          <div className="panel w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Forensic Exhibit — {previewRecord.id}
                </h2>
              </div>
              <button type="button" onClick={() => setPreviewRecord(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <img
                src={authMediaUrl(previewRecord.image_url)}
                alt={previewRecord.id}
                className="w-full max-h-72 object-contain rounded-lg bg-black border border-[#1E293B]"
              />
              <div className="panel-secondary p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">SHA-256 Digest</span>
                  <span className="font-mono text-[#10B981] break-all">{previewRecord.sha256_hash}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Investigation / Camera</span>
                  <span className="font-mono text-[#F8FAFC]">
                    {previewRecord.investigation_id} · {previewRecord.camera_id || 'Reference Upload'}
                  </span>
                </div>
                <p className="text-[#94A3B8] pt-1 border-t border-[#1E293B]">
                  {previewRecord.investigator_notes}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Case Audit Trail ({auditTrail.length})
                </h3>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {auditTrail.slice(0, 8).map((l) => (
                    <div key={l.id} className="panel-secondary px-3 py-2 flex justify-between gap-2 text-[11px]">
                      <span className="font-mono text-[#60A5FA]">{l.action}</span>
                      <span className="text-[#94A3B8]">
                        {l.actor_username} · {new Date(l.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
