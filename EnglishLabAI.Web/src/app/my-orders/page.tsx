"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useToast } from "@/contexts/ToastContext";
import { USER_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService } from "@/services";
import type { MyOrderListResponse, OrderListItemResponse } from "@/types";

type StatusTabKey = "ALL" | "Pending" | "Paid" | "Refunded" | "Failed,Cancelled";

const STATUS_TABS: Array<{ key: StatusTabKey; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "Pending", label: "Chờ thanh toán" },
  { key: "Paid", label: "Đã thanh toán" },
  { key: "Refunded", label: "Đã hoàn tiền" },
  { key: "Failed,Cancelled", label: "Thất bại / Đã hủy" },
];

function getStatusBadge(status: string): { label: string; className: string; dot: string } {
  switch (status) {
    case "Paid":
      return {
        label: "Đã thanh toán",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dot: "bg-emerald-500",
      };
    case "Pending":
      return {
        label: "Chờ thanh toán",
        className: "bg-amber-100 text-amber-800 border-amber-200",
        dot: "bg-amber-700",
      };
    case "Failed":
      return {
        label: "Thất bại",
        className: "bg-red-50 text-red-700 border-red-200",
        dot: "bg-red-600",
      };
    case "Cancelled":
      return {
        label: "Đã hủy",
        className: "bg-slate-100 text-slate-700 border-slate-200",
        dot: "bg-slate-500",
      };
    case "Refunded":
      return {
        label: "Đã hoàn tiền",
        className: "bg-blue-50 text-blue-700 border-blue-200",
        dot: "bg-blue-700",
      };
    default:
      return {
        label: status,
        className: "bg-slate-100 text-slate-700 border-slate-200",
        dot: "bg-slate-500",
      };
  }
}

