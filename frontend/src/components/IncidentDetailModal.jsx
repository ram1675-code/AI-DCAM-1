import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Clock, Download, ImageOff, ShieldAlert, Sparkles, X } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { SEVERITY_LEVELS } from '../services/demoData';

export default function IncidentDetailModal({ incident, onClose, onUpdateStatus, variant = 'drawer' }) {
  const [notes, setNotes] = useState(incident?.review_notes || '');
  const [severity, setSeverity] = useState(incident?.severity || 'Uncertain');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNotes(incident?.review_notes || '');
    setSeverity(incident?.severity || 'Uncertain');
  }, [incident]);

  if (!incident) return null;

  const handleReview = async (nextStatus) => {
    setSaving(true);
    try {
      await onUpdateStatus(incident.id, {
        review_status: nextStatus,
        severity,
        review_notes: notes,
      });
    } finally {
      setSaving(false);
    }
  };

  const evidenceList = incident.evidence_items || [];
  const primaryImage = evidenceList[0]?.url || incident.screenshot_url;

  const handleDownloadEvidence = () => {
    if (!primaryImage) return;
    const a = document.createElement('a');
    a.href = primaryImage;
    a.download = `${incident.id}_evidence.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const containerClass =
    variant === 'drawer'
      ? 'fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm'
      : 'fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4';

  const panelClass =
    variant === 'drawer'
      ? 'bg-[#101827] border-l border-[#1E293B] w-full max-w-2xl h-full overflow-y-auto shadow-2xl shadow-black/80'
      : 'panel w-full max-w-4xl max-h-[92vh] overflow-y-auto';

  return (
    <div className={containerClass} onClick={onClose}>
      <div className={panelClass} onClick={(e) => e.stopPropagation()}>
        <div className="panel-header sticky top-0 bg-[#101827]/95 backdrop-blur z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/30 flex items-center justify-center text-[#60A5FA] shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-[#F8FAFC] truncate">
                Incident Report — {incident.id}
              </h2>
              <p className="text-[11px] text-[#94A3B8] truncate">
                Rule-based automated report · human verification required for final classification
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {primaryImage && (
              <button
                type="button"
                onClick={handleDownloadEvidence}
                className="btn-secondary py-1.5 px-2.5"
              >
                <Download className="w-3.5 h-3.5" />
                Evidence
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151F30]"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={incident.category} label={incident.category_label} />
            <StatusBadge status={incident.severity} />
            <StatusBadge status={incident.review_status} />
            <StatusBadge status="idle" label="Gemini AI: Not Connected (Rule-Based)" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="panel-secondary p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                <Camera className="w-3.5 h-3.5 text-[#60A5FA]" /> Source Camera
              </div>
              <p className="mt-1 font-medium text-[#F8FAFC] font-mono">{incident.camera_id}</p>
              <p className="text-[11px] text-[#94A3B8] mt-0.5">
                {incident.camera_location || 'Location not configured'}
              </p>
            </div>

            <div className="panel-secondary p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                <Clock className="w-3.5 h-3.5 text-[#60A5FA]" /> Timestamp
              </div>
              <p className="mt-1 font-medium text-[#F8FAFC]">
                {new Date(incident.timestamp).toLocaleString()}
              </p>
              {incident.reviewed_by && (
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Reviewed by {incident.reviewed_by}
                </p>
              )}
            </div>

            <div className="panel-secondary p-3.5">
              <div className="text-[11px] text-[#94A3B8]">YOLO Confidence &amp; ByteTrack</div>
              <p className="mt-1 font-semibold text-[#60A5FA] font-mono">
                {typeof incident.confidence === 'number'
                  ? `${Math.round(incident.confidence * 100)}%`
                  : 'N/A'}
              </p>
              <p className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
                IDs: {(incident.tracking_ids || []).map((id) => `#${id}`).join(', ') || '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="panel-secondary p-4 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
                Automated Summary
              </h3>
              <p className="text-xs text-[#F8FAFC] leading-relaxed">{incident.description}</p>
            </div>

            <div className="panel-secondary p-4 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Movement &amp; Action Guidance
              </h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {incident.movement_observations}
              </p>
              <p className="text-xs text-[#60A5FA] pt-2 border-t border-[#1E293B]">
                <strong>Action:</strong> {incident.recommended_action}
              </p>
            </div>
          </div>

          <div className="panel-secondary p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2">
              Detected Classes &amp; Confidence Values
            </h3>
            <div className="flex flex-wrap gap-2">
              {Object.entries(incident.confidence_values || {}).length > 0 ? (
                Object.entries(incident.confidence_values).map(([label, score]) => (
                  <span
                    key={label}
                    className="px-2.5 py-1 rounded-md bg-[#05080F] border border-[#1E293B] text-xs font-mono text-[#F8FAFC]"
                  >
                    {label}: {Math.round(Number(score) * 100)}%
                  </span>
                ))
              ) : (
                <span className="text-xs text-[#94A3B8]">
                  Classes: {(incident.detected_classes || []).join(', ') || 'None recorded'}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Captured Evidence Frames (Before / During / After)
            </h3>
            {evidenceList.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {evidenceList.map((ev) => (
                  <div
                    key={`${ev.phase}-${ev.frame_index}-${ev.id}`}
                    className="panel-secondary overflow-hidden"
                  >
                    <img
                      src={ev.url}
                      alt={`${ev.phase} frame ${ev.frame_index}`}
                      className="w-full h-36 object-cover bg-black"
                    />
                    <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-[#94A3B8] font-mono">
                      <span className="uppercase text-[#60A5FA]">{ev.phase}</span>
                      <span>Frame #{ev.frame_index}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : incident.screenshot_url ? (
              <img
                src={incident.screenshot_url}
                alt={`Incident ${incident.id}`}
                className="w-full max-h-64 object-contain rounded-lg border border-[#1E293B] bg-black"
              />
            ) : (
              <div className="h-32 rounded-lg border border-dashed border-[#1E293B] flex flex-col items-center justify-center text-[#94A3B8] text-xs gap-2">
                <ImageOff className="w-5 h-5" />
                <span>No evidence screenshots attached to this incident.</span>
              </div>
            )}
          </div>

          <div className="border-t border-[#1E293B] pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  Severity Assessment
                </label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="input-dark text-xs"
                >
                  {SEVERITY_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl === 'Severe' ? 'Major' : lvl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  Operator Review Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter operator verification notes..."
                  className="input-dark text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleReview('false_positive')}
                className="btn-secondary"
              >
                Mark False Positive
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleReview('reviewed')}
                className="btn-primary"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Reviewed
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleReview('confirmed')}
                className="btn-danger-solid"
              >
                Confirm Incident
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
