import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext(null);

export const ROLES = {
  OPERATOR: 'security_operator',
  INVESTIGATOR: 'authorized_investigator',
  ADMIN: 'system_administrator',
};

export function normalizeRole(rawRole) {
  const r = String(rawRole || '').trim().toLowerCase();
  if (r === 'admin' || r === 'administrator' || r === 'system_administrator') {
    return ROLES.ADMIN;
  }
  if (r === 'operator' || r === 'security_operator') {
    return ROLES.OPERATOR;
  }
  if (r === 'investigator' || r === 'authorized_investigator') {
    return ROLES.INVESTIGATOR;
  }
  return r;
}

export function defaultHomeForRole(role) {
  if (normalizeRole(role) === ROLES.INVESTIGATOR) {
    return '/trace/dashboard';
  }
  return '/dashboard';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('aidcam_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('aidcam_token'));
  const [checking, setChecking] = useState(Boolean(localStorage.getItem('aidcam_token')));

  useEffect(() => {
    let active = true;
    async function verifySession() {
      if (!token) {
        setChecking(false);
        return;
      }
      try {
        const res = await authApi.me();
        if (active) {
          setUser(res.data);
          localStorage.setItem('aidcam_user', JSON.stringify(res.data));
        }
      } catch {
        if (active) {
          localStorage.removeItem('aidcam_token');
          localStorage.removeItem('aidcam_user');
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [token]);

  const login = async (username, password) => {
    try {
      const res = await authApi.login({ username, password, portal: 'unified' });
      const { access_token, user: userData } = res.data;
      localStorage.setItem('aidcam_token', access_token);
      localStorage.setItem('aidcam_user', JSON.stringify(userData));
      setToken(access_token);
      setUser(userData);
      return { ok: true, user: userData };
    } catch (err) {
      const status = err.response?.status;
      if (!err.response || status >= 500) {
        return {
          ok: false,
          error: 'Backend server unavailable. Ensure the FastAPI server is running on port 8000.',
        };
      }
      return {
        ok: false,
        error: err.response?.data?.detail || 'Invalid username or password.',
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('aidcam_token');
    localStorage.removeItem('aidcam_user');
    localStorage.removeItem('aidcam_portal');
    setToken(null);
    setUser(null);
  };

  const value = useMemo(() => {
    const role = normalizeRole(user?.role);
    return {
      user,
      token,
      checking,
      isAuthenticated: Boolean(user && token),
      canAccessSecurity: role === ROLES.OPERATOR || role === ROLES.ADMIN,
      canAccessTrace: role === ROLES.INVESTIGATOR || role === ROLES.ADMIN,
      isAdmin: role === ROLES.ADMIN,
      login,
      logout,
    };
  }, [user, token, checking]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
