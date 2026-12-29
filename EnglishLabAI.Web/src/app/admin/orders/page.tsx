"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import { ADMIN_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService, refundService } from "@/services";
import type {
  AdminOrderListItemResponse,
  AdminOrderListResponse,
  AdminRefundListResponse,
  OrderDetailResponse,
  RealtimeNotificationPayload,
  RefundRequestItem,
} from "@/types";

const PAGE_SIZE = 10;

type AdminOrdersTabKey = "orders" | "refunds";

function getOrderBadge(status: string): {
  label: string;
  variant: AdminBadgeVariant;
} {
  switch (status) {
    case "Paid":
      return { label: "Đã thanh toán", variant: "emerald" };
    case "Pending":
      return { label: "Chờ thanh toán", variant: "amber" };
    case "Failed":
      return { label: "Thất bại", variant: "rose" };
    case "Cancelled":
      return { label: "Đã hủy", variant: "neutral" };
    case "Refunded":
      return { label: "Đã hoàn tiền", variant: "indigo" };
    default:
      return { label: status, variant: "neutral" };
  }
}

function getRefundBadge(status: string): {
  label: string;
  variant: AdminBadgeVariant;
} {
  switch (status) {
    case "Pending":
      return { label: "Chờ xét duyệt", variant: "amber" };
    case "Approved":
      return { label: "Đã hoàn tiền", variant: "emerald" };
    case "Rejected":
      return { label: "Đã từ chối", variant: "rose" };
    case "Withdrawn":
      return { label: "Học viên đã rút", variant: "neutral" };
    default:
      return { label: status, variant: "neutral" };
  }
}

function AdminOrdersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useAdminToast();

  const initialTab: AdminOrdersTabKey =
    searchParams.get("tab") === "refunds" ? "refunds" : "orders";
  const [activeTab, setActiveTab] = useState<AdminOrdersTabKey>(initialTab);

  // Orders state
  const [orderData, setOrderData] = useState<AdminOrderListResponse | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<number | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<AdminOrderListItemResponse | null>(null);

  const [detailOrder, setDetailOrder] = useState<OrderDetailResponse | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<number | null>(null);

  // Refunds state
  const [refundData, setRefundData] = useState<AdminRefundListResponse | null>(null);
  const [refundStatusFilter, setRefundStatusFilter] = useState("");
  const [refundSearch, setRefundSearch] = useState("");
  const [refundPage, setRefundPage] = useState(1);
  const [loadingRefunds, setLoadingRefunds] = useState(false);

  const [approveTarget, setApproveTarget] = useState<RefundRequestItem | null>(null);
  const [transferRefInput, setTransferRefInput] = useState("");
  const [approveNoteInput, setApproveNoteInput] = useState("");
  const [processingApprove, setProcessingApprove] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<RefundRequestItem | null>(null);
  const [rejectNoteInput, setRejectNoteInput] = useState("");
  const [processingReject, setProcessingReject] = useState(false);

  const [viewRefundTarget, setViewRefundTarget] = useState<RefundRequestItem | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await orderService.getAdminOrders({
        status: orderStatusFilter || undefined,
        search: orderSearch.trim() || undefined,
      });
      setOrderData(res);
      setPage(1);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách đơn hàng.").message);
    } finally {
      setLoading(false);
    }
  }, [orderStatusFilter, orderSearch]);

  const loadRefunds = useCallback(async () => {
    setLoadingRefunds(true);
    try {
      const res = await refundService.getAdminRefunds({
        status: refundStatusFilter || undefined,
        search: refundSearch.trim() || undefined,
      });
      setRefundData(res);
      setRefundPage(1);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải danh sách yêu cầu hoàn tiền.").message);
    } finally {
      setLoadingRefunds(false);
    }
  }, [refundStatusFilter, refundSearch, toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders();
    }, orderSearch.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadOrders, orderSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadRefunds();
    }, refundSearch.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadRefunds, refundSearch]);

  useEffect(() => {
    const handleRealtime = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (!detail) {
        void loadOrders();
        void loadRefunds();
        return;
      }
      if (
        detail.type === "ORDER_CREATED" ||
        detail.type === "ORDER_PAID" ||
        detail.type === "ENROLLMENT_ACTIVATED"
      ) {
        void loadOrders();
      }
      if (
        detail.type === "REFUND_REQUESTED" ||
        detail.type === "REFUND_APPROVED" ||
        detail.type === "REFUND_REJECTED"
      ) {
        void loadRefunds();
        void loadOrders();
      }
    };
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => {
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    };
  }, [loadOrders, loadRefunds]);

  function handleSwitchTab(nextTab: AdminOrdersTabKey) {
    setActiveTab(nextTab);
    router.replace(nextTab === "refunds" ? "/admin/orders?tab=refunds" : "/admin/orders", {
      scroll: false,
    });
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      handleSwitchTab(activeTab === "orders" ? "refunds" : "orders");
    }
  }

  const hasFilters = Boolean(orderSearch.trim() || orderStatusFilter);
  const ordersList = useMemo(() => orderData?.orders ?? [], [orderData]);
  const totalPages = Math.max(1, Math.ceil(ordersList.length / PAGE_SIZE));
  const pagedOrders = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return ordersList.slice(start, start + PAGE_SIZE);
  }, [ordersList, page]);

  const hasRefundFilters = Boolean(refundSearch.trim() || refundStatusFilter);
  const refundItems = useMemo(() => refundData?.items ?? [], [refundData]);
  const refundTotalPages = Math.max(1, Math.ceil(refundItems.length / PAGE_SIZE));
  const pagedRefunds = useMemo(() => {
    const start = (refundPage - 1) * PAGE_SIZE;
    return refundItems.slice(start, start + PAGE_SIZE);
  }, [refundItems, refundPage]);

  async function handleCopyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error("Trình duyệt không hỗ trợ sao chép tự động.");
    }
  }

  async function handleViewDetail(orderId: number) {
    setLoadingDetailId(orderId);
    setError(null);
    try {
      const detail = await orderService.getOrderDetail(orderId);
      setDetailOrder(detail);
    } catch (err) {
      const msg = parseApiError(err, "Không thể tải chi tiết đơn hàng và lịch sử giao dịch.").message;
      setError(msg);
      toast.error(msg);
    } finally {
      setLoadingDetailId(null);
    }
  }

  async function handleConfirmOrderExecute() {
    if (!confirmTarget) return;
    const order = confirmTarget;
    setConfirmingOrderId(order.orderId);
    setError(null);
    try {
      const updated = await orderService.confirmOrderByAdmin(order.orderId, {
        note: "Xác nhận thanh toán thủ công bởi Quản trị viên English Lab AI",
      });
      toast.success(
        updated.alreadyActivated
          ? `Đơn hàng ${updated.orderCode} đã được kích hoạt trước đó.`
          : `Đã xác nhận thanh toán đơn ${updated.orderCode} và cấp quyền học thành công.`,
      );
      if (detailOrder?.orderId === updated.orderId) {
        setDetailOrder(updated);
      }
      setConfirmTarget(null);
      await loadOrders();
    } catch (err) {
      const msg = parseApiError(err, "Không thể xác nhận thanh toán đơn hàng.").message;
      setError(msg);
      toast.error(msg);
      setConfirmTarget(null);
    } finally {
      setConfirmingOrderId(null);
    }
  }

  async function handleApproveRefundExecute() {
    if (!approveTarget || processingApprove) return;
    setProcessingApprove(true);
    try {
      const updated = await refundService.approveRefund(approveTarget.refundId, {
        transferReference: transferRefInput.trim() || null,
        adminNote: approveNoteInput.trim() || null,
      });
      toast.success(
        `Đã duyệt hoàn tiền đơn ${updated.orderCode} (${formatCurrencyVnd(updated.refundAmount)}) và thu hồi quyền học.`,
      );
      setApproveTarget(null);
      setTransferRefInput("");
      setApproveNoteInput("");
      await Promise.all([loadRefunds(), loadOrders()]);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể duyệt yêu cầu hoàn tiền.").message);
    } finally {
      setProcessingApprove(false);
    }
  }

  async function handleRejectRefundExecute() {
    if (!rejectTarget || processingReject) return;
    const note = rejectNoteInput.trim();
    if (note.length < 5) {
      toast.error("Vui lòng nhập lý do từ chối tối thiểu 5 ký tự.");
      return;
    }
    setProcessingReject(true);
    try {
      const updated = await refundService.rejectRefund(rejectTarget.refundId, {
        adminNote: note,
      });
      toast.success(`Đã từ chối yêu cầu hoàn tiền cho đơn ${updated.orderCode}.`);
      setRejectTarget(null);
      setRejectNoteInput("");
      await Promise.all([loadRefunds(), loadOrders()]);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể từ chối yêu cầu hoàn tiền.").message);
    } finally {
      setProcessingReject(false);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý đơn hàng & Hoàn tiền"
        description="Tra cứu đơn hàng, xác nhận thanh toán thủ công và xét duyệt yêu cầu hoàn tiền khóa học theo đúng chính sách."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
            loading={loading || loadingRefunds}
            onClick={() => {
              void loadOrders();
              void loadRefunds();
            }}
          >
            Làm mới
          </AdminButton>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Metric Strip */}
      <AdminMetricStrip
        ariaLabel="Thống kê đơn hàng và hoàn tiền"
        items={[
          {
            label: "Doanh thu thực (Paid)",
            value:
              orderData && orderData.totalPaidRevenue > 0
                ? formatCurrencyVnd(orderData.totalPaidRevenue)
                : "0 đ",
            subtext: `Từ ${orderData?.paidOrders ?? 0} đơn đã thanh toán (đã trừ đơn hoàn)`,
            tone: "emerald",
          },
          {
            label: "Đơn chờ thanh toán",
            value: orderData?.pendingOrders ?? 0,
            subtext: `Tổng ${orderData?.totalOrders ?? 0} đơn hàng`,
            tone: "blue",
          },
          {
            label: "Hoàn tiền chờ duyệt",
            value: refundData?.pendingCount ?? 0,
            subtext: `${refundData?.approvedCount ?? 0} đã duyệt · ${refundData?.rejectedCount ?? 0} từ chối`,
            tone: "amber",
            onClick: () => handleSwitchTab("refunds"),
          },
          {
            label: "Tổng tiền đã hoàn",
            value: formatCurrencyVnd(refundData?.totalRefundedAmount ?? 0),
            subtext: `${orderData?.refundedOrders ?? 0} đơn hoàn tiền · ${orderData?.failedOrders ?? 0} hủy/lỗi`,
            tone: "slate",
            onClick: () => handleSwitchTab("refunds"),
          },
        ]}
      />

      {/* 2-Tab Switcher: Orders | Refund Requests */}
      <div
        role="tablist"
        aria-label="Phân mục đơn hàng và hoàn tiền"
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "orders"}
          onClick={() => handleSwitchTab("orders")}
          onKeyDown={handleTabKeyDown}
          className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            activeTab === "orders"
              ? "bg-blue-700 text-white"
              : "liquid-glass text-slate-700 hover:bg-white/80"
          }`}
        >
          <span>Danh sách đơn hàng</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
              activeTab === "orders" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {orderData?.totalOrders ?? 0}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "refunds"}
          onClick={() => handleSwitchTab("refunds")}
          onKeyDown={handleTabKeyDown}
          className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            activeTab === "refunds"
              ? "bg-blue-700 text-white"
              : "liquid-glass text-slate-700 hover:bg-white/80"
          }`}
        >
          <span>Yêu cầu hoàn tiền</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
              activeTab === "refunds"
                ? "bg-white/20 text-white"
                : (refundData?.pendingCount ?? 0) > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-slate-100 text-slate-700"
            }`}
          >
            {refundData?.pendingCount ?? 0} chờ duyệt
          </span>
        </button>
      </div>

      {/* TAB 1: DANH SÁCH ĐƠN HÀNG */}
      {activeTab === "orders" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <h2 className="font-heading text-[18px] font-semibold leading-snug text-slate-900">
                Danh sách đơn hàng
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Tra cứu trạng thái thanh toán, lịch sử giao dịch và xác nhận kích hoạt khóa học.
              </p>
            </div>
            <AdminBadge variant="indigo">
              {ordersList.length.toLocaleString("vi-VN")} đơn hàng
            </AdminBadge>
          </div>

          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              className="flex-1"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              onClear={() => setOrderSearch("")}
              placeholder="Tìm mã đơn, tên/email học viên, khóa học..."
            />
            <AdminSelect
              aria-label="Lọc theo trạng thái đơn hàng"
              className="sm:w-56"
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Pending">Chờ thanh toán (Pending)</option>
              <option value="Paid">Đã thanh toán (Paid)</option>
              <option value="Refunded">Đã hoàn tiền (Refunded)</option>
              <option value="Failed">Thất bại (Failed)</option>
              <option value="Cancelled">Đã hủy (Cancelled)</option>
            </AdminSelect>
            {hasFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setOrderSearch("");
                  setOrderStatusFilter("");
                }}
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
              <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                <tr>
                  <th className="px-5 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Học viên</th>
                  <th className="px-4 py-3">Khóa học</th>
                  <th className="px-4 py-3 text-right">Số tiền</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 bg-white/35">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-5 py-3.5">
                        <div className="h-4 w-24 rounded bg-slate-200/80" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-4 w-32 rounded bg-slate-200/80" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-4 w-44 rounded bg-slate-200/70" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="ml-auto h-4 w-20 rounded bg-slate-200/70" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-5 w-24 rounded bg-slate-200/70" />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="h-4 w-28 rounded bg-slate-200/70" />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="ml-auto h-7 w-20 rounded bg-slate-200/70" />
                      </td>
                    </tr>
                  ))
                ) : ordersList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-800">
                        Chưa có đơn hàng nào khớp bộ lọc
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        {hasFilters
                          ? "Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc trạng thái."
                          : "Khi học viên đăng ký hoặc đặt mua khóa học, đơn hàng sẽ hiển thị tại đây."}
                      </p>
                      {hasFilters && (
                        <div className="mt-4 flex justify-center">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setOrderSearch("");
                              setOrderStatusFilter("");
                            }}
                          >
                            Đặt lại bộ lọc
                          </AdminButton>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  pagedOrders.map((order) => {
                    const badge = getOrderBadge(order.status);
                    const canManualConfirm =
                      order.status === "Pending" || order.status === "Failed";

                    return (
                      <tr key={order.orderId} className="transition-colors hover:bg-blue-50/40">
                        <td className="px-5 py-3.5">
                          <p className="font-mono font-bold text-slate-900">{order.orderCode}</p>
                          <p className="mt-0.5 text-[10px] text-slate-500">{order.paymentMethod}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{order.studentName}</p>
                          <p className="text-[11px] text-slate-500">{order.studentEmail}</p>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 font-medium text-slate-800">
                          {order.courseTitle}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums">
                          <p className="font-bold text-slate-900">
                            {formatCurrencyVnd(order.totalAmount)}
                          </p>
                          {order.voucherCode && (order.discountAmount ?? 0) > 0 && (
                            <p className="mt-0.5 text-[10px] font-semibold text-amber-800">
                              {order.voucherCode} (−{formatCurrencyVnd(order.discountAmount ?? 0)})
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <AdminBadge variant={badge.variant} dot>
                            {badge.label}
                          </AdminBadge>
                          {order.hasActiveEnrollment && (
                            <span className="mt-1 block text-[10px] font-medium text-emerald-700">
                              ✓ Đã cấp quyền học
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 tabular-nums">
                          <p>Tạo: {formatDateTime(order.createdAt)}</p>
                          {order.paidAt && (
                            <p className="text-emerald-700">TT: {formatDateTime(order.paidAt)}</p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              loading={loadingDetailId === order.orderId}
                              onClick={() => void handleViewDetail(order.orderId)}
                            >
                              Giao dịch
                            </AdminButton>
                            {canManualConfirm && (
                              <AdminButton
                                type="button"
                                variant="success"
                                size="xs"
                                disabled={confirmingOrderId === order.orderId}
                                onClick={() => setConfirmTarget(order)}
                              >
                                Xác nhận TT
                              </AdminButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={page}
            totalPages={totalPages}
            totalItems={ordersList.length}
            itemLabel="đơn hàng"
            onPageChange={setPage}
          />
        </section>
      )}

      {/* TAB 2: YÊU CẦU HOÀN TIỀN */}
      {activeTab === "refunds" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <h2 className="font-heading text-[18px] font-semibold leading-snug text-slate-900">
                Yêu cầu hoàn tiền khóa học
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Chính sách kiểm soát: trong vòng 7 ngày sau thanh toán, tiến độ học dưới 20% và chưa cấp chứng chỉ. Khi duyệt sẽ tự thu hồi quyền học và trừ khỏi doanh thu.
              </p>
            </div>
            <AdminBadge variant="amber">
              {refundData?.pendingCount ?? 0} chờ duyệt
            </AdminBadge>
          </div>

          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              className="flex-1"
              value={refundSearch}
              onChange={(e) => setRefundSearch(e.target.value)}
              onClear={() => setRefundSearch("")}
              placeholder="Tìm mã đơn, học viên, khóa học, số tài khoản..."
            />
            <AdminSelect
              aria-label="Lọc trạng thái hoàn tiền"
              className="sm:w-52"
              value={refundStatusFilter}
              onChange={(e) => setRefundStatusFilter(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Pending">Chờ xét duyệt</option>
              <option value="Approved">Đã hoàn tiền</option>
              <option value="Rejected">Đã từ chối</option>
              <option value="Withdrawn">Học viên đã rút</option>
            </AdminSelect>
            {hasRefundFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setRefundSearch("");
                  setRefundStatusFilter("");
                }}
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
              <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                <tr>
                  <th className="px-5 py-3">Đơn hàng &amp; Ngày gửi</th>
                  <th className="px-4 py-3">Học viên</th>
                  <th className="px-4 py-3">Khóa học &amp; Tiến độ</th>
                  <th className="px-4 py-3 text-right">Số tiền hoàn</th>
                  <th className="px-4 py-3">Tài khoản nhận hoàn</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 bg-white/35">
                {loadingRefunds && !refundData ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td colSpan={7} className="px-5 py-4">
                        <div className="h-5 w-full rounded bg-slate-200/70" />
                      </td>
                    </tr>
                  ))
                ) : refundItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-800">
                        Chưa có yêu cầu hoàn tiền nào
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Các yêu cầu hoàn tiền hợp lệ từ học viên sẽ xuất hiện tại đây để quản trị viên đối soát và duyệt.
                      </p>
                    </td>
                  </tr>
                ) : (
                  pagedRefunds.map((item) => {
                    const rBadge = getRefundBadge(item.status);
                    const isPending = item.status === "Pending";

                    return (
                      <tr key={item.refundId} className="transition-colors hover:bg-blue-50/40">
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <p className="font-mono font-bold text-slate-900">{item.orderCode}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                            {formatDateTime(item.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{item.studentName}</p>
                          <p className="text-[11px] text-slate-500">{item.studentEmail}</p>
                        </td>
                        <td className="max-w-xs px-4 py-3.5">
                          <p className="font-medium text-slate-900">{item.courseTitle}</p>
                          <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                            Tiến độ lúc gửi: <strong>{item.courseProgressAtRequest}%</strong> ·{" "}
                            <span>{item.reasonLabel}</span>
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                          <p className="font-bold text-blue-700">
                            {formatCurrencyVnd(item.refundAmount)}
                          </p>
                          {item.voucherCode && (
                            <p className="text-[10px] text-amber-800">
                              Đã trừ {item.voucherCode}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{item.bankName}</p>
                          <p className="font-mono text-[11px] text-slate-700">
                            {item.bankAccountNumber}
                          </p>
                          <p className="text-[10px] text-slate-500 uppercase">
                            {item.bankAccountHolder}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <AdminBadge variant={rBadge.variant} dot>
                            {rBadge.label}
                          </AdminBadge>
                          {item.transferReference && (
                            <p className="mt-0.5 font-mono text-[10px] text-slate-600">
                              {item.transferReference}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => setViewRefundTarget(item)}
                            >
                              Chi tiết
                            </AdminButton>
                            {isPending && (
                              <>
                                <AdminButton
                                  type="button"
                                  variant="dangerSoft"
                                  size="xs"
                                  onClick={() => {
                                    setRejectTarget(item);
                                    setRejectNoteInput("");
                                  }}
                                >
                                  Từ chối
                                </AdminButton>
                                <AdminButton
                                  type="button"
                                  variant="success"
                                  size="xs"
                                  onClick={() => {
                                    setApproveTarget(item);
                                    setTransferRefInput("");
                                    setApproveNoteInput("");
                                  }}
                                >
                                  Duyệt hoàn
                                </AdminButton>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={refundPage}
            totalPages={refundTotalPages}
            totalItems={refundItems.length}
            itemLabel="yêu cầu hoàn tiền"
            onPageChange={setRefundPage}
          />
        </section>
      )}

      {/* Order Detail & Transactions Modal */}
      <AdminModal
        open={detailOrder !== null}
        onClose={() => setDetailOrder(null)}
        title={detailOrder ? `Chi tiết đơn hàng #${detailOrder.orderCode}` : ""}
        subtitle={
          detailOrder
            ? `${detailOrder.studentName} (${detailOrder.studentEmail}) · ${detailOrder.courseTitle}`
            : undefined
        }
        footer={
          <AdminButton type="button" onClick={() => setDetailOrder(null)}>
            Đóng
          </AdminButton>
        }
      >
        {detailOrder && (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-md border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Số tiền thực thu:</span>{" "}
                <strong className="text-slate-900 tabular-nums">
                  {formatCurrencyVnd(detailOrder.totalAmount)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Trạng thái:</span>{" "}
                <AdminBadge variant={getOrderBadge(detailOrder.status).variant} dot>
                  {getOrderBadge(detailOrder.status).label}
                </AdminBadge>
              </div>
              <div>
                <span className="text-slate-500">Phương thức:</span>{" "}
                <strong className="text-slate-800">{detailOrder.paymentMethod}</strong>
              </div>
              <div>
                <span className="text-slate-500">Quyền học:</span>{" "}
                <strong className={detailOrder.isEnrolled ? "text-emerald-700" : "text-slate-600"}>
                  {detailOrder.isEnrolled ? "Đang hoạt động (Active)" : "Không hoạt động"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Tạo lúc:</span>{" "}
                <strong className="text-slate-700">{formatDateTime(detailOrder.createdAt)}</strong>
              </div>
              <div>
                <span className="text-slate-500">Thanh toán lúc:</span>{" "}
                <strong className="text-slate-700">
                  {detailOrder.paidAt ? formatDateTime(detailOrder.paidAt) : "—"}
                </strong>
              </div>
              {detailOrder.voucherCode && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Voucher đã áp:</span>{" "}
                  <strong className="font-mono text-amber-800">{detailOrder.voucherCode}</strong>{" "}
                  (Giảm {formatCurrencyVnd(detailOrder.discountAmount ?? 0)})
                </div>
              )}
              {detailOrder.note && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Ghi chú:</span>{" "}
                  <strong className="text-slate-800">{detailOrder.note}</strong>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Lịch sử giao dịch ({detailOrder.transactions.length})
              </h3>
              {detailOrder.transactions.length === 0 ? (
                <p className="mt-2 rounded-md border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                  Đơn hàng này chưa có bản ghi giao dịch nào.
                </p>
              ) : (
                <div className="mt-2.5 overflow-x-auto rounded-md border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-3.5 py-2.5">Mã tham chiếu</th>
                        <th className="px-3.5 py-2.5">Cổng TT</th>
                        <th className="px-3.5 py-2.5 text-right">Số tiền</th>
                        <th className="px-3.5 py-2.5">Trạng thái</th>
                        <th className="px-3.5 py-2.5">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailOrder.transactions.map((tx) => (
                        <tr key={tx.transactionId}>
                          <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-800">
                            {tx.providerReference}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">{tx.provider}</td>
                          <td className="px-3.5 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                            {formatCurrencyVnd(tx.amount)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <AdminBadge
                              variant={
                                tx.status === "Success"
                                  ? "emerald"
                                  : tx.status === "Refunded"
                                    ? "indigo"
                                    : "rose"
                              }
                              dot
                            >
                              {tx.status}
                            </AdminBadge>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-500 tabular-nums">
                            {formatDateTime(tx.paidAt ?? tx.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>

      {/* Refund Detail Modal */}
      <AdminModal
        open={viewRefundTarget !== null}
        onClose={() => setViewRefundTarget(null)}
        title={viewRefundTarget ? `Yêu cầu hoàn tiền — ${viewRefundTarget.orderCode}` : ""}
        subtitle={
          viewRefundTarget
            ? `${viewRefundTarget.studentName} (${viewRefundTarget.studentEmail})`
            : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <AdminButton type="button" variant="secondary" onClick={() => setViewRefundTarget(null)}>
              Đóng
            </AdminButton>
            {viewRefundTarget?.status === "Pending" && (
              <>
                <AdminButton
                  type="button"
                  variant="dangerSoft"
                  onClick={() => {
                    const target = viewRefundTarget;
                    setViewRefundTarget(null);
                    setRejectTarget(target);
                    setRejectNoteInput("");
                  }}
                >
                  Từ chối
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="success"
                  onClick={() => {
                    const target = viewRefundTarget;
                    setViewRefundTarget(null);
                    setApproveTarget(target);
                    setTransferRefInput("");
                    setApproveNoteInput("");
                  }}
                >
                  Duyệt hoàn tiền
                </AdminButton>
              </>
            )}
          </div>
        }
      >
        {viewRefundTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50/75 p-4 sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Khóa học</p>
                <p className="mt-0.5 font-semibold text-slate-900">{viewRefundTarget.courseTitle}</p>
              </div>
              <div>
                <p className="text-slate-500">Số tiền hoàn (thực thu)</p>
                <p className="mt-0.5 font-heading text-base font-bold text-blue-700 tabular-nums">
                  {formatCurrencyVnd(viewRefundTarget.refundAmount)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tiến độ học khi gửi yêu cầu</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {viewRefundTarget.courseProgressAtRequest}%
                </p>
              </div>
              <div>
                <p className="text-slate-500">Trạng thái</p>
                <div className="mt-0.5">
                  <AdminBadge variant={getRefundBadge(viewRefundTarget.status).variant} dot>
                    {getRefundBadge(viewRefundTarget.status).label}
                  </AdminBadge>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-slate-900">Lý do học viên gửi:</p>
              <p className="text-slate-700">
                <strong>{viewRefundTarget.reasonLabel}</strong> — {viewRefundTarget.reasonDetail}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white p-3.5">
              <div>
                <p className="text-slate-500">Tài khoản nhận tiền hoàn</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {viewRefundTarget.bankName} ·{" "}
                  <span className="font-mono">{viewRefundTarget.bankAccountNumber}</span>
                </p>
                <p className="text-slate-700 uppercase">{viewRefundTarget.bankAccountHolder}</p>
              </div>
              <AdminButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={() =>
                  void handleCopyText("số tài khoản nhận hoàn", viewRefundTarget.bankAccountNumber)
                }
              >
                Sao chép STK
              </AdminButton>
            </div>

            {viewRefundTarget.adminNote && (
              <div className="rounded-md border-l-4 border-l-blue-700 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">
                  Phản hồi xử lý ({viewRefundTarget.reviewedByName ?? "Hệ thống"}):
                </p>
                <p className="mt-1 text-slate-700">{viewRefundTarget.adminNote}</p>
                {viewRefundTarget.transferReference && (
                  <p className="mt-1 font-mono text-slate-600">
                    Mã giao dịch chuyển hoàn: {viewRefundTarget.transferReference}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </AdminModal>

      {/* Approve Refund Modal */}
      <AdminModal
        open={approveTarget !== null}
        onClose={() => !processingApprove && setApproveTarget(null)}
        title={approveTarget ? `Duyệt hoàn tiền — ${approveTarget.orderCode}` : ""}
        subtitle="Sau khi duyệt: Đơn hàng chuyển sang Đã hoàn tiền (trừ khỏi doanh thu) và quyền học của học viên sẽ bị thu hồi ngay."
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={processingApprove}
              onClick={() => setApproveTarget(null)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant="success"
              loading={processingApprove}
              onClick={() => void handleApproveRefundExecute()}
            >
              Xác nhận duyệt hoàn tiền
            </AdminButton>
          </div>
        }
      >
        {approveTarget && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/90 p-3.5 text-amber-950">
              <div className="flex items-center justify-between gap-2">
                <span>Số tiền cần chuyển hoàn:</span>
                <strong className="font-heading text-base font-bold text-blue-700 tabular-nums">
                  {formatCurrencyVnd(approveTarget.refundAmount)}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  {approveTarget.bankName} ·{" "}
                  <strong className="font-mono">{approveTarget.bankAccountNumber}</strong> (
                  {approveTarget.bankAccountHolder})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText("số tài khoản nhận hoàn", approveTarget.bankAccountNumber)
                  }
                  className="shrink-0 font-semibold text-blue-700 hover:underline"
                >
                  Sao chép STK
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Mã tham chiếu chuyển khoản hoàn tiền (tùy chọn)
              </label>
              <input
                type="text"
                value={transferRefInput}
                onChange={(e) => setTransferRefInput(e.target.value)}
                placeholder="VD: FT26362891002 (để trống hệ thống tự sinh mã)"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Ghi chú gửi học viên (tùy chọn)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={approveNoteInput}
                onChange={(e) => setApproveNoteInput(e.target.value)}
                placeholder="VD: Đã chuyển khoản hoàn 100% học phí thực thu về tài khoản ngân hàng của bạn."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>
        )}
      </AdminModal>

      {/* Reject Refund Modal */}
      <AdminModal
        open={rejectTarget !== null}
        onClose={() => !processingReject && setRejectTarget(null)}
        title={rejectTarget ? `Từ chối yêu cầu hoàn tiền — ${rejectTarget.orderCode}` : ""}
        subtitle="Quyền học của học viên sẽ được giữ nguyên. Bắt buộc nhập lý do rõ ràng gửi tới học viên."
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={processingReject}
              onClick={() => setRejectTarget(null)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant="danger"
              loading={processingReject}
              disabled={rejectNoteInput.trim().length < 5}
              onClick={() => void handleRejectRefundExecute()}
            >
              Xác nhận từ chối
            </AdminButton>
          </div>
        }
      >
        {rejectTarget && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-700">
              Học viên <strong>{rejectTarget.studentName}</strong> — Khóa{" "}
              <strong>{rejectTarget.courseTitle}</strong> ({formatCurrencyVnd(rejectTarget.refundAmount)}).
            </p>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Lý do từ chối *
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={rejectNoteInput}
                onChange={(e) => setRejectNoteInput(e.target.value)}
                placeholder="Nhập lý do cụ thể (tối thiểu 5 ký tự)..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>
        )}
      </AdminModal>

      {/* Manual Payment Confirm Dialog */}
      <AdminConfirmDialog
        open={confirmTarget !== null}
        title="Xác nhận thanh toán thủ công?"
        description={
          confirmTarget
            ? `Xác nhận thanh toán cho đơn ${confirmTarget.orderCode} (${formatCurrencyVnd(confirmTarget.totalAmount)}) và tự động mở khóa học cho "${confirmTarget.studentName}"?`
            : ""
        }
        confirmLabel="Xác nhận thanh toán"
        variant="success"
        loading={confirmTarget !== null && confirmingOrderId === confirmTarget.orderId}
        onConfirm={() => void handleConfirmOrderExecute()}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="liquid-glass h-24 animate-pulse rounded-lg" />
          <div className="liquid-glass h-80 animate-pulse rounded-lg" />
        </div>
      }
    >
      <AdminOrdersContent />
    </Suspense>
  );
}
