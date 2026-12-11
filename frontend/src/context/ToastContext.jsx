import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success:
    'border-emerald-500/40 bg-white/95 dark:bg-[#140C1C]/95 text-slate-900 dark:text-white shadow-emerald-500/10',
  info:
    'border-amber-500/40 dark:border-[#D9F94C]/40 bg-white/95 dark:bg-[#140C1C]/95 text-slate-900 dark:text-white shadow-[#D9F94C]/10',
  error:
    'border-rose-500/40 bg-white/95 dark:bg-[#140C1C]/95 text-slate-900 dark:text-white shadow-rose-500/10',
};

const ICON_BY_VARIANT = {
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
};

const ICON_COLOR = {
  success: 'text-emerald-500',
  info: 'text-amber-500 dark:text-[#D9F94C]',
  error: 'text-rose-500',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (title, description = '', variant = 'success', durationMs = 3600) => {
      const id = ++idRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      if (durationMs > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, durationMs);
      }
      return id;
    },
    []
  );

  const value = {
    show,
    success: (title, description) => show(title, description, 'success'),
    info: (title, description) => show(title, description, 'info'),
    error: (title, description) => show(title, description, 'error', 4800),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Bottom-right Slide-In Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none no-print"
      >
        {toasts.map((toast) => {
          const Icon = ICON_BY_VARIANT[toast.variant] || CheckCircle2;
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-2xl border backdrop-blur-md shadow-2xl px-4 py-3.5 flex items-start gap-3 animate-fade-up ${
                VARIANT_STYLES[toast.variant] || VARIANT_STYLES.success
              }`}
            >
              <Icon
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  ICON_COLOR[toast.variant] || ICON_COLOR.success
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
                aria-label="Close notification"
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
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
