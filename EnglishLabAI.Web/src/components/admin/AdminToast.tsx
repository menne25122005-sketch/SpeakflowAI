"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { IconAlertTriangle, IconCheck, IconClose } from "./AdminIcons";

export type AdminToastVariant = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: number;
  variant: AdminToastVariant;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface AdminToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const AdminToastContext = createContext<AdminToastContextValue | undefined>(undefined);

let nextToastId = 1;

const TOAST_STYLES: Record<
  AdminToastVariant,
  { container: string; iconBg: string; titleColor: string }
> = {
  success: {
    container: "border-emerald-200 bg-white/95 text-slate-900",
    iconBg: "bg-emerald-50 text-emerald-600",
    titleColor: "text-emerald-800",
  },
  error: {
    container: "border-red-200 bg-white/95 text-slate-900",
    iconBg: "bg-red-50 text-red-600",
    titleColor: "text-red-800",
  },
  warning: {
    container: "border-amber-200 bg-white/95 text-slate-900",
    iconBg: "bg-amber-100 text-amber-800",
    titleColor: "text-amber-800",
  },
  info: {
    container: "border-blue-200 bg-white/95 text-slate-900",
    iconBg: "bg-blue-50 text-blue-700",
    titleColor: "text-blue-800",
  },
};

export function AdminToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, toast.durationMs ?? 4500);
    },
    [],
  );

  const value = useMemo<AdminToastContextValue>(
    () => ({
      pushToast,
      success: (message, title) => pushToast({ variant: "success", message, title }),
      error: (message, title) => pushToast({ variant: "error", message, title }),
      warning: (message, title) => pushToast({ variant: "warning", message, title }),
      info: (message, title) => pushToast({ variant: "info", message, title }),
    }),
    [pushToast],
  );

  return (
    <AdminToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col gap-2.5 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[380px]"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role="status"
              className={`liquid-glass-elevated pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 transition-all ${style.container}`}
            >
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${style.iconBg}`}
              >
                {t.variant === "success" ? (
                  <IconCheck className="h-4 w-4" />
                ) : (
                  <IconAlertTriangle className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1 text-xs leading-relaxed">
                {t.title && <p className={`font-semibold ${style.titleColor}`}>{t.title}</p>}
                <p className="text-slate-700">{t.message}</p>
                {t.actionLabel && t.onAction && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        dismiss(t.id);
                        t.onAction?.();
                      }}
                      className="inline-flex h-7 items-center rounded-md bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      {t.actionLabel}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Đóng thông báo"
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                <IconClose className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </AdminToastContext.Provider>
  );
}

export function useAdminToast(): AdminToastContextValue {
  const ctx = useContext(AdminToastContext);
  if (!ctx) {
    throw new Error("useAdminToast phải được sử dụng bên trong AdminToastProvider.");
  }
  return ctx;
}
