import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Archive,
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FilePlus2,
  FileSearch,
  FileText,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAlerts } from '../context/AlertContext';
import StatusBadge from '../components/StatusBadge';

const SECURITY_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/live', label: 'Live Monitoring', icon: Radio },
  { to: '/incidents', label: 'Incident Detection', icon: ShieldAlert },
  { to: '/history', label: 'Incident History', icon: History },
  { to: '/cameras', label: 'Camera Management', icon: Camera },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TRACE_NAV = [
  { to: '/trace/dashboard', label: 'Investigation Dashboard', icon: LayoutDashboard },
  { to: '/trace/pois', label: 'Person of Interest Records', icon: UserCheck },
  { to: '/trace/new', label: 'New Investigation', icon: FilePlus2 },
  { to: '/trace/search', label: 'Visual Search', icon: Search },
  { to: '/trace/sightings', label: 'Possible Sightings', icon: Eye },
  { to: '/trace/timeline', label: 'Investigation Timeline', icon: Clock },
  { to: '/trace/evidence', label: 'Evidence Repository', icon: Archive },
  { to: '/trace/map', label: 'Camera Network Map', icon: MapPin },
  { to: '/trace/reports', label: 'Investigation Reports', icon: FileText },
];

const ADMIN_NAV = [
  { to: '/admin/users', label: 'User Management', icon: Users },
  { to: '/admin/roles', label: 'Role & Permissions', icon: KeyRound },
  { to: '/admin/audit', label: 'Audit Logs', icon: FileSearch },
  { to: '/admin/settings', label: 'System Settings', icon: Sliders },
];

