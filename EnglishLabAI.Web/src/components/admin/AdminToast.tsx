"use client";

import { useMemo, type ReactNode } from "react";
import { useToast, type ToastVariant } from "@/contexts/ToastContext";

export type AdminToastVariant = ToastVariant;

interface AdminToastPayload {
  variant: AdminToastVariant;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface AdminToastContextValue {
  pushToast: (toast: AdminToastPayload) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

/**
 * Hợp nhất với hệ thống Toast toàn cục (ToastProvider ở src/app/layout.tsx)
 * để toàn bộ khu vực Admin và Học viên dùng chung 1 ToastContainer nổi góc trên bên phải.
 */
export function AdminToastProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useAdminToast(): AdminToastContextValue {
  const toast = useToast();

  return useMemo<AdminToastContextValue>(
    () => ({
      pushToast: (item) => {
        toast.pushToast({
          variant: item.variant,
          title: item.title,
          message: item.message,
          actionLabel: item.actionLabel,
          onAction: item.onAction,
          duration: item.durationMs,
        });
      },
      success: (message, title) => {
        toast.success(message, title);
      },
      error: (message, title) => {
        toast.error(message, title);
      },
      warning: (message, title) => {
        toast.warning(message, title);
      },
      info: (message, title) => {
        toast.info(message, title);
      },
    }),
    [toast],
  );
}
