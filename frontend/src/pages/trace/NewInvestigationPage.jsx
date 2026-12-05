import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, FilePlus2, FileText, FolderOpen, Search, ShieldCheck, X } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import { traceApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function NewInvestigationPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [cameras, setCameras] = useState([]);
  const [existingCases, setExistingCases] = useState([]);
  const [refFile, setRefFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [detailCase, setDetailCase] = useState(null);

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    case_reference: '',
    category: 'Property Theft',
    incident_reference: '',
    incident_date: today,
    description: '',
    investigator_username: user?.username || '',
    authorization_reference: '',
    search_start_date: `${weekAgo}T00:00:00`,
    search_end_date: `${today}T23:59:59`,
    allowed_cameras: [],
    poi_description: '',
  });

  const loadData = useCallback(async () => {
    try {
      const [camRes, caseRes] = await Promise.all([
        traceApi.listCameras(),
        traceApi.listCases(),
      ]);
      setCameras(camRes.data);
      setExistingCases(caseRes.data);
      setForm((prev) => ({
        ...prev,
        allowed_cameras: prev.allowed_cameras.length ? prev.allowed_cameras : camRes.data.map((c) => c.id),
      }));
    } catch {
      setCameras([]);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleCamera = (camId) => {
    setForm((prev) => ({
      ...prev,
      allowed_cameras: prev.allowed_cameras.includes(camId)
        ? prev.allowed_cameras.filter((c) => c !== camId)
        : [...prev.allowed_cameras, camId],
    }));
  };

  const openCaseDetail = async (id) => {
    try {
      const res = await traceApi.getCase(id);
      setDetailCase(res.data);
    } catch {
      showToast({ type: 'error', title: 'Load Error', message: `Failed to fetch case ${id}.` });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.case_reference.trim() || !form.authorization_reference.trim()) {
      showToast({
        type: 'warning',
        title: 'Authorization Required',
        message: 'Case reference number and Legal authorization reference are required.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await traceApi.createCase({
        case_reference: form.case_reference,
        category: form.category,
        incident_reference: form.incident_reference,
        description: `${form.description}${form.incident_date ? ` [Incident Date: ${form.incident_date}]` : ''}`.trim(),
        investigator_username: form.investigator_username,
        authorization_reference: form.authorization_reference,
        search_start_date: new Date(form.search_start_date).toISOString(),
        search_end_date: new Date(form.search_end_date).toISOString(),
        allowed_cameras: form.allowed_cameras,
        poi_description: form.poi_description,
      });
      const createdId = res.data.id;

      if (refFile) {
        const fd = new FormData();
        fd.append('file', refFile);
        fd.append('notes', form.poi_description || 'Initial reference photograph');
        await traceApi.uploadEvidence(createdId, fd);
      }

      showToast({
        type: 'success',
        title: 'Investigation Created',
        message: `Authorized case ${createdId} opened.`,
      });
      navigate('/trace/search', { state: { caseId: createdId } });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Creation Failed',
        message: err.response?.data?.detail || 'Failed to create authorized investigation.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · CASE INTAKE"
        title="New Investigation & Case Registry"
        description="Register a legally authorized DCAM TRACE investigation with camera access scoping, date window, and encrypted reference upload."
        badges={<StatusBadge status="demo" label="12 DEMO CASES ACTIVE" />}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} className="xl:col-span-2 space-y-6">
          <div className="panel p-6 space-y-5 text-xs">
            <div className="flex items-center gap-2.5 border-b border-[#1E293B] pb-3 text-[#60A5FA]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="font-semibold text-sm text-[#F8FAFC]">
                Structured Investigation Intake Form
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[#94A3B8] mb-1">Investigation ID</label>
                <input
                  type="text"
                  disabled
                  value="Auto-Generated (INV-...)"
                  className="input-dark font-mono text-xs opacity-75"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Case Reference Number *</label>
                <input
                  type="text"
                  required
                  value={form.case_reference}
                  onChange={(e) => setForm({ ...form, case_reference: e.target.value })}
                  className="input-dark text-xs"
                  placeholder="CASE-DCAM-013"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Investigation Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="input-dark text-xs"
                >
                  <option value="Property Theft">Property Theft</option>
                  <option value="Vehicle Theft">Vehicle Theft</option>
                  <option value="Suspicious Activity">Suspicious Activity</option>
                  <option value="Missing Property">Missing Property</option>
                  <option value="Missing Person Inquiry">Missing Person Inquiry</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[#94A3B8] mb-1">Incident Location / Camera</label>
                <input
                  type="text"
                  value={form.incident_reference}
                  onChange={(e) => setForm({ ...form, incident_reference: e.target.value })}
                  className="input-dark text-xs"
                  placeholder="Demo Zone A / CAM-01"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Incident Date</label>
                <input
                  type="date"
                  value={form.incident_date}
                  onChange={(e) => setForm({ ...form, incident_date: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Legal Authorization Ref *</label>
                <input
                  type="text"
                  required
                  value={form.authorization_reference}
                  onChange={(e) => setForm({ ...form, authorization_reference: e.target.value })}
                  className="input-dark font-mono text-xs"
                  placeholder="AUTH-ORDER-2026-881"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[#94A3B8] mb-1">Assigned Investigator</label>
                <input
                  type="text"
                  value={form.investigator_username}
                  onChange={(e) => setForm({ ...form, investigator_username: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Search Start Window</label>
                <input
                  type="datetime-local"
                  value={form.search_start_date}
                  onChange={(e) => setForm({ ...form, search_start_date: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Search End Window</label>
                <input
                  type="datetime-local"
                  value={form.search_end_date}
                  onChange={(e) => setForm({ ...form, search_end_date: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[#94A3B8] mb-1">Case Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="input-dark text-xs"
                placeholder="Summarize authorized inquiry scope and relevant incident observations..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[#94A3B8] mb-1">Reference Image Upload (Optional)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setRefFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-[#94A3B8] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#151F30] file:text-[#F8FAFC] hover:file:bg-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Person of Interest Appearance Note</label>
                <input
                  type="text"
                  value={form.poi_description}
                  onChange={(e) => setForm({ ...form, poi_description: e.target.value })}
                  placeholder="Clothing color / silhouette note..."
                  className="input-dark text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[#94A3B8] mb-2">Authorized Camera Scope</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {cameras.map((cam) => (
                  <label
                    key={cam.id}
                    className="panel-secondary p-2.5 flex items-center gap-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.allowed_cameras.includes(cam.id)}
                      onChange={() => toggleCamera(cam.id)}
                    />
                    <span className="font-mono text-[#F8FAFC] truncate">
                      {cam.id} ({cam.location || cam.name})
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-[#1E293B]">
              <button type="submit" disabled={submitting} className="btn-primary py-2.5 px-5">
                <FilePlus2 className="w-4 h-4" />
                {submitting ? 'Creating Case...' : 'Create Authorized Investigation'}
              </button>
            </div>
          </div>
        </form>

        {/* Right Column: Existing Cases List + Detail Trigger */}
        <div className="panel flex flex-col max-h-[820px]">
          <div className="panel-header">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#60A5FA]" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Case Registry ({existingCases.length})
              </h3>
            </div>
          </div>
          <div className="p-4 overflow-y-auto space-y-3 flex-1">
            {existingCases.map((c) => (
              <div
                key={c.id}
                onClick={() => openCaseDetail(c.id)}
                className="panel-secondary p-3.5 space-y-2 text-xs cursor-pointer hover:border-[#2563EB]/60 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono text-[#60A5FA] font-semibold">{c.id}</span>
                  <div className="flex items-center gap-1.5">
                    {c.demo_data && <StatusBadge status="demo" />}
                    <StatusBadge status={c.status} />
                  </div>
                </div>
                <div className="font-semibold text-[#F8FAFC]">{c.category}</div>
                <div className="text-[11px] text-[#94A3B8]">
                  {c.location || 'Demo Zone'} · {c.reference_camera || c.allowed_cameras?.join(', ')}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-1 border-t border-[#1E293B]">
                  <span>{c.candidate_count} candidate sightings</span>
                  <span className="text-[#60A5FA] font-medium">Open Case Details →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Professional Case Detail Modal */}
      {detailCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={() => setDetailCase(null)}>
          <div className="panel w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs text-[#60A5FA] font-semibold">{detailCase.id}</span>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">{detailCase.category}</h2>
                {detailCase.demo_data && <StatusBadge status="demo" />}
              </div>
              <button type="button" onClick={() => setDetailCase(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="panel-secondary p-3">
                  <div className="text-[#94A3B8]">Status</div>
                  <div className="mt-1"><StatusBadge status={detailCase.status} /></div>
                </div>
                <div className="panel-secondary p-3">
                  <div className="text-[#94A3B8]">Authorization Ref</div>
                  <div className="mt-1 font-mono text-[#60A5FA]">{detailCase.authorization_reference}</div>
                </div>
                <div className="panel-secondary p-3">
                  <div className="text-[#94A3B8]">Investigator</div>
                  <div className="mt-1 text-[#F8FAFC]">{detailCase.investigator_username}</div>
                </div>
              </div>
              <div className="panel-secondary p-3.5 text-[#F8FAFC] leading-relaxed">
                {detailCase.description || 'No narrative description recorded.'}
              </div>
              <div className="panel-secondary p-3.5 space-y-1">
                <div className="text-[#94A3B8]">Authorized Cameras &amp; Search Window</div>
                <div className="font-mono text-[#F8FAFC]">
                  {detailCase.allowed_cameras?.join(', ') || 'None'}
                </div>
                <div className="text-[11px] text-[#94A3B8]">
                  {new Date(detailCase.search_start_date).toLocaleString()} —{' '}
                  {new Date(detailCase.search_end_date).toLocaleString()}
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button
                  type="button"
                  onClick={() => navigate('/trace/sightings')}
                  className="btn-secondary"
                >
                  <Eye className="w-3.5 h-3.5" /> Sightings ({detailCase.candidate_count})
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/trace/reports')}
                  className="btn-secondary"
                >
                  <FileText className="w-3.5 h-3.5" /> Reports
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/trace/search', { state: { caseId: detailCase.id } })}
                  className="btn-primary"
                >
                  <Search className="w-3.5 h-3.5" /> Open Visual Search
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
