"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import {
  ADMIN_NOTIFICATION_RECEIVED_EVENT,
  useRealtimeNotifications,
} from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, formatDateTime } from "@/lib/format";
import { courseService, notificationService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminNotificationEventType,
  AdminNotificationItem,
  RealtimeNotificationPayload,
} from "@/types";
import { IconBell, IconClose } from "./AdminIcons";
import { useAdminToast } from "./AdminToast";
import { AdminBadge, AdminButton, AdminSelect, type AdminBadgeVariant } from "./AdminUI";

const EVENT_META: Record<
  AdminNotificationEventType,
  { label: string; badgeVariant: AdminBadgeVariant; avatarClass: string }
> = {
  ENROLLMENT_ACTIVATED: {
    label: "Đã mở khóa",
    badgeVariant: "indigo",
    avatarClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  ORDER_CREATED: {
    label: "Chờ thanh toán",
    badgeVariant: "amber",
    avatarClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  ORDER_PAID: {
    label: "Đã thanh toán",
    badgeVariant: "emerald",
    avatarClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  CERTIFICATE_ISSUED: {
    label: "Cấp chứng chỉ",
    badgeVariant: "amber",
    avatarClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  COURSE_ANNOUNCEMENT: {
    label: "Thông báo khóa",
    badgeVariant: "indigo",
    avatarClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  EXAM_REMINDER: {
    label: "Nhắc lịch thi",
    badgeVariant: "amber",
    avatarClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  SUPPORT_TICKET_CREATED: {
    label: "Phiếu hỗ trợ mới",
    badgeVariant: "amber",
    avatarClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  SUPPORT_TICKET_REPLIED: {
    label: "Phản hồi hỗ trợ",
    badgeVariant: "indigo",
    avatarClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  SUPPORT_TICKET_STATUS_UPDATED: {
    label: "Cập nhật hỗ trợ",
    badgeVariant: "emerald",
    avatarClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  DISCUSSION_POSTED: {
    label: "Câu hỏi thảo luận",
    badgeVariant: "indigo",
    avatarClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  DISCUSSION_REPLIED: {
    label: "Phản hồi thảo luận",
    badgeVariant: "indigo",
    avatarClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  REFUND_REQUESTED: {
    label: "Yêu cầu hoàn tiền",
    badgeVariant: "amber",
    avatarClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  REFUND_APPROVED: {
    label: "Đã duyệt hoàn tiền",
    badgeVariant: "emerald",
    avatarClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  REFUND_REJECTED: {
    label: "Từ chối hoàn tiền",
    badgeVariant: "rose",
    avatarClass: "bg-red-50 text-red-700 border-red-200",
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRelativeTimeVi(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Vừa xong";
  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return "Vừa xong";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} ngày trước`;
  return formatDateTime(isoDate);
}

export function AdminNotificationsBell() {
  const router = useRouter();
  const { isAuthenticated, isAdmin } = useAuth();
  const toast = useAdminToast();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellRinging, setBellRinging] = useState(false);

  const [unreadCount, setUnreadCount] = useState(0);
  const [previewItems, setPreviewItems] = useState<AdminNotificationItem[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);

  // Drawer state
  const [drawerItems, setDrawerItems] = useState<AdminNotificationItem[]>([]);
  const [drawerTotalCount, setDrawerTotalCount] = useState(0);
  const [loadingDrawer, setLoadingDrawer] = useState(false);
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<AdminNotificationEventType | "">("");
  const [readFilter, setReadFilter] = useState<"all" | "unread">("all");
  const [courseOptions, setCourseOptions] = useState<AdminCourseListItemResponse[]>([]);
  const coursesLoadedRef = useRef(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseBtnRef = useRef<HTMLButtonElement>(null);
  const seenRealtimeIdsRef = useRef<Set<string>>(new Set());
  const ringTimerRef = useRef<number | null>(null);
  const courseFilterRef = useRef(courseFilter);
  const typeFilterRef = useRef(typeFilter);

  useEffect(() => {
    courseFilterRef.current = courseFilter;
    typeFilterRef.current = typeFilter;
  }, [courseFilter, typeFilter]);

  useEffect(() => {
    return () => {
      if (ringTimerRef.current !== null) {
        window.clearTimeout(ringTimerRef.current);
      }
    };
  }, []);

  const handleRealtimeAdminNotification = useCallback(
    (payload: RealtimeNotificationPayload) => {
      if (!payload?.id) return;
      if (seenRealtimeIdsRef.current.has(payload.id)) return;
      seenRealtimeIdsRef.current.add(payload.id);

      const newItem: AdminNotificationItem = {
        ...payload,
        isRead: false,
      };

      setPreviewItems((prev) => {
        if (prev.some((x) => x.id === newItem.id)) return prev;
        return [newItem, ...prev].slice(0, 10);
      });

      const activeCourseFilter = courseFilterRef.current;
      const activeTypeFilter = typeFilterRef.current;
      const matchesCourse = !activeCourseFilter || String(newItem.courseId) === activeCourseFilter;
      const matchesType = !activeTypeFilter || newItem.type === activeTypeFilter;
      if (matchesCourse && matchesType) {
        setDrawerItems((prev) => {
          if (prev.some((x) => x.id === newItem.id)) return prev;
          return [newItem, ...prev];
        });
        setDrawerTotalCount((prev) => prev + 1);
      }

      setUnreadCount((prev) => prev + 1);

      setBellRinging(false);
      if (ringTimerRef.current !== null) {
        window.clearTimeout(ringTimerRef.current);
      }
      window.requestAnimationFrame(() => {
        setBellRinging(true);
        ringTimerRef.current = window.setTimeout(() => setBellRinging(false), 1000);
      });

      const toastVariant =
        payload.type === "ORDER_PAID" || payload.type === "ENROLLMENT_ACTIVATED"
          ? "success"
          : payload.type === "ORDER_CREATED"
            ? "warning"
            : "info";

      toast.pushToast({
        variant: toastVariant,
        title: payload.title,
        message: payload.description,
        actionLabel: payload.targetUrl ? "Xem ngay" : undefined,
        onAction: payload.targetUrl ? () => router.push(payload.targetUrl) : undefined,
        durationMs: 6500,
      });

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent<RealtimeNotificationPayload>(ADMIN_NOTIFICATION_RECEIVED_EVENT, {
            detail: payload,
          }),
        );
      }
    },
    [router, toast],
  );

  useRealtimeNotifications({
    enabled: isAuthenticated && isAdmin,
    onAdminNotification: handleRealtimeAdminNotification,
  });

  const fetchPreview = useCallback(async () => {
    try {
      const data = await notificationService.getAdminNotifications({ limit: 10 });
      setUnreadCount(data.unreadCount);
      setPreviewItems(data.items);
    } catch {
      // Fail-safe: không làm lỗi khung Admin Header nếu tạm mất kết nối
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  // Initial load & periodic refresh while page is active
  useEffect(() => {
    let cancelled = false;
    void notificationService
      .getAdminNotifications({ limit: 10 })
      .then((data) => {
        if (cancelled) return;
        setUnreadCount(data.unreadCount);
        setPreviewItems(data.items);
      })
      .catch(() => undefined);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchPreview();
      }
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [fetchPreview]);

  // Load courses & filtered list when drawer opens or filters change
  useEffect(() => {
    if (!drawerOpen) return;
    let cancelled = false;
    const parsedCourseId = courseFilter ? Number(courseFilter) : undefined;

    void notificationService
      .getAdminNotifications({
        limit: 60,
        courseId: parsedCourseId && Number.isFinite(parsedCourseId) ? parsedCourseId : undefined,
        type: typeFilter || undefined,
      })
      .then((data) => {
        if (cancelled) return;
        setUnreadCount(data.unreadCount);
        setDrawerTotalCount(data.totalCount);
        setDrawerItems(data.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingDrawer(false);
      });

    if (!coursesLoadedRef.current) {
      coursesLoadedRef.current = true;
      void courseService
        .getAdminCourses()
        .then((list) => {
          if (!cancelled) setCourseOptions(list);
        })
        .catch(() => {
          coursesLoadedRef.current = false;
        });
    }

    return () => {
      cancelled = true;
    };
  }, [drawerOpen, courseFilter, typeFilter]);

  // Outside click & Esc for Popover
  useEffect(() => {
    if (!popoverOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPopoverOpen(false);
        bellButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [popoverOpen]);

  // Esc & focus management for Slide-over Drawer
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => drawerCloseBtnRef.current?.focus(), 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDrawerOpen(false);
        bellButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  const handleMarkAllRead = async () => {
    if (markingRead) return;
    setMarkingRead(true);
    try {
      await notificationService.markAdminNotificationsRead();
      setUnreadCount(0);
      setPreviewItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setDrawerItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
    } catch {
      // ignore
    } finally {
      setMarkingRead(false);
    }
  };

  const handleNotificationClick = async (item: AdminNotificationItem) => {
    if (!item.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setPreviewItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)),
      );
      setDrawerItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)),
      );
      void notificationService
        .markAdminNotificationsRead({ notificationId: item.id })
        .catch(() => undefined);
    }

    setPopoverOpen(false);
    setDrawerOpen(false);
    router.push(item.targetUrl);
  };

  const openFullDrawer = () => {
    setPopoverOpen(false);
    setLoadingDrawer(true);
    setDrawerOpen(true);
  };

  const handleTogglePopover = () => {
    setPopoverOpen((prev) => {
      const next = !prev;
      if (next) {
        setLoadingPreview(true);
        void fetchPreview();
      }
      return next;
    });
  };

  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);
  const visiblePreviewItems =
    readFilter === "unread" ? previewItems.filter((x) => !x.isRead) : previewItems;
  const visibleDrawerItems =
    readFilter === "unread" ? drawerItems.filter((x) => !x.isRead) : drawerItems;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={bellButtonRef}
        type="button"
        aria-label={
          unreadCount > 0
            ? `Thông báo đăng ký mới (${unreadCount} chưa đọc)`
            : "Thông báo đăng ký mới"
        }
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
        onClick={handleTogglePopover}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
          popoverOpen || drawerOpen
            ? "border-blue-700/40 bg-blue-50/90 text-blue-700"
            : "border-white/80 bg-white/45 text-slate-700 hover:bg-white/80 hover:text-slate-900"
        }`}
      >
        <IconBell className={`h-4 w-4 ${bellRinging ? "animate-bell-ring text-blue-700" : ""}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-white tabular-nums">
            {badgeLabel}
          </span>
        )}
      </button>

      {/* Dropdown Popover */}
      {popoverOpen && (
        <div
          role="dialog"
          aria-label="Thông báo đăng ký"
          className="liquid-glass-elevated fixed inset-x-3 top-16 z-50 overflow-hidden rounded-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[420px]"
        >
          <div className="border-b border-slate-200/80 px-4 pt-3 pb-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-heading truncate whitespace-nowrap text-sm font-semibold text-slate-900">
                  Thông báo
                </span>
                {unreadCount > 0 && (
                  <span className="shrink-0 whitespace-nowrap rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums">
                    {unreadCount} chưa đọc
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={unreadCount === 0 || markingRead}
                title="Đánh dấu tất cả thông báo là đã đọc"
                onClick={() => void handleMarkAllRead()}
                className="shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
              >
                Đánh dấu tất cả đã đọc
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Lọc trạng thái đọc thông báo"
              className="mt-2.5 flex items-center gap-1.5"
            >
              {(
                [
                  { key: "all", label: "Tất cả" },
                  { key: "unread", label: `Chưa đọc${unreadCount > 0 ? ` (${unreadCount})` : ""}` },
                ] as const
              ).map((tab) => {
                const active = readFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setReadFilter(tab.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      active
                        ? "bg-blue-50 text-blue-700"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-h-[380px] divide-y divide-slate-200/70 overflow-y-auto">
            {loadingPreview && previewItems.length === 0 ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-slate-200/80" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200/80" />
                      <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visiblePreviewItems.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  {readFilter === "unread"
                    ? "Bạn đã đọc hết tất cả thông báo"
                    : "Chưa có thông báo đăng ký nào"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {readFilter === "unread"
                    ? "Chuyển sang mục Tất cả để xem lại lịch sử thông báo đã đọc."
                    : "Khi có học viên tạo đơn hoặc kích hoạt khóa học, thông báo sẽ xuất hiện ngay tại đây."}
                </p>
              </div>
            ) : (
              visiblePreviewItems.map((item) => {
                const meta = EVENT_META[item.type] ?? EVENT_META.ENROLLMENT_ACTIVATED;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleNotificationClick(item)}
                    className={`flex w-full items-start gap-3 border-l-[3px] px-4 py-3 text-left transition-colors hover:bg-slate-50/90 focus-visible:bg-blue-50/60 focus-visible:outline-none ${
                      !item.isRead
                        ? "border-l-blue-700 bg-blue-50/55"
                        : "border-l-transparent bg-transparent"
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-opacity ${
                        meta.avatarClass
                      } ${item.isRead ? "opacity-70" : ""}`}
                    >
                      {getInitials(item.studentName)}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            !item.isRead
                              ? "font-bold text-slate-900"
                              : "font-medium text-slate-600"
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.isRead ? (
                          <span
                            aria-label="Chưa đọc"
                            title="Chưa đọc"
                            className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-700 ring-2 ring-blue-100"
                          />
                        ) : (
                          <span className="shrink-0 text-[10px] font-medium text-slate-400">
                            Đã đọc
                          </span>
                        )}
                      </div>
                      <p
                        className={`line-clamp-2 text-xs leading-relaxed ${
                          !item.isRead ? "text-slate-700" : "text-slate-500"
                        }`}
                      >
                        {item.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <AdminBadge variant={meta.badgeVariant}>{meta.label}</AdminBadge>
                        <span className="max-w-[190px] truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {item.courseTitle}
                        </span>
                        <span className="ml-auto text-[11px] text-slate-500 tabular-nums">
                          {formatRelativeTimeVi(item.createdAt)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-slate-200/80 bg-slate-50/80 px-4 py-2.5">
            <button
              type="button"
              onClick={openFullDrawer}
              className="flex h-9 w-full items-center justify-center rounded-md text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Xem tất cả thông báo đăng ký
            </button>
          </div>
        </div>
      )}

      {/* Slide-over Drawer (Portal) */}
      {drawerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px]"
              aria-hidden="true"
              onClick={() => {
                setDrawerOpen(false);
                bellButtonRef.current?.focus();
              }}
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Tất cả thông báo đăng ký"
              className="liquid-glass-elevated relative z-10 flex h-dvh w-full max-w-md flex-col border-l border-slate-200/90"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
                <div className="min-w-0">
                  <h2 className="font-heading text-base font-semibold text-slate-900">
                    Tất cả thông báo đăng ký
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    {unreadCount > 0
                      ? `${unreadCount} chưa đọc · ${drawerTotalCount} sự kiện khớp bộ lọc`
                      : `Tất cả đã đọc · ${drawerTotalCount} sự kiện khớp bộ lọc`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    disabled={unreadCount === 0 || markingRead}
                    loading={markingRead}
                    className="whitespace-nowrap"
                    onClick={() => void handleMarkAllRead()}
                  >
                    Đánh dấu đã đọc
                  </AdminButton>
                  <button
                    ref={drawerCloseBtnRef}
                    type="button"
                    aria-label="Đóng bảng thông báo"
                    onClick={() => {
                      setDrawerOpen(false);
                      bellButtonRef.current?.focus();
                    }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    <IconClose className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Drawer Filters */}
              <div className="space-y-2.5 border-b border-slate-200/80 bg-slate-50/70 px-5 py-3.5">
                <div
                  role="tablist"
                  aria-label="Lọc trạng thái đọc trong ngăn kéo thông báo"
                  className="flex items-center gap-1.5"
                >
                  {(
                    [
                      { key: "all", label: `Tất cả (${drawerItems.length})` },
                      {
                        key: "unread",
                        label: `Chưa đọc (${drawerItems.filter((x) => !x.isRead).length})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = readFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setReadFilter(tab.key)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                          active
                            ? "bg-blue-700 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="notif-drawer-course"
                      className="mb-1 block text-[11px] font-semibold text-slate-700"
                    >
                      Lọc theo khóa học
                    </label>
                    <AdminSelect
                      id="notif-drawer-course"
                      value={courseFilter}
                      onChange={(e) => {
                        setLoadingDrawer(true);
                        setCourseFilter(e.target.value);
                      }}
                      triggerClassName="text-xs font-medium"
                    >
                      <option value="">Tất cả khóa học</option>
                      {courseOptions.map((c) => (
                        <option key={c.courseId} value={String(c.courseId)}>
                          {c.title}
                        </option>
                      ))}
                    </AdminSelect>
                  </div>

                  <div>
                    <label
                      htmlFor="notif-drawer-type"
                      className="mb-1 block text-[11px] font-semibold text-slate-700"
                    >
                      Loại sự kiện
                    </label>
                    <AdminSelect
                      id="notif-drawer-type"
                      value={typeFilter}
                      onChange={(e) => {
                        setLoadingDrawer(true);
                        setTypeFilter(e.target.value as AdminNotificationEventType | "");
                      }}
                      triggerClassName="text-xs font-medium"
                    >
                      <option value="">Tất cả sự kiện</option>
                      <option value="ENROLLMENT_ACTIVATED">Đã mở khóa</option>
                      <option value="ORDER_CREATED">Chờ thanh toán</option>
                      <option value="ORDER_PAID">Đã thanh toán</option>
                      <option value="CERTIFICATE_ISSUED">Cấp chứng chỉ</option>
                      <option value="SUPPORT_TICKET_CREATED">Phiếu hỗ trợ mới</option>
                    </AdminSelect>
                  </div>
                </div>
              </div>

              {/* Drawer List */}
              <div className="flex-1 divide-y divide-slate-200/70 overflow-y-auto">
                {loadingDrawer ? (
                  <div className="space-y-3 p-5">
                    {[1, 2, 3, 4, 5].map((idx) => (
                      <div key={idx} className="flex items-start gap-3">
                        <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-slate-200/80" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 w-4/5 animate-pulse rounded bg-slate-200/80" />
                          <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : visibleDrawerItems.length === 0 ? (
                  <div className="px-5 py-12 text-center">
                    <p className="text-sm font-semibold text-slate-900">
                      {readFilter === "unread"
                        ? "Không còn thông báo chưa đọc"
                        : "Không có thông báo nào phù hợp"}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {readFilter === "unread"
                        ? "Chuyển sang Tất cả để xem lại lịch sử thông báo đã đọc."
                        : "Thử thay đổi bộ lọc khóa học hoặc loại sự kiện để xem thêm."}
                    </p>
                    {(courseFilter || typeFilter || readFilter === "unread") && (
                      <div className="mt-4">
                        <AdminButton
                          type="button"
                          variant="secondary"
                          size="xs"
                          onClick={() => {
                            setCourseFilter("");
                            setTypeFilter("");
                            setReadFilter("all");
                          }}
                        >
                          Xóa bộ lọc
                        </AdminButton>
                      </div>
                    )}
                  </div>
                ) : (
                  visibleDrawerItems.map((item) => {
                    const meta = EVENT_META[item.type] ?? EVENT_META.ENROLLMENT_ACTIVATED;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleNotificationClick(item)}
                        className={`flex w-full items-start gap-3 border-l-[3px] px-5 py-3.5 text-left transition-colors hover:bg-slate-50/90 focus-visible:bg-blue-50/60 focus-visible:outline-none ${
                          !item.isRead
                            ? "border-l-blue-700 bg-blue-50/55"
                            : "border-l-transparent bg-transparent"
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-opacity ${
                            meta.avatarClass
                          } ${item.isRead ? "opacity-70" : ""}`}
                        >
                          {getInitials(item.studentName)}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-xs leading-snug ${
                                !item.isRead
                                  ? "font-bold text-slate-900"
                                  : "font-medium text-slate-600"
                              }`}
                            >
                              {item.title}
                            </p>
                            {!item.isRead ? (
                              <span
                                aria-label="Chưa đọc"
                                title="Chưa đọc"
                                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-blue-700 ring-2 ring-blue-100"
                              />
                            ) : (
                              <span className="shrink-0 text-[10px] font-medium text-slate-400">
                                Đã đọc
                              </span>
                            )}
                          </div>

                          <p
                            className={`text-xs leading-relaxed ${
                              !item.isRead ? "text-slate-700" : "text-slate-500"
                            }`}
                          >
                            {item.description}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <AdminBadge variant={meta.badgeVariant}>{meta.label}</AdminBadge>
                            <span className="max-w-[200px] truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700">
                              {item.courseTitle}
                            </span>
                            {item.amount !== null && item.amount !== undefined && (
                              <span className="font-semibold text-slate-700 tabular-nums">
                                {item.amount <= 0 ? "Miễn phí" : formatCurrencyVnd(item.amount)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                            <span className="truncate">{item.studentEmail}</span>
                            <span className="shrink-0 pl-2">
                              {formatRelativeTimeVi(item.createdAt)} · {formatDateTime(item.createdAt)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </div>
  );
}
