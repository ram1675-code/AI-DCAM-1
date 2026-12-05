import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ROLES, defaultHomeForRole, useAuth } from './context/AuthContext';
import { AlertProvider } from './context/AlertContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './layouts/DashboardLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import LiveMonitoringPage from './pages/LiveMonitoringPage';
import IncidentDetectionPage from './pages/IncidentDetectionPage';
import IncidentHistoryPage from './pages/IncidentHistoryPage';
import CameraManagementPage from './pages/CameraManagementPage';
import SettingsPage from './pages/SettingsPage';
import TraceDashboardPage from './pages/trace/TraceDashboardPage';
import PoiRecordsPage from './pages/trace/PoiRecordsPage';
import NewInvestigationPage from './pages/trace/NewInvestigationPage';
import VisualSearchPage from './pages/trace/VisualSearchPage';
import PossibleSightingsPage from './pages/trace/PossibleSightingsPage';
import InvestigationTimelinePage from './pages/trace/InvestigationTimelinePage';
import EvidenceRepositoryPage from './pages/trace/EvidenceRepositoryPage';
import CameraNetworkMapPage from './pages/trace/CameraNetworkMapPage';
import InvestigationReportsPage from './pages/trace/InvestigationReportsPage';
import AdminAccessPage from './pages/admin/AdminAccessPage';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={defaultHomeForRole(user?.role)} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AlertProvider>
            <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<HomeRedirect />} />

              {/* SECTION 01: SECURITY MONITORING */}
              <Route
                path="dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="live"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <LiveMonitoringPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="incidents"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <IncidentDetectionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="history"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <IncidentHistoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="cameras"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <CameraManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="settings"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.OPERATOR, ROLES.ADMIN]}>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />

              {/* SECTION 02: DCAM TRACE / INVESTIGATION */}
              <Route
                path="trace/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <TraceDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/pois"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <PoiRecordsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/new"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <NewInvestigationPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/search"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <VisualSearchPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/sightings"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <PossibleSightingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/timeline"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <InvestigationTimelinePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/evidence"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <EvidenceRepositoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/map"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <CameraNetworkMapPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="trace/reports"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.INVESTIGATOR, ROLES.ADMIN]}>
                    <InvestigationReportsPage />
                  </ProtectedRoute>
                }
              />

              {/* SECTION 03: ADMINISTRATION */}
              <Route
                path="admin/users"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                    <AdminAccessPage section="users" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/roles"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                    <AdminAccessPage section="roles" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/audit"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                    <AdminAccessPage section="audit" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/settings"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                    <AdminAccessPage section="settings" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="admin/access"
                element={<Navigate to="/admin/users" replace />}
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </AlertProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
