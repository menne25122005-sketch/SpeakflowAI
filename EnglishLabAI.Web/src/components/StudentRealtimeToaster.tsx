"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import {
  USER_NOTIFICATION_RECEIVED_EVENT,
  useRealtimeNotifications,
} from "@/hooks/useRealtimeNotifications";
import type { AdminNotificationEventType, RealtimeNotificationPayload } from "@/types";

interface StudentToastItem {
  key: string;
  payload: RealtimeNotificationPayload;
}

const ACCENT_BORDER_CLASS: Record<AdminNotificationEventType, string> = {
  ENROLLMENT_ACTIVATED: "border-l-emerald-500",
  ORDER_PAID: "border-l-emerald-500",
  ORDER_CREATED: "border-l-amber-700",
  CERTIFICATE_ISSUED: "border-l-amber-700",
  COURSE_ANNOUNCEMENT: "border-l-blue-700",
  EXAM_REMINDER: "border-l-amber-700",
  SUPPORT_TICKET_CREATED: "border-l-blue-700",
  SUPPORT_TICKET_REPLIED: "border-l-blue-700",
  SUPPORT_TICKET_STATUS_UPDATED: "border-l-emerald-500",
  DISCUSSION_POSTED: "border-l-blue-700",
  DISCUSSION_REPLIED: "border-l-blue-700",
  REFUND_REQUESTED: "border-l-amber-700",
  REFUND_APPROVED: "border-l-emerald-500",
  REFUND_REJECTED: "border-l-red-600",
};

const TAG_LABEL: Record<AdminNotificationEventType, { text: string; className: string }> = {
  ENROLLMENT_ACTIVATED: {
    text: "Mở khóa học",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  ORDER_PAID: {
    text: "Thanh toán thành công",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  ORDER_CREATED: {
    text: "Đơn hàng",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  CERTIFICATE_ISSUED: {
    text: "Chứng chỉ mới",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  COURSE_ANNOUNCEMENT: {
    text: "Thông báo khóa học",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  EXAM_REMINDER: {
    text: "Nhắc lịch thi",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  SUPPORT_TICKET_CREATED: {
    text: "Hỗ trợ",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  SUPPORT_TICKET_REPLIED: {
    text: "Phản hồi hỗ trợ",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  SUPPORT_TICKET_STATUS_UPDATED: {
    text: "Cập nhật phiếu hỗ trợ",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  DISCUSSION_POSTED: {
    text: "Thảo luận mới",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  DISCUSSION_REPLIED: {
    text: "Phản hồi thảo luận",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  REFUND_REQUESTED: {
    text: "Yêu cầu hoàn tiền",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  REFUND_APPROVED: {
    text: "Đã duyệt hoàn tiền",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  REFUND_REJECTED: {
    text: "Từ chối hoàn tiền",
    className: "bg-red-50 text-red-700 border-red-200",
  },
};

export function StudentRealtimeToaster() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [items, setItems] = useState<StudentToastItem[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const dismiss = useCallback((key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const handleUserNotification = useCallback((payload: RealtimeNotificationPayload) => {
    if (!payload?.id) return;
    if (seenIdsRef.current.has(payload.id)) return;
    seenIdsRef.current.add(payload.id);

    const key = `${payload.id}-${Date.now()}`;
    setItems((prev) => [...prev.slice(-2), { key, payload }]);

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<RealtimeNotificationPayload>(USER_NOTIFICATION_RECEIVED_EVENT, {
          detail: payload,
        }),
      );
      window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.key !== key));
      }, 7500);
    }
  }, []);

  useRealtimeNotifications({
    enabled: !isLoading && isAuthenticated,
    onUserNotification: handleUserNotification,
  });

  useEffect(() => {
    if (items.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setItems([]);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [items.length]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-4 bottom-20 z-[70] flex flex-col gap-2.5 sm:inset-x-auto sm:right-6 sm:bottom-22 sm:w-[380px] print:hidden"
    >
      {items.map(({ key, payload }) => {
        const borderAccent = ACCENT_BORDER_CLASS[payload.type] ?? "border-l-blue-700";
        const tag = TAG_LABEL[payload.type] ?? TAG_LABEL.COURSE_ANNOUNCEMENT;

        return (
          <div
            key={key}
            role="status"
            className={`liquid-glass-elevated pointer-events-auto rounded-lg border border-slate-200/90 border-l-4 p-4 ${borderAccent}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <span
                  className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase ${tag.className}`}
                >
                  {tag.text}
                </span>
                <p className="font-heading text-sm font-semibold text-slate-900">
                  {payload.title}
                </p>
                <p className="text-xs leading-relaxed text-slate-700">{payload.description}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(key)}
                aria-label="Đóng thông báo"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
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

            {payload.targetUrl && (
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => dismiss(key)}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismiss(key);
                    router.push(payload.targetUrl);
                  }}
                  className="inline-flex h-8 items-center rounded-md bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Xem ngay
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
