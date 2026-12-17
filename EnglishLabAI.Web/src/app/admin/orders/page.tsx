"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
} from "@/components/admin";
import { ADMIN_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService } from "@/services";
import type {
  AdminOrderListItemResponse,
  AdminOrderListResponse,
  OrderDetailResponse,
  RealtimeNotificationPayload,
} from "@/types";

const PAGE_SIZE = 10;

function getOrderBadge(status: string): {
  label: string;
  variant: "emerald" | "amber" | "rose" | "neutral";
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
    default:
      return { label: status, variant: "neutral" };
  }
}

export default function AdminOrdersPage() {
  const toast = useAdminToast();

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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders();
    }, orderSearch.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadOrders, orderSearch]);

  useEffect(() => {
    const handleRealtime = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (
        !detail ||
        detail.type === "ORDER_CREATED" ||
        detail.type === "ORDER_PAID" ||
        detail.type === "ENROLLMENT_ACTIVATED"
      ) {
        void loadOrders();
      }
    };
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => {
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    };
  }, [loadOrders]);

  const hasFilters = Boolean(orderSearch.trim() || orderStatusFilter);

  const ordersList = useMemo(() => orderData?.orders ?? [], [orderData]);
  const totalPages = Math.max(1, Math.ceil(ordersList.length / PAGE_SIZE));
  const pagedOrders = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return ordersList.slice(start, start + PAGE_SIZE);
  }, [ordersList, page]);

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

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý đơn hàng"
        description="Tra cứu đơn hàng theo mã đơn, học viên, khóa học, trạng thái thanh toán, lịch sử giao dịch và xác nhận thủ công."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="md"
            loading={loading}
            onClick={() => void loadOrders()}
          >
            Làm mới
          </AdminButton>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Metric Strip */}
      <AdminMetricStrip
        ariaLabel="Thống kê đơn hàng"
        items={[
          {
            label: "Tổng doanh thu (Paid)",
            value:
              orderData && orderData.totalPaidRevenue > 0
                ? formatCurrencyVnd(orderData.totalPaidRevenue)
                : "0 đ",
            subtext: `Từ ${orderData?.paidOrders ?? 0} đơn đã thanh toán`,
            tone: "emerald",
          },
          {
            label: "Tổng số đơn hàng",
            value: orderData?.totalOrders ?? 0,
            subtext: "Tất cả trạng thái giao dịch",
            tone: "blue",
          },
          {
            label: "Đơn chờ thanh toán",
            value: orderData?.pendingOrders ?? 0,
            subtext: "Hỗ trợ xác nhận thanh toán thủ công",
            tone: "amber",
          },
          {
            label: "Thất bại / Đã hủy",
            value: orderData?.failedOrders ?? 0,
            subtext: "Không tính vào doanh thu thực tế",
            tone: "red",
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất */}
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
            placeholder="Tìm mã đơn, tên/email học viên, khóa học..."
          />
          <AdminSelect
            aria-label="Lọc theo trạng thái đơn hàng"
            className="sm:w-52"
            value={orderStatusFilter}
            onChange={(e) => setOrderStatusFilter(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Pending">Chờ thanh toán (Pending)</option>
            <option value="Paid">Đã thanh toán (Paid)</option>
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
                  const canManualConfirm = order.status !== "Paid";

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
                      <td className="px-4 py-3.5 text-right font-bold text-slate-900 tabular-nums">
                        {formatCurrencyVnd(order.totalAmount)}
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
                <span className="text-slate-500">Số tiền:</span>{" "}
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
                  {detailOrder.isEnrolled ? "Đang hoạt động (Active)" : "Chưa kích hoạt"}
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
              {detailOrder.note && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Ghi chú:</span>{" "}
                  <strong className="text-slate-800">{detailOrder.note}</strong>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Lịch sử giao dịch thanh toán ({detailOrder.transactions.length})
              </h3>
              {detailOrder.transactions.length === 0 ? (
                <p className="mt-2 rounded-md border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                  Đơn hàng này chưa có bản ghi giao dịch thanh toán nào.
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
                            <AdminBadge variant={tx.status === "Success" ? "emerald" : "rose"} dot>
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
