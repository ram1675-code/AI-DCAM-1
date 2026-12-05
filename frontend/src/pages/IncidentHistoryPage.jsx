import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Download,
  Eye,
  History,
  RefreshCw,
  Search,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { SkeletonTable } from '../components/LoadingSkeleton';
import Pagination from '../components/Pagination';
import IncidentDetailModal from '../components/IncidentDetailModal';
import { camerasApi, incidentsApi } from '../services/api';
import { INCIDENT_CATEGORIES, REVIEW_STATUSES, SEVERITY_LEVELS } from '../services/demoData';
import { useToast } from '../context/ToastContext';

const PAGE_SIZE = 10;

export default function IncidentHistoryPage() {
  const { showToast } = useToast();
  const [incidents, setIncidents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [cameraFilter, setCameraFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('timestamp');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [selectedIncident, setSelectedIncident] = useState(null);

  const loadCameras = useCallback(async () => {
    try {
      const res = await camerasApi.list();
      setCameras(res.data);
    } catch {
      setCameras([]);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await incidentsApi.list({
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        severity: severityFilter !== 'all' ? severityFilter : undefined,
        camera_id: cameraFilter !== 'all' ? cameraFilter : undefined,
        review_status: statusFilter !== 'all' ? statusFilter : undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: searchQuery.trim() || undefined,
      });
      setIncidents(res.data);
      setPage(1);
    } catch {
      setIncidents([]);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, severityFilter, cameraFilter, statusFilter, dateFrom, dateTo, searchQuery]);

  useEffect(() => {
    loadCameras();
  }, [loadCameras]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const sorted = useMemo(() => {
    const copy = [...incidents];
    copy.sort((a, b) => {
      let va = a[sortBy] ?? '';
      let vb = b[sortBy] ?? '';
      if (sortBy === 'timestamp') {
        va = new Date(a.timestamp).getTime();
        vb = new Date(b.timestamp).getTime();
      } else {
        va = String(va).toLowerCase();
        vb = String(vb).toLowerCase();
      }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return copy;
  }, [incidents, sortBy, sortDir]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return sorted.slice(start, start + PAGE_SIZE);
  }, [sorted, page]);

  const handleReviewUpdate = async (id, payload) => {
    await incidentsApi.review(id, payload);
    setSelectedIncident(null);
    showToast({ type: 'success', title: 'Review Saved', message: `Updated ${id} review status.` });
    await loadHistory();
  };

  const handleDownloadEvidence = (inc) => {
    const url = inc.evidence_items?.[0]?.url || inc.screenshot_url;
    if (!url) {
      showToast({
        type: 'warning',
        title: 'No Evidence Attached',
        message: `Incident ${inc.id} does not have stored image frames.`,
      });
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inc.id}_evidence.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast({ type: 'info', title: 'Evidence Downloaded', message: `Downloading frame for ${inc.id}.` });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setSeverityFilter('all');
    setCameraFilter('all');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 01 · INCIDENT ARCHIVE"
        title="Incident History & Evidence Archive"
        description="Searchable database log of detected security events with human review workflow and frame evidence export."
        actions={
          <button type="button" onClick={loadHistory} className="btn-secondary">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Records
          </button>
        }
      />

      <div className="panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Search &amp; Filters</h3>
            <p className="text-xs text-[#94A3B8]">
              Filter by incident ID, camera, category, severity, date range, and human review status
            </p>
          </div>
          <button type="button" onClick={resetFilters} className="btn-secondary">
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, camera, description..."
              className="input-dark pl-9 text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Categories</option>
            {INCIDENT_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Severities</option>
            {SEVERITY_LEVELS.map((sev) => (
              <option key={sev} value={sev}>
                {sev === 'Severe' ? 'Major' : sev}
              </option>
            ))}
          </select>

          <select
            value={cameraFilter}
            onChange={(e) => setCameraFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Cameras</option>
            {cameras.map((cam) => (
              <option key={cam.id} value={cam.id}>
                {cam.id} — {cam.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-dark text-xs"
          >
            <option value="all">All Review Statuses</option>
            {REVIEW_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="input-dark text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94A3B8] mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="input-dark text-xs"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : sorted.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={History}
            title="No Incident Reports Found"
            description="No database incident records match the active filter parameters."
          />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-shell">
              <thead>
                <tr>
                  <th>
                    <button
                      type="button"
                      onClick={() => toggleSort('id')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Incident ID <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      onClick={() => toggleSort('camera_id')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Camera <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th>Incident Type</th>
                  <th>
                    <button
                      type="button"
                      onClick={() => toggleSort('severity')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Severity <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      onClick={() => toggleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Date <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th>Time</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((inc) => {
                  const dt = new Date(inc.timestamp);
                  return (
                    <tr key={inc.id}>
                      <td className="font-mono text-[#60A5FA]">{inc.id}</td>
                      <td>
                        <div className="font-mono text-[#F8FAFC]">{inc.camera_id}</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {inc.camera_location || '—'}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={inc.category} label={inc.category_label} />
                      </td>
                      <td>
                        <StatusBadge status={inc.severity} />
                      </td>
                      <td className="text-[#F8FAFC] font-mono">{dt.toLocaleDateString()}</td>
                      <td className="text-[#94A3B8] font-mono">{dt.toLocaleTimeString()}</td>
                      <td>
                        <StatusBadge status={inc.review_status} />
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedIncident(inc)}
                            className="btn-secondary py-1 px-2.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedIncident(inc)}
                            className="btn-primary py-1 px-2.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadEvidence(inc)}
                            className="btn-secondary py-1 px-2.5"
                            title="Download Evidence"
                            aria-label={`Download evidence for ${inc.id}`}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={sorted.length}
            onPageChange={setPage}
          />
        </div>
      )}

      <IncidentDetailModal
        incident={selectedIncident}
        onClose={() => setSelectedIncident(null)}
        onUpdateStatus={handleReviewUpdate}
        variant="drawer"
      />
    </div>
  );
}
