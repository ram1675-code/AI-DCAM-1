import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useWebSocket } from '../hooks/useWebSocket';
import { useAuth } from './AuthContext';

const AlertContext = createContext(null);

export function AlertProvider({ children }) {
  const { isAuthenticated, canAccessSecurity } = useAuth();
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [cameraTelemetry, setCameraTelemetry] = useState({});

  const handleMessage = useCallback((payload) => {
    if (!payload) return;

    if (payload.type === 'initial_state' && Array.isArray(payload.cameras)) {
      const next = {};
      for (const cam of payload.cameras) {
        if (cam?.camera_id) next[cam.camera_id] = cam;
      }
      setCameraTelemetry(next);
      return;
    }

    if (payload.type === 'monitoring_update' && payload.camera_id) {
      setCameraTelemetry((prev) => ({
        ...prev,
        [payload.camera_id]: payload,
      }));
      return;
    }

    if (payload.type === 'incident_alert' && payload.incident) {
      const alert = payload.incident;
      setLiveAlerts((prev) => [alert, ...prev.filter((a) => a.id !== alert.id)].slice(0, 50));
      setUnreadCount((c) => c + 1);
      if (alert.camera_id) {
        setCameraTelemetry((prev) => ({
          ...prev,
          [alert.camera_id]: {
            ...(prev[alert.camera_id] || {}),
            latest_incident: alert,
          },
        }));
      }
    }
  }, []);

  const { status: wsStatus } = useWebSocket('/ws/monitoring', {
    enabled: isAuthenticated && canAccessSecurity,
    autoReconnect: true,
    onMessage: handleMessage,
  });

  const markAllRead = useCallback(() => setUnreadCount(0), []);
  const dismissAlert = useCallback((id) => {
    setLiveAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const value = useMemo(
    () => ({
      liveAlerts,
      unreadCount,
      wsStatus,
      cameraTelemetry,
      markAllRead,
      dismissAlert,
    }),
    [liveAlerts, unreadCount, wsStatus, cameraTelemetry, markAllRead, dismissAlert]
  );

  return <AlertContext.Provider value={value}>{children}</AlertContext.Provider>;
}

export function useAlerts() {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error('useAlerts must be used inside AlertProvider');
  return ctx;
}