const PAGE_TITLES = {
  '/dashboard': { section: 'Security Monitoring', title: 'Surveillance Overview & Analytics' },
  '/live': { section: 'Security Monitoring', title: 'Automated Live CCTV Monitoring' },
  '/incidents': { section: 'Security Monitoring', title: 'Incident Detection & AI Review' },
  '/history': { section: 'Security Monitoring', title: 'Incident History & Evidence Archive' },
  '/cameras': { section: 'Security Monitoring', title: 'ESP32-CAM & Camera Management' },
  '/settings': { section: 'Security Monitoring', title: 'Detection Rules & System Settings' },
  '/trace/dashboard': { section: 'DCAM TRACE / Investigation', title: 'DCAM TRACE - Investigation Overview' },
  '/trace/pois': { section: 'DCAM TRACE / Investigation', title: 'Person of Interest Records' },
  '/trace/new': { section: 'DCAM TRACE / Investigation', title: 'New Investigation Case' },
  '/trace/search': { section: 'DCAM TRACE / Investigation', title: 'Forensic Appearance Visual Search' },
  '/trace/sightings': { section: 'DCAM TRACE / Investigation', title: 'Possible Sightings & Verification' },
  '/trace/timeline': { section: 'DCAM TRACE / Investigation', title: 'Chronological Investigation Timeline' },
  '/trace/evidence': { section: 'DCAM TRACE / Investigation', title: 'Encrypted Evidence Repository' },
  '/trace/map': { section: 'DCAM TRACE / Investigation', title: 'Camera Network Map' },
  '/trace/reports': { section: 'DCAM TRACE / Investigation', title: 'Investigation Reports & PDF Export' },
  '/admin/users': { section: 'Administration', title: 'User Management' },
  '/admin/roles': { section: 'Administration', title: 'Role & Permissions Matrix' },
  '/admin/audit': { section: 'Administration', title: 'Audit Logs & Access Governance' },
  '/admin/settings': { section: 'Administration', title: 'System Settings & Health' },
};

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { user, canAccessSecurity, canAccessTrace, isAdmin, logout } = useAuth();
  const { liveAlerts, unreadCount, wsStatus, markAllRead, dismissAlert } = useAlerts();
  const location = useLocation();
  const navigate = useNavigate();

  const meta = PAGE_TITLES[location.pathname] || { section: 'AI DCAM', title: 'Surveillance Platform' };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const visibleSections = [
    canAccessSecurity && {
      key: 'security',
      eyebrow: 'SECTION 01',
      title: 'SECURITY MONITORING',
      items: SECURITY_NAV,
    },
    canAccessTrace && {
      key: 'trace',
      eyebrow: 'SECTION 02',
      title: 'DCAM TRACE / INVESTIGATION',
      items: TRACE_NAV,
    },
    isAdmin && {
      key: 'admin',
      eyebrow: 'SECTION 03',
      title: 'ADMINISTRATION',
      items: ADMIN_NAV,
    },
  ].filter(Boolean);

  const initials = (user?.full_name || user?.username || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen bg-[#05080F] text-[#F8FAFC] flex overflow-x-hidden">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Fixed vertical sidebar with sticky brand top, scrollable nav middle, sticky profile bottom */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 bg-[#090E19] border-r border-[#1E293B] flex flex-col transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Brand Bar */}
        <div className="h-16 px-4 border-b border-[#1E293B] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/40 flex items-center justify-center text-[#60A5FA] shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-wide text-[#F8FAFC] leading-tight truncate">
                  AI DCAM
                </div>
                <div className="text-[10px] text-[#94A3B8] leading-tight truncate">
                  Enterprise Surveillance
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151F30] transition-colors"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC]"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Vertically Scrollable 3-Section Navigation */}
        <nav className="flex-1 min-h-0 px-2.5 py-3 overflow-y-auto space-y-4">
          {visibleSections.map((section, idx) => (
            <div
              key={section.key}
              className={`${idx > 0 ? 'pt-3 border-t border-[#1E293B]' : ''} space-y-1`}
            >
              {!collapsed ? (
                <div className="px-2.5 pb-1">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#60A5FA]/80">
                    {section.eyebrow}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] truncate">
                    {section.title}
                  </div>
                </div>
              ) : (
                <div
                  className="text-center text-[9px] font-mono font-semibold text-[#94A3B8] pb-1"
                  title={`${section.eyebrow}: ${section.title}`}
                >
                  {section.eyebrow.replace('SECTION ', 'S')}
                </div>
              )}

              {section.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center ${
                      collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2'
                    } rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#2563EB] text-white shadow-sm shadow-[#2563EB]/30'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151F30]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{label}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* Bottom Logged-in User Profile & Logout */}
        <div className="p-3 border-t border-[#1E293B] bg-[#090E19] shrink-0 space-y-2.5">
          <div
            className={`rounded-lg bg-[#101827] border border-[#1E293B] p-2.5 flex items-center ${
              collapsed ? 'justify-center' : 'gap-2.5'
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-[#2563EB]/30 flex items-center justify-center text-xs font-semibold text-[#60A5FA] shrink-0">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                    {user?.username || 'User'}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" title="Session Active" />
                </div>
                <p className="text-[10px] text-[#94A3B8] truncate uppercase mt-0.5">
                  {(user?.role || '').replace(/_/g, ' ')}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full btn-secondary ${collapsed ? 'px-2 py-2 justify-center' : 'py-2'}`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 bg-[#090E19]/95 backdrop-blur border-b border-[#1E293B] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151F30]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[#60A5FA] font-medium truncate">
                {meta.section}
              </div>
              <h2 className="text-sm sm:text-base font-semibold text-[#F8FAFC] truncate">
                {meta.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {canAccessSecurity && (
              <>
                <div className="hidden md:flex items-center gap-2 text-xs text-[#94A3B8] bg-[#101827] border border-[#1E293B] rounded-lg px-3 py-1.5">
                  <span>Stream Telemetry</span>
                  <StatusBadge
                    status={
                      wsStatus === 'connected'
                        ? 'connected'
                        : wsStatus === 'connecting'
                        ? 'connecting'
                        : 'disconnected'
                    }
                    pulse={wsStatus === 'connected'}
                  />
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setAlertsOpen((o) => !o);
                      markAllRead();
                    }}
                    className="relative p-2 rounded-lg bg-[#101827] border border-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] hover:border-slate-600 transition-colors"
                    aria-label="Live incident alerts"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-[#EF4444] text-[10px] font-bold text-white flex items-center justify-center">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {alertsOpen && (
                    <div className="absolute right-0 mt-2 w-80 panel p-3.5 z-50 shadow-2xl shadow-black/80">
                      <div className="flex items-center justify-between pb-2.5 border-b border-[#1E293B]">
                        <span className="text-xs font-semibold text-[#F8FAFC]">
                          Real-Time Incident Alerts
                        </span>
                        <button
                          type="button"
                          onClick={() => setAlertsOpen(false)}
                          className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC]"
                        >
                          Close
                        </button>
                      </div>
                      <div className="max-h-64 overflow-y-auto divide-y divide-[#1E293B] mt-1">
                        {liveAlerts.length === 0 ? (
                          <p className="py-6 text-center text-xs text-[#94A3B8]">
                            No live incident alerts received in this session.
                          </p>
                        ) : (
                          liveAlerts.map((alert) => (
                            <div key={alert.id} className="py-2.5 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#F8FAFC] truncate">
                                  {alert.category_label}
                                </span>
                                <StatusBadge status={alert.severity} />
                              </div>
                              <p className="text-[#94A3B8] line-clamp-2">{alert.description}</p>
                              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                                <span className="font-mono">
                                  {alert.camera_id} ·{' '}
                                  {new Date(alert.timestamp).toLocaleTimeString()}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => dismissAlert(alert.id)}
                                  className="text-[#60A5FA] hover:underline"
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1640px] w-full mx-auto min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