function MyOrdersContent() {
  const toast = useToast();
  const [data, setData] = useState<MyOrderListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusTab, setStatusTab] = useState<StatusTabKey>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [cancelTarget, setCancelTarget] = useState<OrderListItemResponse | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const reloadOrders = useCallback(async () => {
    try {
      const res = await orderService.getMyOrders({
        status: statusTab === "ALL" ? undefined : statusTab,
        search: debouncedSearch || undefined,
      });
      setData(res);
      setError(null);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách đơn hàng của bạn.").message);
    } finally {
      setLoading(false);
    }
  }, [statusTab, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;
    void orderService
      .getMyOrders({
        status: statusTab === "ALL" ? undefined : statusTab,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(parseApiError(err, "Không thể tải danh sách đơn hàng của bạn.").message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [statusTab, debouncedSearch]);

  // Đồng bộ real-time khi nhận thông báo SignalR (ví dụ Admin xác nhận đơn thành công)
  useEffect(() => {
    const handleRealtime = () => {
      void reloadOrders();
    };
    window.addEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => window.removeEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
  }, [reloadOrders]);

  // Đóng Confirm Dialog bằng phím Esc
  useEffect(() => {
    if (!cancelTarget) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !cancelling) {
        setCancelTarget(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cancelTarget, cancelling]);

  async function handleConfirmCancel() {
    if (!cancelTarget || cancelling) return;
    setCancelling(true);
    try {
      const updated = await orderService.cancelOrder(cancelTarget.orderId, {
        reason: "Học viên hủy từ trang Đơn hàng của tôi",
      });
      setCancelTarget(null);
      toast.success(`Đã hủy đơn hàng ${updated.orderCode} thành công.`);
      await reloadOrders();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể hủy đơn hàng này.").message);
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  }

  const orders = data?.orders ?? [];
  const totalOrders = data?.totalOrders ?? 0;
  const paidCount = data?.paidCount ?? 0;
  const pendingCount = data?.pendingCount ?? 0;
  const refundedCount = data?.refundedCount ?? 0;
  const failedOrCancelledCount = (data?.failedCount ?? 0) + (data?.cancelledCount ?? 0);
  const totalSpent = data?.totalSpent ?? 0;
  const hasFilters = statusTab !== "ALL" || Boolean(searchInput.trim());

  function getTabCount(key: StatusTabKey): number {
    switch (key) {
      case "Pending":
        return pendingCount;
      case "Paid":
        return paidCount;
      case "Refunded":
        return refundedCount;
      case "Failed,Cancelled":
        return failedOrCancelledCount;
      default:
        return totalOrders;
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Đơn hàng của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Theo dõi lịch sử đăng ký khóa học, hóa đơn thanh toán và trạng thái kích hoạt trên English Lab AI.
          </p>
        </div>
        <Link
          href="/courses"
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:w-auto"
        >
          Khám phá khóa học
        </Link>
      </div>

      {/* 4-KPI Summary Strip (1 bề mặt kính phẳng, đủ vạch chia 1px đều) */}
      <section
        aria-label="Thống kê đơn hàng cá nhân"
        className="liquid-glass grid grid-cols-2 overflow-hidden rounded-lg lg:grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setStatusTab("ALL")}
          className="border-r border-b border-slate-200/75 px-4 py-4 text-left transition-colors hover:bg-white/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-5 lg:border-b-0"
        >
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-700" />
            <span className="text-xs font-medium text-slate-700">Tổng đơn hàng</span>
          </div>
          <p className="font-heading mt-1.5 text-[24px] font-bold text-slate-900 tabular-nums sm:text-[26px]">
            {totalOrders.toLocaleString("vi-VN")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab("Paid")}
          className="border-b border-slate-200/75 px-4 py-4 text-left transition-colors hover:bg-white/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-5 lg:border-r lg:border-b-0"
        >
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span className="text-xs font-medium text-slate-700">Đã thanh toán</span>
          </div>
          <p className="font-heading mt-1.5 text-[24px] font-bold text-slate-900 tabular-nums sm:text-[26px]">
            {paidCount.toLocaleString("vi-VN")}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusTab("Pending")}
          className="border-r border-slate-200/75 px-4 py-4 text-left transition-colors hover:bg-white/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-5"
        >
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-700" />
            <span className="text-xs font-medium text-slate-700">Chờ thanh toán</span>
          </div>
          <p className="font-heading mt-1.5 text-[24px] font-bold text-slate-900 tabular-nums sm:text-[26px]">
            {pendingCount.toLocaleString("vi-VN")}
          </p>
        </button>

        <div className="px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
            <span className="text-xs font-medium text-slate-700">Tổng chi tiêu</span>
          </div>
          <p className="font-heading mt-1.5 truncate text-[22px] font-bold text-slate-900 tabular-nums sm:text-[24px]">
            {totalSpent > 0 ? formatCurrencyVnd(totalSpent) : "0 ₫"}
          </p>
        </div>
      </section>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Orders List Panel (Filter Tabs + Search + Flat Divide-y Rows) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Filter Bar */}
        <div className="flex flex-col gap-3 border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Lọc trạng thái đơn hàng"
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const idx = STATUS_TABS.findIndex((t) => t.key === statusTab);
              const delta = e.key === "ArrowRight" ? 1 : -1;
              const next = STATUS_TABS[(idx + delta + STATUS_TABS.length) % STATUS_TABS.length];
              setStatusTab(next.key);
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusTab === tab.key;
              const count = getTabCount(tab.key);
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(tab.key)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9 ${
                    active
                      ? "bg-blue-700 text-white"
                      : "border border-slate-200 bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-72">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
            >
              <circle cx="9" cy="9" r="6" />
              <path strokeLinecap="round" d="m14 14 3.5 3.5" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  if (searchInput) {
                    e.preventDefault();
                    setSearchInput("");
                  } else {
                    searchInputRef.current?.blur();
                  }
                }
              }}
              placeholder="Tìm mã đơn hoặc tên khóa học..."
              aria-label="Tìm theo mã đơn hàng hoặc tên khóa học"
              className={`h-10 w-full rounded-md border border-slate-200 bg-white/90 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 ${
                searchInput ? "pr-9" : "pr-3"
              }`}
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setSearchInput("");
                  searchInputRef.current?.focus();
                }}
                className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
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
            )}
          </div>
        </div>

        {/* Orders Content */}
        {loading && !data ? (
          <div className="divide-y divide-slate-200/75">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-slate-200/80" />
                  <div className="h-5 w-72 animate-pulse rounded bg-slate-200/70" />
                  <div className="h-3.5 w-56 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-10 w-40 animate-pulse rounded-md bg-slate-200/70" />
              </div>
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-heading text-base font-semibold text-slate-900">
              {hasFilters ? "Không tìm thấy đơn hàng nào khớp bộ lọc" : "Bạn chưa có đơn hàng nào"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {hasFilters
                ? "Thử đổi tab trạng thái hoặc xóa từ khóa tìm kiếm để xem toàn bộ lịch sử đơn hàng."
                : "Chọn một khóa học tiếng Anh phù hợp để bắt đầu hành trình học tập cùng English Lab AI."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab("ALL");
                    setSearchInput("");
                    setDebouncedSearch("");
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Xem tất cả đơn hàng
                </button>
              )}
              <Link
                href="/courses"
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                Khám phá danh mục khóa học
              </Link>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {orders.map((order) => {
              const badge = getStatusBadge(order.status);
              const isPendingOrFailed = order.status === "Pending" || order.status === "Failed";
              const isPaid = order.status === "Paid";

              return (
                <article
                  key={order.orderId}
                  className="flex flex-col gap-3.5 p-4 transition-colors hover:bg-white/40 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">
                        {order.orderCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                        {badge.label}
                      </span>
                      {order.refundStatus === "Pending" && isPaid && (
                        <span className="rounded border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Chờ duyệt hoàn tiền
                        </span>
                      )}
                      {order.voucherCode && (order.discountAmount ?? 0) > 0 && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                          {order.voucherCode} (−{formatCurrencyVnd(order.discountAmount ?? 0)})
                        </span>
                      )}
                      {order.courseLevel && (
                        <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                          {order.courseLevel}
                        </span>
                      )}
                    </div>

                    <h2 className="font-heading text-base font-semibold text-slate-900">
                      <Link
                        href={`/courses/${order.courseSlug}`}
                        className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        {order.courseTitle}
                      </Link>
                    </h2>

                    <p className="text-xs text-slate-600 tabular-nums">
                      Tạo lúc: {formatDateTime(order.createdAt)}
                      {order.paidAt ? ` · Thanh toán: ${formatDateTime(order.paidAt)}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 sm:items-end lg:flex-row lg:items-center lg:gap-4">
                    <p className="font-heading text-lg font-bold text-slate-900 tabular-nums sm:text-right">
                      {formatCurrencyVnd(order.totalAmount)}
                    </p>

                    {/* Contextual actions — strict order: Secondary/Cancel left -> Primary rightmost */}
                    {isPendingOrFailed ? (
                      <div className="flex w-full gap-2 sm:w-auto">
                        <button
                          type="button"
                          onClick={() => setCancelTarget(order)}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 sm:flex-initial"
                        >
                          Hủy đơn
                        </button>
                        <Link
                          href={`/orders/${order.orderId}`}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:flex-initial"
                        >
                          {order.status === "Failed" ? "Thử thanh toán lại" : "Tiếp tục thanh toán"}
                        </Link>
                      </div>
                    ) : isPaid ? (
                      <div className="flex w-full gap-2 sm:w-auto">
                        <Link
                          href={`/orders/${order.orderId}`}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-slate-200 bg-white/85 px-3.5 text-xs font-semibold text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:flex-initial"
                        >
                          {order.totalAmount > 0 ? "Hóa đơn & Hoàn tiền" : "Xem hóa đơn"}
                        </Link>
                        <Link
                          href={`/learn/${order.courseId}`}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:flex-initial"
                        >
                          Vào học ngay
                        </Link>
                      </div>
                    ) : (
                      <div className="flex w-full gap-2 sm:w-auto">
                        <Link
                          href={`/orders/${order.orderId}`}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-slate-200 bg-white/85 px-3.5 text-xs font-semibold text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:flex-initial"
                        >
                          Xem chi tiết
                        </Link>
                        <Link
                          href={`/courses/${order.courseSlug}`}
                          className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:flex-initial"
                        >
                          Đặt mua lại
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Confirm Cancel Order Dialog */}
      {cancelTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="my-orders-cancel-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !cancelling) {
              setCancelTarget(null);
            }
          }}
        >
          <div className="liquid-glass-elevated w-full max-w-md overflow-hidden rounded-lg border border-slate-200/90">
            <div className="p-6">
              <h3
                id="my-orders-cancel-title"
                className="font-heading text-base font-semibold text-slate-900"
              >
                Xác nhận hủy đơn hàng {cancelTarget.orderCode}?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                Đơn hàng cho khóa học <strong>{cancelTarget.courseTitle}</strong> sẽ chuyển sang
                trạng thái <strong>Đã hủy</strong> và không còn hiệu lực thanh toán.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/75 px-6 py-3.5">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleConfirmCancel()}
                className="inline-flex h-10 items-center rounded-md bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-50"
              >
                {cancelling ? "Đang hủy..." : "Xác nhận hủy đơn"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MyOrdersPage() {
  return (
    <ProtectedRoute>
      <MyOrdersContent />
    </ProtectedRoute>
  );
}
