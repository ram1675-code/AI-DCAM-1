import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('aidcam_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('aidcam_token');
      localStorage.removeItem('aidcam_user');
    }
    return Promise.reject(error);
  }
);

export function authMediaUrl(relativeUrl) {
  if (!relativeUrl) return '';
  const token = localStorage.getItem('aidcam_token');
  if (!token) return relativeUrl;
  const sep = relativeUrl.includes('?') ? '&' : '?';
  return `${API_BASE_URL}${relativeUrl}${sep}token=${encodeURIComponent(token)}`;
}

export const authApi = {
  login: (credentials) => apiClient.post('/api/auth/login', credentials),
  me: () => apiClient.get('/api/auth/me'),
};

export const analyticsApi = {
  getAnalytics: () => apiClient.get('/api/analytics'),
};

export const camerasApi = {
  list: () => apiClient.get('/api/cameras'),
  status: () => apiClient.get('/api/cameras/status'),
  configure: (payload) => apiClient.post('/api/cameras/configure', payload),
  update: (id, payload) => apiClient.put(`/api/cameras/${id}`, payload),
  remove: (id) => apiClient.delete(`/api/cameras/${id}`),
  testConnection: (id) => apiClient.post(`/api/cameras/${id}/test`),
};

export const monitoringApi = {
  getDetections: (cameraId) =>
    apiClient.get('/api/detections', { params: cameraId ? { camera_id: cameraId } : {} }),
  getTracking: (cameraId) =>
    apiClient.get('/api/tracking', { params: cameraId ? { camera_id: cameraId } : {} }),
};

export const incidentsApi = {
  list: (params) => apiClient.get('/api/incidents', { params }),
  getById: (id) => apiClient.get(`/api/incidents/${id}`),
  getEvidence: (id) => apiClient.get(`/api/incidents/${id}/evidence`),
  review: (id, payload) => apiClient.patch(`/api/incidents/${id}/review`, payload),
};

export const settingsApi = {
  get: () => apiClient.get('/api/settings'),
  update: (payload) => apiClient.put('/api/settings', payload),
};

export const traceApi = {
  getDashboard: () => apiClient.get('/api/investigations/dashboard'),
  listCameras: () => apiClient.get('/api/investigations/cameras/authorized'),
  listRecordings: (cameraId) =>
    apiClient.get('/api/investigations/recordings', {
      params: cameraId ? { camera_id: cameraId } : {},
    }),
  registerRecording: (payload) =>
    apiClient.post('/api/investigations/recordings/register', payload),
  listCases: () => apiClient.get('/api/investigations'),
  createCase: (payload) => apiClient.post('/api/investigations', payload),
  getCase: (id) => apiClient.get(`/api/investigations/${id}`),
  updateCase: (id, payload) => apiClient.patch(`/api/investigations/${id}`, payload),
  listPois: (id) => apiClient.get(`/api/investigations/${id}/pois`),
  listAllPois: () => apiClient.get('/api/investigations/pois/all'),
  createPoi: (id, payload) => apiClient.post(`/api/investigations/${id}/pois`, payload),
  updatePoi: (id, poiId, payload) => apiClient.patch(`/api/investigations/${id}/pois/${poiId}`, payload),
  uploadEvidence: (id, formData) =>
    apiClient.post(`/api/investigations/${id}/evidence`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  runSearch: (id, payload) =>
    apiClient.post(`/api/investigations/${id}/search`, payload, { timeout: 120000 }),
  listSightings: (id) => apiClient.get(`/api/investigations/${id}/sightings`),
  getSightingDetail: (matchId) => apiClient.get(`/api/sightings/${matchId}`),
  reviewSighting: (matchId, payload) => apiClient.patch(`/api/sightings/${matchId}/review`, payload),
  getTimeline: (id) => apiClient.get(`/api/investigations/${id}/timeline`),
  getNetworkMap: (id) => apiClient.get(`/api/investigations/${id}/network-map`),
  getEvidenceRepo: (id) => apiClient.get(`/api/investigations/${id}/evidence`),
  listAllEvidence: (params) => apiClient.get('/api/investigations/evidence/all', { params }),
  listReportsSummary: () => apiClient.get('/api/investigations/reports/list'),
  getAudit: (id) => apiClient.get(`/api/investigations/${id}/audit`),
  getReportJson: (id) => apiClient.get(`/api/investigations/${id}/report?format=json`),
  downloadReportPdf: (id) =>
    apiClient.get(`/api/investigations/${id}/report?format=pdf`, { responseType: 'blob' }),
};

export const adminApi = {
  listRoles: () => apiClient.get('/api/admin/roles'),
  listUsers: () => apiClient.get('/api/admin/users'),
  createUser: (payload) => apiClient.post('/api/admin/users', payload),
  updateUser: (username, payload) => apiClient.patch(`/api/admin/users/${username}`, payload),
  listPermissions: () => apiClient.get('/api/admin/permissions'),
  grantPermission: (payload) => apiClient.post('/api/admin/permissions/grant', payload),
  revokePermission: (permId) => apiClient.post(`/api/admin/permissions/${permId}/revoke`),
  listAuditLogs: () => apiClient.get('/api/admin/audit-logs'),
  runRetentionCleanup: () => apiClient.post('/api/admin/retention/cleanup'),
  getSystemStatus: () => apiClient.get('/api/admin/system-status'),
};
