import { Navigate, useLocation } from 'react-router-dom';
import { defaultHomeForRole, normalizeRole, useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, checking, user } = useAuth();
  const location = useLocation();

  if (checking) {
    return (
      <div className="min-h-screen bg-[#05080f] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <span className="w-4 h-4 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          Verifying session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(normalizeRole(user?.role))) {
    return <Navigate to={defaultHomeForRole(user?.role)} replace />;
  }

  return children;
}
