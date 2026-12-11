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
    container: "border-emerald-200 bg-white text-slate-800",
    iconBg: "bg-emerald-100 text-emerald-700",
    titleColor: "text-emerald-900",
  },
  error: {
    container: "border-rose-200 bg-white text-slate-800",
    iconBg: "bg-rose-100 text-rose-700",
    titleColor: "text-rose-900",
  },
  warning: {
    container: "border-amber-200 bg-white text-slate-800",
    iconBg: "bg-amber-100 text-amber-700",
    titleColor: "text-amber-900",
  },
  info: {
    container: "border-indigo-200 bg-white text-slate-800",
    iconBg: "bg-indigo-100 text-indigo-700",
    titleColor: "text-indigo-900",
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
      }, 4500);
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
        className="pointer-events-none fixed right-4 bottom-4 z-[70] flex w-full max-w-sm flex-col gap-2.5 sm:right-6 sm:bottom-6"
      >
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ring-1 ring-slate-900/5 transition-all ${style.container}`}
            >
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${style.iconBg}`}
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
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Đóng thông báo"
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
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
