import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import EmptyState from '../../components/EmptyState';
import ConfirmDialog from '../../components/ConfirmDialog';
import { authMediaUrl, traceApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function PoiRecordsPage() {
  const { showToast } = useToast();
  const [allPois, setAllPois] = useState([]);
  const [cases, setCases] = useState([]);
  const [viewMode, setViewMode] = useState('cards');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [caseDetail, setCaseDetail] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [poiLabel, setPoiLabel] = useState('Person of Interest');
  const [personName, setPersonName] = useState('');
  const [poiDesc, setPoiDesc] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [refNotes, setRefNotes] = useState('');
  const [uploading, setUploading] = useState(false);

  const [viewPoi, setViewPoi] = useState(null);
  const [editPoi, setEditPoi] = useState(null);
  const [editForm, setEditForm] = useState({ poi_label: '', person_name: '', description: '', status: 'active' });
  const [archiveTarget, setArchiveTarget] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [cRes, pRes] = await Promise.all([traceApi.listCases(), traceApi.listAllPois()]);
      setCases(cRes.data);
      setAllPois(pRes.data);
      if (cRes.data.length > 0) {
        setSelectedCaseId((prev) => prev || cRes.data[0].id);
      }
    } catch {
      setCases([]);
      setAllPois([]);
    }
  }, []);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    try {
      const res = await traceApi.getCase(id);
      setCaseDetail(res.data);
    } catch {
      setCaseDetail(null);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadDetail(selectedCaseId);
  }, [selectedCaseId, loadDetail]);

  const handleAddPoi = async (e) => {
    e.preventDefault();
    if (!selectedCaseId) return;
    try {
      await traceApi.createPoi(selectedCaseId, {
        poi_label: poiLabel.trim() || 'Person of Interest',
        person_name: personName.trim() || poiLabel.trim() || 'Person of Interest',
        description: poiDesc.trim(),
      });
      setPersonName('');
      setPoiDesc('');
      setCreateOpen(false);
      showToast({ type: 'success', title: 'POI Record Created', message: `Added to ${selectedCaseId}.` });
      await loadAll();
      await loadDetail(selectedCaseId);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Create Failed',
        message: err.response?.data?.detail || 'Failed to add POI record.',
      });
    }
  };

  const handleUploadReference = async (e) => {
    e.preventDefault();
    if (!selectedCaseId || !selectedFile) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (caseDetail?.poi_records?.[0]?.id) {
        formData.append('poi_id', caseDetail.poi_records[0].id);
      }
      formData.append('notes', refNotes);
      const res = await traceApi.uploadEvidence(selectedCaseId, formData);
      setSelectedFile(null);
      setRefNotes('');
      showToast({
        type: 'success',
        title: 'Reference Photograph Stored',
        message: `AES-256 encrypted (${res.data.quality_label} quality).`,
      });
      await loadAll();
      await loadDetail(selectedCaseId);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: err.response?.data?.detail || 'Failed to upload reference photograph.',
      });
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (poi) => {
    setEditPoi(poi);
    setEditForm({
      poi_label: poi.poi_label || 'Person of Interest',
      person_name: poi.person_name || poi.poi_label || '',
      description: poi.description || '',
      status: poi.status || 'active',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editPoi) return;
    try {
      await traceApi.updatePoi(editPoi.investigation_id, editPoi.id, editForm);
      setEditPoi(null);
      showToast({ type: 'success', title: 'Profile Updated', message: `Updated ${editPoi.id}.` });
      await loadAll();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Failed to update POI record.',
      });
    }
  };

  const handleArchiveConfirm = async () => {
    if (!archiveTarget) return;
    try {
      await traceApi.updatePoi(archiveTarget.investigation_id, archiveTarget.id, { status: 'archived' });
      showToast({ type: 'info', title: 'Record Archived', message: `${archiveTarget.id} archived.` });
      setArchiveTarget(null);
      await loadAll();
    } catch {
      showToast({ type: 'error', title: 'Archive Failed', message: 'Could not archive POI record.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · PERSON OF INTEREST PROFILES"
        title="Person of Interest Records"
        description="Access-controlled reference profiles linked strictly to authorized investigations. Being listed as a Person of Interest never implies guilt or confirmed identity."
        badges={
          <>
            <StatusBadge status="demo" label="SYNTHETIC DEMO PROFILES" />
            <span className="text-xs font-mono text-[#94A3B8]">{allPois.length} Profile(s)</span>
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              Create Record
            </button>
          </div>
        }
      />

      {/* Profile Cards or Table View */}
      {allPois.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={UserCheck}
            title="No Person of Interest Profiles"
            description="Create a Person of Interest record scoped to an authorized case."
            action={
              <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                <Plus className="w-3.5 h-3.5" /> Create Record
              </button>
            }
          />
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {allPois.map((poi) => (
            <div
              key={poi.id}
              className={`panel overflow-hidden flex flex-col justify-between transition-colors ${
                selectedCaseId === poi.investigation_id ? 'border-[#2563EB]/60' : 'hover:border-slate-600/80'
              }`}
            >
              <div className="flex gap-4 p-4">
                {poi.image_url ? (
                  <img
                    src={authMediaUrl(poi.image_url)}
                    alt={poi.person_name}
                    className="w-24 h-32 object-cover rounded-lg border border-[#1E293B] bg-black shrink-0"
                  />
                ) : (
                  <div className="w-24 h-32 rounded-lg border border-[#1E293B] bg-[#090E19] flex items-center justify-center text-[#94A3B8] text-[10px] shrink-0">
                    No Photo
                  </div>
                )}

                <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-mono text-[#60A5FA] font-semibold">{poi.id}</span>
                    <StatusBadge status={poi.status} />
                  </div>
                  <div className="text-sm font-semibold text-[#F8FAFC] truncate">{poi.person_name}</div>
                  <div className="text-[11px] font-mono text-[#94A3B8]">
                    Case: {poi.investigation_id} · {poi.category}
                  </div>
                  <p className="text-[#94A3B8] line-clamp-2 leading-relaxed">{poi.description}</p>
                  <div className="text-[10px] text-[#94A3B8] pt-1">
                    Created {new Date(poi.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 bg-[#090E19]/70 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                {poi.demo_data ? <StatusBadge status="demo" /> : <span />}
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setViewPoi(poi)} className="btn-secondary py-1 px-2.5">
                    <Eye className="w-3 h-3" /> View Profile
                  </button>
                  <button type="button" onClick={() => openEditModal(poi)} className="btn-secondary py-1 px-2.5">
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  {poi.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => setArchiveTarget(poi)}
                      className="btn-secondary py-1 px-2"
                      title="Archive Record"
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                  )}
                </div>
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
                  <th>Reference ID</th>
                  <th>Profile</th>
                  <th>Case ID</th>
                  <th>Category</th>
                  <th>Date Created</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {allPois.map((poi) => (
                  <tr key={poi.id}>
                    <td className="font-mono text-[#60A5FA]">{poi.id}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        {poi.image_url && (
                          <img
                            src={authMediaUrl(poi.image_url)}
                            alt={poi.person_name}
                            className="w-9 h-9 rounded object-cover border border-[#1E293B] bg-black"
                          />
                        )}
                        <div>
                          <div className="font-medium text-[#F8FAFC]">{poi.person_name}</div>
                          <div className="text-[11px] text-[#94A3B8] line-clamp-1 max-w-xs">
                            {poi.description}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="font-mono text-[#F8FAFC]">{poi.investigation_id}</td>
                    <td className="text-[#94A3B8]">{poi.category}</td>
                    <td className="font-mono text-[#94A3B8]">
                      {new Date(poi.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <StatusBadge status={poi.status} />
                    </td>
                    <td className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => setViewPoi(poi)} className="btn-secondary py-1 px-2.5">
                          View
                        </button>
                        <button type="button" onClick={() => openEditModal(poi)} className="btn-secondary py-1 px-2.5">
                          Edit
                        </button>
                        {poi.status !== 'archived' && (
                          <button type="button" onClick={() => setArchiveTarget(poi)} className="btn-secondary py-1 px-2.5">
                            Archive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload Reference Photograph Section */}
      <form onSubmit={handleUploadReference} className="panel p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-3">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#60A5FA]" />
            <div>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Upload Encrypted Reference Photograph
              </h3>
              <p className="text-[11px] text-[#94A3B8]">
                AES-256-CTR encrypted in case vault with SHA-256 hash and non-facial embedding extraction.
              </p>
            </div>
          </div>
          <select
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="input-dark w-auto min-w-[260px] text-xs"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.case_reference}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-[#94A3B8] mb-1">Reference Image (JPG / PNG)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#94A3B8] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#151F30] file:text-[#F8FAFC] hover:file:bg-[#1E293B]"
            />
          </div>
          <div>
            <label className="block text-[#94A3B8] mb-1">Reference Notes</label>
            <input
              type="text"
              value={refNotes}
              onChange={(e) => setRefNotes(e.target.value)}
              placeholder="Clothing / visual attributes note..."
              className="input-dark text-xs"
            />
          </div>
          <button type="submit" disabled={!selectedFile || uploading} className="btn-primary">
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Encrypting & Extracting...' : 'Upload Encrypted Reference'}
          </button>
        </div>
      </form>

      {/* Create POI Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="panel w-full max-w-md">
            <div className="panel-header">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Create Person of Interest Record</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddPoi} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Authorized Investigation</label>
                <select
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                  className="input-dark text-xs"
                >
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} — {c.case_reference}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Neutral Label</label>
                <input
                  type="text"
                  required
                  value={poiLabel}
                  onChange={(e) => setPoiLabel(e.target.value)}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Profile Name / Subject Identifier</label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="e.g., Subject Profile A (Demo)"
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Appearance &amp; Case Description</label>
                <textarea
                  rows={3}
                  value={poiDesc}
                  onChange={(e) => setPoiDesc(e.target.value)}
                  className="input-dark text-xs"
                  placeholder="Clothing attributes, carried items, non-identifying description..."
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save POI Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Profile Modal */}
      {viewPoi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={() => setViewPoi(null)}>
          <div className="panel w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-[#60A5FA]">{viewPoi.id}</span>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">{viewPoi.person_name}</h2>
              </div>
              <button type="button" onClick={() => setViewPoi(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row gap-4">
                {viewPoi.image_url && (
                  <img
                    src={authMediaUrl(viewPoi.image_url)}
                    alt={viewPoi.person_name}
                    className="w-36 h-44 object-cover rounded-lg border border-[#1E293B] bg-black shrink-0"
                  />
                )}
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge status={viewPoi.status} />
                    {viewPoi.demo_data && <StatusBadge status="demo" />}
                  </div>
                  <div className="panel-secondary p-3 space-y-1">
                    <div><span className="text-[#94A3B8]">Case ID:</span> <span className="font-mono text-[#F8FAFC]">{viewPoi.investigation_id}</span></div>
                    <div><span className="text-[#94A3B8]">Category:</span> <span className="text-[#F8FAFC]">{viewPoi.category}</span></div>
                    <div><span className="text-[#94A3B8]">Authorization:</span> <span className="font-mono text-[#60A5FA]">{viewPoi.authorization_reference}</span></div>
                    <div><span className="text-[#94A3B8]">Scope:</span> <span className="text-[#F8FAFC]">{viewPoi.search_permissions_summary}</span></div>
                  </div>
                </div>
              </div>
              <div className="panel-secondary p-3.5 text-[#F8FAFC] leading-relaxed">
                {viewPoi.description}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit POI Modal */}
      {editPoi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="panel w-full max-w-md">
            <div className="panel-header">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Edit Profile {editPoi.id}</h2>
              <button type="button" onClick={() => setEditPoi(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Profile Name</label>
                <input
                  type="text"
                  required
                  value={editForm.person_name}
                  onChange={(e) => setEditForm({ ...editForm, person_name: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Description</label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Case Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="input-dark text-xs"
                >
                  <option value="active">Active</option>
                  <option value="closed">Closed</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button type="button" onClick={() => setEditPoi(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Person of Interest Record"
        description={`Archive ${archiveTarget?.id} (${archiveTarget?.person_name})? This preserves audit logs while marking the profile inactive.`}
        confirmLabel="Archive Record"
        onConfirm={handleArchiveConfirm}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
