import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Database,
  Edit3,
  FileSearch,
  HardDrive,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import Pagination from '../../components/Pagination';
import ConfirmDialog from '../../components/ConfirmDialog';
import { SkeletonTable } from '../../components/LoadingSkeleton';
import { adminApi, settingsApi } from '../../services/api';
import { DEFAULT_SETTINGS } from '../../services/demoData';
import { useToast } from '../../context/ToastContext';

const PERMISSION_MATRIX = [
  {
    capability: 'Security Monitoring Dashboard & History',
    admin: true,
    operator: true,
    investigator: false,
  },
  {
    capability: 'Live CCTV & YOLO/ByteTrack Telemetry',
    admin: true,
    operator: true,
    investigator: false,
  },
  {
    capability: 'Camera Configuration & Deletion',
    admin: true,
    operator: false,
    investigator: false,
  },
  {
    capability: 'DCAM TRACE Investigations & POI Records',
    admin: true,
    operator: false,
    investigator: true,
  },
  {
    capability: 'Appearance Visual Search & Verification',
    admin: true,
    operator: false,
    investigator: true,
  },
  {
    capability: 'PDF Case Report Export',
    admin: true,
    operator: false,
    investigator: true,
  },
  {
    capability: 'User Accounts, Roles & Audit Logs',
    admin: true,
    operator: false,
    investigator: false,
  },
];

const AUDIT_PAGE_SIZE = 15;

