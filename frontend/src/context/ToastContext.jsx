import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

const ToastContext = createContext(null);

const TONE_MAP = {
  success: {
    box: 'border-[#10B981]/40 bg-[#101827] text-[#F8FAFC]',
    icon: CheckCircle2,
    iconColor: 'text-[#10B981]',
  },
  error: {
    box: 'border-[#EF4444]/40 bg-[#101827] text-[#F8FAFC]',
    icon: AlertCircle,
    iconColor: 'text-[#EF4444]',
  },
  warning: {
    box: 'border-[#F59E0B]/40 bg-[#101827] text-[#F8FAFC]',
    icon: AlertTriangle,
    iconColor: 'text-[#F59E0B]',
  },
  info: {
    box: 'border-[#2563EB]/40 bg-[#101827] text-[#F8FAFC]',
    icon: Info,
    iconColor: 'text-[#60A5FA]',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (payload) => {
      const normalized =
        typeof payload === 'string'
          ? { type: 'info', title: 'Notification', message: payload }
          : payload;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item = {
        id,
        type: normalized.type || 'info',
        title: normalized.title || '',
        message: normalized.message || '',
      };
      setToasts((prev) => [item, ...prev].slice(0, 5));
      window.setTimeout(() => {
        dismissToast(id);
      }, normalized.duration || 4500);
    },
    [dismissToast]
  );

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const cfg = TONE_MAP[t.type] || TONE_MAP.info;
          const Icon = cfg.icon;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border p-3.5 shadow-xl shadow-black/60 flex items-start gap-3 ${cfg.box}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.iconColor}`} />
              <div className="min-w-0 flex-1 text-xs">
                {t.title && <div className="font-semibold text-[#F8FAFC]">{t.title}</div>}
                {t.message && <div className="text-[#94A3B8] mt-0.5 leading-relaxed">{t.message}</div>}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#94A3B8] hover:text-[#F8FAFC] shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
