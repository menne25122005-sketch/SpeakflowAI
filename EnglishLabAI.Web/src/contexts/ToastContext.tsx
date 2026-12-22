"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ToastContainer } from "@/components/ui/ToastContainer";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastOptions {
  title?: string;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  title?: string;
  duration: number;
  actionLabel?: string;
  onAction?: () => void;
  exiting?: boolean;
}

export interface PushToastInput {
  variant: ToastVariant;
  message: string;
  title?: string;
  duration?: number;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  pushToast: (input: PushToastInput) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
  success: (message: string, titleOrOptions?: string | ToastOptions) => string;
  error: (message: string, titleOrOptions?: string | ToastOptions) => string;
  warning: (message: string, titleOrOptions?: string | ToastOptions) => string;
  info: (message: string, titleOrOptions?: string | ToastOptions) => string;
}

const DEFAULT_DURATION_MS = 4000;
const MAX_VISIBLE_TOASTS = 4;
const EXIT_ANIMATION_MS = 180;

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

function resolveOptions(titleOrOptions?: string | ToastOptions): ToastOptions {
  if (!titleOrOptions) return {};
  if (typeof titleOrOptions === "string") {
    return { title: titleOrOptions };
  }
  return titleOrOptions;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seqRef = useRef(1);

  const removeNow = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      setToasts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, exiting: true } : item)),
      );
      window.setTimeout(() => {
        removeNow(id);
      }, EXIT_ANIMATION_MS);
    },
    [removeNow],
  );

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  const pushToast = useCallback((input: PushToastInput): string => {
    const id = `toast-${Date.now()}-${seqRef.current++}`;
    const duration = Math.max(1200, input.duration ?? input.durationMs ?? DEFAULT_DURATION_MS);

    const newItem: ToastItem = {
      id,
      variant: input.variant,
      message: input.message,
      title: input.title,
      duration,
      actionLabel: input.actionLabel,
      onAction: input.onAction,
      exiting: false,
    };

    setToasts((prev) => {
      const active = prev.filter((t) => !t.exiting);
      const trimmed = active.slice(-(MAX_VISIBLE_TOASTS - 1));
      return [...trimmed, newItem];
    });

    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      pushToast,
      dismiss,
      dismissAll,
      success: (message, titleOrOptions) => {
        const opts = resolveOptions(titleOrOptions);
        return pushToast({ variant: "success", message, ...opts });
      },
      error: (message, titleOrOptions) => {
        const opts = resolveOptions(titleOrOptions);
        return pushToast({ variant: "error", message, ...opts });
      },
      warning: (message, titleOrOptions) => {
        const opts = resolveOptions(titleOrOptions);
        return pushToast({ variant: "warning", message, ...opts });
      },
      info: (message, titleOrOptions) => {
        const opts = resolveOptions(titleOrOptions);
        return pushToast({ variant: "info", message, ...opts });
      },
    }),
    [toasts, pushToast, dismiss, dismissAll],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast phải được sử dụng bên trong ToastProvider.");
  }
  return ctx;
}
