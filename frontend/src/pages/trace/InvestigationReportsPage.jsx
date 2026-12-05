import { useEffect, useState } from 'react';
import { Download, Eye, FileText, ShieldCheck } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function InvestigationReportsPage() {
  const { showToast } = useToast();
  const [summaries, setSummaries] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [report, setReport] = useState(null);
  const [exportingId, setExportingId] = useState('');

  useEffect(() => {
    traceApi
      .listReportsSummary()
      .then((res) => {
        setSummaries(res.data);
        if (res.data.length > 0) setSelectedCaseId(res.data[0].investigation_id);
      })
      .catch(() => setSummaries([]));
  }, []);

  useEffect(() => {
    if (!selectedCaseId) return;
    traceApi
      .getReportJson(selectedCaseId)
      .then((res) => setReport(res.data))
      .catch(() => setReport(null));
  }, [selectedCaseId]);

  const handleExportPdf = async (caseId) => {
    const targetId = caseId || selectedCaseId;
    if (!targetId) return;
    setExportingId(targetId);
    try {
      const res = await traceApi.downloadReportPdf(targetId);
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DCAM_TRACE_${targetId}_Report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast({
        type: 'success',
        title: 'PDF Report Generated',
        message: `Downloaded DCAM_TRACE_${targetId}_Report.pdf`,
      });
    } catch {
      showToast({ type: 'error', title: 'Export Failed', message: 'Unable to generate PDF report.' });
    } finally {
      setExportingId('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · FORMAL REPORTING"
        title="Investigation Reports & PDF Export"
        description="Generate audit-logged case reports containing verified sightings, similarity leads, investigator notes, and case dispositions. Demo documents are watermarked."
        badges={<StatusBadge status="demo" label="DEMONSTRATION REPORTS WATERMARKED" />}
      />

      {/* Reports Table */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-shell">
            <thead>
              <tr>
                <th>Report ID</th>
                <th>Investigation ID</th>
                <th>Case Category</th>
                <th>Investigator</th>
                <th>Generated Date</th>
                <th>Evidence Count</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((r) => (
                <tr
                  key={r.report_id}
                  className={selectedCaseId === r.investigation_id ? 'bg-[#2563EB]/10' : ''}
                >
                  <td className="font-mono text-[#60A5FA]">{r.report_id}</td>
                  <td className="font-mono text-[#F8FAFC]">
                    <div className="flex items-center gap-2">
                      <span>{r.investigation_id}</span>
                      {r.demo_data && <StatusBadge status="demo" />}
                    </div>
                  </td>
                  <td className="text-[#F8FAFC]">{r.category}</td>
                  <td className="text-[#94A3B8]">{r.investigator}</td>
                  <td className="font-mono text-[#94A3B8]">
                    {new Date(r.date_generated).toLocaleDateString()}
                  </td>
                  <td className="font-mono text-[#F8FAFC]">
                    {r.candidate_sightings} ({r.verification_summary})
                  </td>
                  <td>
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedCaseId(r.investigation_id)}
                        className="btn-secondary py-1 px-2.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview
                      </button>
                      <button
                        type="button"
                        disabled={exportingId === r.investigation_id}
                        onClick={() => handleExportPdf(r.investigation_id)}
                        className="btn-primary py-1 px-2.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {exportingId === r.investigation_id ? 'Exporting...' : 'PDF'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Report Preview */}
      {report && (
        <div className="panel p-6 space-y-6">
          {report.investigation.demo_data && (
            <div className="rounded-lg bg-indigo-500/15 border border-indigo-500/40 px-4 py-2.5 text-xs text-indigo-200 font-semibold text-center tracking-wide">
              DEMONSTRATION DOCUMENT - SAMPLE DATA ONLY (NOT REAL CCTV OR REAL INVESTIGATION EVIDENCE)
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E293B] pb-4">
            <div>
              <div className="text-xs font-mono text-[#60A5FA]">{report.investigation.id}</div>
              <h3 className="text-lg font-semibold text-[#F8FAFC] mt-0.5">
                {report.investigation.category} — {report.investigation.case_reference}
              </h3>
              <p className="text-xs text-[#94A3B8] mt-1">
                Authorization: <span className="font-mono text-[#F8FAFC]">{report.investigation.authorization_reference}</span> · Investigator: {report.investigation.investigator_username}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <StatusBadge status={report.investigation.status} />
              <button
                type="button"
                disabled={exportingId === report.investigation.id}
                onClick={() => handleExportPdf(report.investigation.id)}
                className="btn-primary"
              >
                <Download className="w-3.5 h-3.5" />
                Download Formal PDF
              </button>
            </div>
          </div>

          <div className="panel-secondary p-4 text-xs text-[#94A3B8] leading-relaxed">
            {report.investigation.description}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[11px] text-[#94A3B8]">
                Reference Photographs ({report.reference_evidence.length})
              </h4>
              <div className="flex flex-wrap gap-3">
                {report.reference_evidence.map((r) => (
                  <div key={r.id} className="panel-secondary p-2.5 w-36 space-y-1.5">
                    <img
                      src={authMediaUrl(r.image_url)}
                      alt={r.filename}
                      className="w-full h-32 object-cover rounded bg-black border border-[#1E293B]"
                    />
                    <div className="font-mono text-[10px] text-[#60A5FA] truncate">{r.id}</div>
                    <div className="text-[10px] text-[#94A3B8]">{r.quality_label} quality</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[11px] text-[#10B981]">
                Verified Relevant Evidence ({report.verified_evidence.length})
              </h4>
              {report.verified_evidence.length === 0 ? (
                <p className="text-[#94A3B8]">No sightings marked relevant yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {report.verified_evidence.map((v) => (
                    <div key={v.id} className="panel-secondary p-2.5 flex items-center gap-3">
                      <img
                        src={authMediaUrl(v.screenshot_url)}
                        alt={v.sighting_id}
                        className="w-16 h-12 object-cover rounded bg-black border border-[#1E293B]"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-mono text-[#F8FAFC] font-medium">
                          {v.camera_id} · {Math.round(v.similarity_score * 100)}% similarity
                        </div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {new Date(v.sighting_timestamp).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-[#94A3B8] truncate">{v.review_notes}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="panel-secondary p-3.5 flex items-center gap-2 text-xs text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>{report.disclaimer}</span>
          </div>
        </div>
      )}
    </div>
  );
}
