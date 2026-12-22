"use client";

import { useEffect, useRef, useState } from "react";
import type { ToastItem, ToastVariant } from "@/contexts/ToastContext";

interface ToastStyleConfig {
  borderAccent: string;
  iconColor: string;
  titleColor: string;
  progressColor: string;
}

const TOAST_VARIANT_STYLES: Record<ToastVariant, ToastStyleConfig> = {
  success: {
    borderAccent: "border-l-emerald-500",
    iconColor: "text-emerald-600",
    titleColor: "text-slate-900",
    progressColor: "bg-emerald-500",
  },
  error: {
    borderAccent: "border-l-red-600",
    iconColor: "text-red-600",
    titleColor: "text-slate-900",
    progressColor: "bg-red-600",
  },
  warning: {
    borderAccent: "border-l-amber-700",
    iconColor: "text-amber-700",
    titleColor: "text-slate-900",
    progressColor: "bg-amber-700",
  },
  info: {
    borderAccent: "border-l-blue-700",
    iconColor: "text-blue-700",
    titleColor: "text-slate-900",
    progressColor: "bg-blue-700",
  },
};

function ToastStatusIcon({ variant, className }: { variant: ToastVariant; className?: string }) {
  if (variant === "success") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="m8.5 12.5 2.4 2.4 4.8-5.2" />
      </svg>
    );
  }

  if (variant === "error") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 8v4.5" />
        <circle cx="12" cy="16" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (variant === "warning") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      >
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        <path d="M12 9v4" />
        <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v5" />
      <circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef<number>(item.duration);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    if (item.exiting || paused) return;

    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, Math.max(0, remainingRef.current));

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [item.id, item.exiting, paused, onDismiss]);

  const style = TOAST_VARIANT_STYLES[item.variant];

  return (
    <div
      role={item.variant === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`liquid-glass-elevated pointer-events-auto relative overflow-hidden rounded-lg border border-slate-200/95 border-l-4 ${style.borderAccent} ${
        item.exiting ? "animate-toast-exit" : "animate-toast-enter"
      }`}
    >
      <div className="flex items-start gap-3 px-3.5 py-3">
        <ToastStatusIcon
          variant={item.variant}
          className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`}
        />

        <div className="min-w-0 flex-1 text-[13.5px] leading-snug">
          {item.title && (
            <p className={`font-heading text-[13px] font-semibold ${style.titleColor}`}>
              {item.title}
            </p>
          )}
          <p className={`${item.title ? "mt-0.5 text-xs" : "text-[13px] font-medium"} text-slate-700`}>
            {item.message}
          </p>

          {item.actionLabel && item.onAction && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => {
                  onDismiss(item.id);
                  item.onAction?.();
                }}
                className="inline-flex h-7 items-center rounded-md bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                {item.actionLabel}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label="Đóng thông báo"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-3.5 w-3.5"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
          </svg>
        </button>
      </div>

      {/* Thanh tiến độ mảnh dưới đáy đồng bộ tạm dừng khi hover */}
      <div className="h-[3px] w-full bg-slate-100" aria-hidden="true">
        <div
          className={`animate-toast-progress h-full w-full ${style.progressColor}`}
          style={{
            animationDuration: `${item.duration}ms`,
            animationPlayState: paused || item.exiting ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    if (toasts.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        const newest = [...toasts].reverse().find((t) => !t.exiting);
        if (newest) {
          onDismiss(newest.id);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toasts, onDismiss]);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed top-4 right-4 left-4 z-[9999] flex flex-col gap-2.5 sm:top-5 sm:right-5 sm:left-auto sm:w-[360px] sm:max-w-[calc(100vw-2rem)] print:hidden"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