export default function AdminAccessPage({ section = 'users' }) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [sysSettings, setSysSettings] = useState(DEFAULT_SETTINGS);
  const [systemStatus, setSystemStatus] = useState(null);

  // User Management state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    role: 'authorized_investigator',
    full_name: '',
    badge_or_id: '',
  });
  const [editUserTarget, setEditUserTarget] = useState(null);
  const [editUserForm, setEditUserForm] = useState({ role: '', full_name: '', badge_or_id: '' });
  const [resetPwdTarget, setResetPwdTarget] = useState(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [toggleUserTarget, setToggleUserTarget] = useState(null);

  // Permissions state
  const [permForm, setPermForm] = useState({
    investigation_id: '',
    username: '',
    allowed_cameras: '',
    can_search: true,
    can_verify: true,
    can_export: true,
  });

  // Audit logs state
  const [auditUserFilter, setAuditUserFilter] = useState('all');
  const [auditDateFilter, setAuditDateFilter] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  // System settings cleanup dialog
  const [confirmPurge, setConfirmPurge] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [uRes, rRes, pRes, aRes, sRes, stRes] = await Promise.all([
        adminApi.listUsers(),
        adminApi.listRoles(),
        adminApi.listPermissions(),
        adminApi.listAuditLogs(),
        settingsApi.get(),
        adminApi.getSystemStatus(),
      ]);
      setUsers(uRes.data);
      setRoles(rRes.data);
      setPermissions(pRes.data);
      setAuditLogs(aRes.data);
      setSysSettings({ ...DEFAULT_SETTINGS, ...sRes.data });
      setSystemStatus(stRes.data);
    } catch {
      showToast({
        type: 'error',
        title: 'Administration Error',
        message: 'Failed to load administrator governance data.',
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (
        q &&
        !u.username.toLowerCase().includes(q) &&
        !(u.full_name || '').toLowerCase().includes(q) &&
        !(u.badge_or_id || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, userSearch, userRoleFilter]);

  const auditUsers = useMemo(() => {
    const set = new Set(auditLogs.map((l) => l.actor_username).filter(Boolean));
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((l) => {
      if (auditUserFilter !== 'all' && l.actor_username !== auditUserFilter) return false;
      if (auditDateFilter && !(l.created_at || '').startsWith(auditDateFilter)) return false;
      return true;
    });
  }, [auditLogs, auditUserFilter, auditDateFilter]);

  const pagedAuditLogs = useMemo(() => {
    const start = (auditPage - 1) * AUDIT_PAGE_SIZE;
    return filteredAuditLogs.slice(start, start + AUDIT_PAGE_SIZE);
  }, [filteredAuditLogs, auditPage]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await adminApi.createUser(newUser);
      setNewUser({
        username: '',
        password: '',
        role: 'authorized_investigator',
        full_name: '',
        badge_or_id: '',
      });
      showToast({ type: 'success', title: 'User Created', message: 'Account added and logged.' });
      await loadAll();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Creation Failed',
        message: err.response?.data?.detail || 'Failed to create user.',
      });
    }
  };

  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!editUserTarget) return;
    try {
      await adminApi.updateUser(editUserTarget.username, {
        ...editUserForm,
        revoke_sessions: true,
      });
      setEditUserTarget(null);
      showToast({
        type: 'success',
        title: 'User Updated',
        message: `Updated ${editUserTarget.username} (active sessions refreshed).`,
      });
      await loadAll();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Update Failed',
        message: err.response?.data?.detail || 'Failed to update user.',
      });
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetPwdTarget || resetPwdValue.length < 6) return;
    try {
      await adminApi.updateUser(resetPwdTarget.username, { password: resetPwdValue });
      showToast({
        type: 'success',
        title: 'Password Reset',
        message: `Password updated and sessions revoked for ${resetPwdTarget.username}.`,
      });
      setResetPwdTarget(null);
      setResetPwdValue('');
      await loadAll();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Reset Failed',
        message: err.response?.data?.detail || 'Failed to reset password.',
      });
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!toggleUserTarget) return;
    try {
      await adminApi.updateUser(toggleUserTarget.username, {
        is_active: !toggleUserTarget.is_active,
        revoke_sessions: true,
      });
      showToast({
        type: 'info',
        title: toggleUserTarget.is_active ? 'User Deactivated' : 'User Activated',
        message: `${toggleUserTarget.username} status updated.`,
      });
      setToggleUserTarget(null);
      await loadAll();
    } catch {
      showToast({ type: 'error', title: 'Update Failed', message: 'Could not update user state.' });
    }
  };

  const handleGrantPerm = async (e) => {
    e.preventDefault();
    try {
      await adminApi.grantPermission({
        ...permForm,
        allowed_cameras: permForm.allowed_cameras
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setPermForm({
        investigation_id: '',
        username: '',
        allowed_cameras: '',
        can_search: true,
        can_verify: true,
        can_export: true,
      });
      showToast({ type: 'success', title: 'Permission Granted', message: 'Case access saved.' });
      await loadAll();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Grant Failed',
        message: err.response?.data?.detail || 'Failed to grant permission.',
      });
    }
  };

  const handleRevokePerm = async (permId) => {
    await adminApi.revokePermission(permId);
    showToast({ type: 'info', title: 'Permission Revoked', message: `Access record #${permId} revoked.` });
    await loadAll();
  };

  const handleRetentionCleanup = async () => {
    const res = await adminApi.runRetentionCleanup();
    setConfirmPurge(false);
    showToast({
      type: 'info',
      title: 'Retention Policy Executed',
      message: `${res.data.purged_count} expired investigation(s) purged.`,
    });
    await loadAll();
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    await settingsApi.update(sysSettings);
    showToast({
      type: 'success',
      title: 'Global Settings Updated',
      message: 'Saved to database and applied to active camera workers.',
    });
  };

  if (loading) {
    return <SkeletonTable rows={6} />;
  }

  return (
    <div className="space-y-6">
      {/* SECTION: USER MANAGEMENT */}
      {section === 'users' && (
        <>
          <PageHeader
            eyebrow="SECTION 03 · ADMINISTRATION"
            title="User Management"
            description="Create accounts, update role assignments, activate/deactivate access, and securely reset credentials."
          />

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="panel xl:col-span-2 overflow-hidden flex flex-col">
              <div className="panel-header">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#60A5FA]" />
                  <h3 className="text-sm font-semibold text-[#F8FAFC]">
                    Registered Accounts ({filteredUsers.length})
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search username, name..."
                      className="input-dark pl-8 py-1.5 text-xs w-44"
                    />
                  </div>
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value)}
                    className="input-dark py-1.5 text-xs w-auto"
                  >
                    <option value="all">All Roles</option>
                    <option value="system_administrator">System Administrator</option>
                    <option value="security_operator">Security Operator</option>
                    <option value="authorized_investigator">Authorized Investigator</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="table-shell">
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Role</th>
                      <th>Badge / ID</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className="font-semibold text-[#F8FAFC]">{u.username}</div>
                          <div className="text-[11px] text-[#94A3B8]">{u.full_name || '—'}</div>
                        </td>
                        <td className="font-mono text-[#60A5FA]">{u.role}</td>
                        <td className="font-mono text-[#94A3B8]">{u.badge_or_id || '—'}</td>
                        <td>
                          <StatusBadge status={u.is_active ? 'online' : 'disabled'} />
                        </td>
                        <td className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditUserTarget(u);
                                setEditUserForm({
                                  role: u.role,
                                  full_name: u.full_name || '',
                                  badge_or_id: u.badge_or_id || '',
                                });
                              }}
                              className="btn-secondary py-1 px-2"
                              title="Edit User"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetPwdTarget(u);
                                setResetPwdValue('');
                              }}
                              className="btn-secondary py-1 px-2.5"
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => setToggleUserTarget(u)}
                              className={u.is_active ? 'btn-danger py-1 px-2.5' : 'btn-success py-1 px-2.5'}
                            >
                              {u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="panel p-5 space-y-3 text-xs h-fit">
              <h3 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2 border-b border-[#1E293B] pb-3">
                <UserPlus className="w-4 h-4 text-[#60A5FA]" />
                Create User Account
              </h3>
              <div>
                <label className="block text-[#94A3B8] mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  placeholder="Username"
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Password (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Enter initial password"
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Assigned Role</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="input-dark text-xs"
                >
                  <option value="security_operator">Security Operator</option>
                  <option value="authorized_investigator">Authorized Investigator</option>
                  <option value="system_administrator">System Administrator</option>
                </select>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Full Name</label>
                <input
                  type="text"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  placeholder="Full Name"
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Badge / Staff ID</label>
                <input
                  type="text"
                  value={newUser.badge_or_id}
                  onChange={(e) => setNewUser({ ...newUser, badge_or_id: e.target.value })}
                  placeholder="Badge ID"
                  className="input-dark text-xs"
                />
              </div>
              <button type="submit" className="w-full btn-primary py-2.5">
                Create User Account
              </button>
            </form>
          </div>
        </>
      )}

      {/* SECTION: ROLE & PERMISSIONS */}
      {section === 'roles' && (
        <>
          <PageHeader
            eyebrow="SECTION 03 · RBAC GOVERNANCE"
            title="Role & Permissions Matrix"
            description="Role-based authorization rules enforced across FastAPI endpoints and unified frontend navigation."
          />

          <div className="panel overflow-hidden">
            <div className="panel-header">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Module Permissions Matrix</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Platform Capability</th>
                    <th className="text-center">System Administrator</th>
                    <th className="text-center">Security Operator</th>
                    <th className="text-center">Authorized Investigator</th>
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_MATRIX.map((row) => (
                    <tr key={row.capability}>
                      <td className="font-medium text-[#F8FAFC]">{row.capability}</td>
                      {[row.admin, row.operator, row.investigator].map((allowed, idx) => (
                        <td key={idx} className="text-center">
                          {allowed ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#10B981]/15 text-[#10B981]">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#151F30] text-[#94A3B8]/50">
                              <X className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {roles.map((r) => (
              <div key={r.id} className="panel p-5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-[#F8FAFC]">{r.display_name}</h4>
                  <KeyRound className="w-4 h-4 text-[#60A5FA]" />
                </div>
                <div className="text-[11px] font-mono text-[#60A5FA]">{r.name}</div>
                <p className="text-[#94A3B8]">{r.description}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="panel xl:col-span-2 overflow-hidden">
              <div className="panel-header">
                <h3 className="text-sm font-semibold text-[#F8FAFC]">Investigation Case Access Grants</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="table-shell">
                  <thead>
                    <tr>
                      <th>Investigation</th>
                      <th>User</th>
                      <th>Allowed Cameras</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {permissions.map((p) => (
                      <tr key={p.id}>
                        <td className="font-mono text-[#60A5FA]">{p.investigation_id}</td>
                        <td className="text-[#F8FAFC]">{p.username}</td>
                        <td className="font-mono text-[#94A3B8]">
                          {p.allowed_cameras.join(', ') || 'None'}
                        </td>
                        <td>
                          <StatusBadge
                            status={p.revoked ? 'rejected' : 'online'}
                            label={p.revoked ? 'Revoked' : 'Active'}
                          />
                        </td>
                        <td className="text-right">
                          {!p.revoked && (
                            <button
                              type="button"
                              onClick={() => handleRevokePerm(p.id)}
                              className="btn-danger py-1 px-2.5"
                            >
                              Revoke Access
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <form onSubmit={handleGrantPerm} className="panel p-5 space-y-3 text-xs h-fit">
              <h3 className="text-sm font-semibold text-[#F8FAFC] border-b border-[#1E293B] pb-3">
                Grant Case Access Permission
              </h3>
              <input
                type="text"
                required
                value={permForm.investigation_id}
                onChange={(e) => setPermForm({ ...permForm, investigation_id: e.target.value })}
                placeholder="Investigation ID (CASE-DCAM-001)"
                className="input-dark text-xs font-mono"
              />
              <input
                type="text"
                required
                value={permForm.username}
                onChange={(e) => setPermForm({ ...permForm, username: e.target.value })}
                placeholder="Investigator username"
                className="input-dark text-xs"
              />
              <input
                type="text"
                value={permForm.allowed_cameras}
                onChange={(e) => setPermForm({ ...permForm, allowed_cameras: e.target.value })}
                placeholder="Allowed Cameras (CAM-01, CAM-02)"
                className="input-dark text-xs font-mono"
              />
              <button type="submit" className="w-full btn-primary">
                Grant Permission
              </button>
            </form>
          </div>
        </>
      )}

      {/* SECTION: AUDIT LOGS */}
      {section === 'audit' && (
        <>
          <PageHeader
            eyebrow="SECTION 03 · SECURITY AUDIT TRAIL"
            title="System & Investigation Audit Logs"
            description="Immutable database record of user actions, case evidence handling, and authorization checks."
            actions={
              <button type="button" onClick={loadAll} className="btn-secondary">
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Logs
              </button>
            }
          />

          <div className="panel p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">Filter by User</label>
              <select
                value={auditUserFilter}
                onChange={(e) => {
                  setAuditUserFilter(e.target.value);
                  setAuditPage(1);
                }}
                className="input-dark text-xs"
              >
                <option value="all">All Users</option>
                {auditUsers.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#94A3B8] mb-1">Filter by Date</label>
              <input
                type="date"
                value={auditDateFilter}
                onChange={(e) => {
                  setAuditDateFilter(e.target.value);
                  setAuditPage(1);
                }}
                className="input-dark text-xs"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setAuditUserFilter('all');
                  setAuditDateFilter('');
                  setAuditPage(1);
                }}
                className="btn-secondary w-full"
              >
                Reset Filters
              </button>
            </div>
          </div>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Action</th>
                    <th>Module</th>
                    <th>Resource ID</th>
                    <th>Timestamp</th>
                    <th>Source</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedAuditLogs.map((l) => {
                    const isBlocked =
                      l.action.includes('blocked') ||
                      l.action.includes('denied') ||
                      l.action.includes('failed');
                    const mod = l.action.startsWith('admin.')
                      ? 'Administration'
                      : l.action.startsWith('trace.')
                      ? 'DCAM TRACE'
                      : 'Security Monitoring';
                    return (
                      <tr key={l.id}>
                        <td>
                          <div className="font-medium text-[#F8FAFC]">{l.actor_username}</div>
                          <div className="text-[10px] font-mono text-[#94A3B8]">{l.actor_role}</div>
                        </td>
                        <td className="font-mono text-[#60A5FA]">{l.action}</td>
                        <td className="text-[#94A3B8]">{mod}</td>
                        <td className="font-mono text-[#F8FAFC]">
                          {l.resource_id || l.investigation_id || '—'}
                        </td>
                        <td className="font-mono text-[#94A3B8]">
                          {new Date(l.created_at).toLocaleString()}
                        </td>
                        <td className="font-mono text-[11px] text-[#94A3B8]">Session Token</td>
                        <td>
                          <StatusBadge
                            status={isBlocked ? 'error' : 'online'}
                            label={isBlocked ? 'Blocked' : 'Recorded'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={auditPage}
              pageSize={AUDIT_PAGE_SIZE}
              totalItems={filteredAuditLogs.length}
              onPageChange={setAuditPage}
            />
          </div>
        </>
      )}

      {/* SECTION: SYSTEM SETTINGS & HEALTH */}
      {section === 'settings' && (
        <>
          <PageHeader
            eyebrow="SECTION 03 · PLATFORM GOVERNANCE"
            title="System Settings & Platform Health"
            description="Backend diagnostics, SQLite status, Gemini integration state, AI pipeline defaults, and encrypted vault retention cleanup."
          />

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
            <div className="panel p-4 space-y-2">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Database Status</span>
                <Database className="w-4 h-4 text-[#10B981]" />
              </div>
              <div className="font-semibold text-[#F8FAFC]">
                {systemStatus?.database_engine?.toUpperCase() || 'SQLITE'}
              </div>
              <StatusBadge
                status={systemStatus?.database_connected ? 'connected' : 'error'}
                label={systemStatus?.database_connected ? 'Connected' : 'Error'}
              />
            </div>

            <div className="panel p-4 space-y-2">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Gemini AI Configuration</span>
                <Lock className="w-4 h-4 text-[#F59E0B]" />
              </div>
              <div className="font-semibold text-[#F8FAFC] truncate">
                {systemStatus?.gemini_status || 'Not Configured'}
              </div>
              <StatusBadge
                status={systemStatus?.gemini_configured ? 'connected' : 'idle'}
                label={systemStatus?.gemini_configured ? 'Key Present (Hidden)' : 'No API Key'}
              />
            </div>

            <div className="panel p-4 space-y-2">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Encrypted Vault &amp; Storage</span>
                <HardDrive className="w-4 h-4 text-[#60A5FA]" />
              </div>
              <div className="font-mono text-[#F8FAFC]">
                Retention: {systemStatus?.retention_days ?? 90} days
              </div>
              <StatusBadge
                status={systemStatus?.vault_dir_exists ? 'online' : 'error'}
                label={systemStatus?.vault_dir_exists ? 'Vault Mounted' : 'Missing'}
              />
            </div>

            <div className="panel p-4 space-y-2">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Backend Environment</span>
                <Server className="w-4 h-4 text-[#60A5FA]" />
              </div>
              <div className="font-semibold text-[#F8FAFC] uppercase">
                {systemStatus?.app_env || 'development'}
              </div>
              <StatusBadge status="live" label="FastAPI Running" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="panel p-5 space-y-4">
              <div className="flex items-center gap-2 border-b border-[#1E293B] pb-3">
                <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  Data Retention &amp; Vault Governance
                </h3>
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                Enforce retention policy across expired DCAM TRACE investigations and purge expired AES-256 vault artifacts past their retention deadline.
              </p>
              <button
                type="button"
                onClick={() => setConfirmPurge(true)}
                className="btn-danger-solid"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Purge Expired Investigations Now
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="panel p-5 space-y-4 text-xs">
              <div className="flex items-center gap-2 border-b border-[#1E293B] pb-3">
                <Sliders className="w-4 h-4 text-[#60A5FA]" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  Global AI Model &amp; Worker Configuration
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#94A3B8] mb-1">YOLO Model</label>
                  <input
                    type="text"
                    value={sysSettings.yolo_model}
                    onChange={(e) => setSysSettings({ ...sysSettings, yolo_model: e.target.value })}
                    className="input-dark text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Device</label>
                  <select
                    value={sysSettings.device}
                    onChange={(e) => setSysSettings({ ...sysSettings, device: e.target.value })}
                    className="input-dark text-xs"
                  >
                    <option value="auto">auto</option>
                    <option value="cuda">cuda</option>
                    <option value="cpu">cpu</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Confidence Threshold</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="0.95"
                    value={sysSettings.confidence_threshold}
                    onChange={(e) =>
                      setSysSettings({
                        ...sysSettings,
                        confidence_threshold: Number(e.target.value),
                      })
                    }
                    className="input-dark text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[#94A3B8] mb-1">Process FPS</label>
                  <input
                    type="number"
                    min="1"
                    max="30"
                    value={sysSettings.process_fps}
                    onChange={(e) =>
                      setSysSettings({ ...sysSettings, process_fps: Number(e.target.value) })
                    }
                    className="input-dark text-xs"
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary">
                Save Global Settings
              </button>
            </form>
          </div>
        </>
      )}

      {/* Edit User Modal */}
      {editUserTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="panel w-full max-w-md">
            <div className="panel-header">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Edit User — {editUserTarget.username}
              </h2>
              <button type="button" onClick={() => setEditUserTarget(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditUser} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Role</label>
                <select
                  value={editUserForm.role}
                  onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value })}
                  className="input-dark text-xs"
                >
                  <option value="security_operator">Security Operator</option>
                  <option value="authorized_investigator">Authorized Investigator</option>
                  <option value="system_administrator">System Administrator</option>
                </select>
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Full Name</label>
                <input
                  type="text"
                  value={editUserForm.full_name}
                  onChange={(e) => setEditUserForm({ ...editUserForm, full_name: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
              <div>
                <label className="block text-[#94A3B8] mb-1">Badge / Staff ID</label>
                <input
                  type="text"
                  value={editUserForm.badge_or_id}
                  onChange={(e) => setEditUserForm({ ...editUserForm, badge_or_id: e.target.value })}
                  className="input-dark text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button type="button" onClick={() => setEditUserTarget(null)} className="btn-secondary">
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

      {/* Reset Password Modal */}
      {resetPwdTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="panel w-full max-w-md">
            <div className="panel-header">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Reset Password — {resetPwdTarget.username}
              </h2>
              <button type="button" onClick={() => setResetPwdTarget(null)} className="text-[#94A3B8] hover:text-[#F8FAFC]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">New Password (minimum 6 characters)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPwdValue}
                  onChange={(e) => setResetPwdValue(e.target.value)}
                  placeholder="Enter new password"
                  className="input-dark text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#1E293B]">
                <button type="button" onClick={() => setResetPwdTarget(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Confirm Password Reset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleUserTarget)}
        title={toggleUserTarget?.is_active ? 'Deactivate User Account' : 'Activate User Account'}
        description={`Confirm ${toggleUserTarget?.is_active ? 'deactivating' : 'activating'} ${toggleUserTarget?.username}? Active JWT sessions will be revoked immediately.`}
        confirmLabel={toggleUserTarget?.is_active ? 'Deactivate' : 'Activate'}
        variant={toggleUserTarget?.is_active ? 'danger' : 'primary'}
        onConfirm={handleConfirmToggleActive}
        onCancel={() => setToggleUserTarget(null)}
      />

      <ConfirmDialog
        open={confirmPurge}
        title="Purge Expired Investigations"
        description="Execute retention cleanup and delete encrypted vault directories for expired investigations? Non-expired and demonstration cases remain intact."
        confirmLabel="Purge Expired Cases"
        onConfirm={handleRetentionCleanup}
        onCancel={() => setConfirmPurge(false)}
      />
    </div>
  );
}
