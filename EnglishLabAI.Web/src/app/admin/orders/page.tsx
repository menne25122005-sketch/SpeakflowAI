"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { certificateService, orderService } from "@/services";
import type {
  AdminCertificateListResponse,
  AdminOrderListItemResponse,
  AdminOrderListResponse,
} from "@/types";

function getOrderBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "Paid":
      return { label: "Đã thanh toán", className: "bg-emerald-100 text-emerald-800" };
    case "Pending":
      return { label: "Chờ thanh toán", className: "bg-amber-100 text-amber-800" };
    case "Failed":
      return { label: "Thất bại", className: "bg-rose-100 text-rose-800" };
    case "Cancelled":
      return { label: "Đã hủy", className: "bg-slate-200 text-slate-700" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700" };
  }
}

export default function AdminOrdersAndCertificatesPage() {
  const [activeTab, setActiveTab] = useState<"orders" | "certificates">("orders");

  // Orders state
  const [orderData, setOrderData] = useState<AdminOrderListResponse | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderSearch, setOrderSearch] = useState("");

  // Certificates state
  const [certData, setCertData] = useState<AdminCertificateListResponse | null>(null);
  const [certSearch, setCertSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<number | null>(null);

  const loadOrders = useCallback(async () => {
    const res = await orderService.getAdminOrders({
      status: orderStatusFilter || undefined,
      search: orderSearch.trim() || undefined,
    });
    setOrderData(res);
  }, [orderStatusFilter, orderSearch]);

  const loadCertificates = useCallback(async () => {
    const res = await certificateService.getAdminCertificates({
      search: certSearch.trim() || undefined,
    });
    setCertData(res);
  }, [certSearch]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);

    Promise.all([loadOrders(), loadCertificates()])
      .catch((err) => {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải dữ liệu đơn hàng và chứng chỉ.").message);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [loadOrders, loadCertificates]);

  async function handleManualConfirm(order: AdminOrderListItemResponse) {
    if (
      !window.confirm(
        `Xác nhận thanh toán thủ công cho đơn hàng ${order.orderCode} (${formatCurrencyVnd(order.totalAmount)}) và mở khóa học cho ${order.studentName}?`,
      )
    ) {
      return;
    }

    setConfirmingOrderId(order.orderId);
    setError(null);
    setNotice(null);
    try {
      const updated = await orderService.confirmOrderByAdmin(order.orderId, {
        note: "Xác nhận thanh toán thủ công bởi Quản trị viên SpeakFlow AI",
      });
      setNotice(
        updated.alreadyActivated
          ? `Đơn hàng ${updated.orderCode} đã được kích hoạt trước đó.`
          : `Đã xác nhận thanh toán đơn hàng ${updated.orderCode} và cấp quyền học thành công!`,
      );
      await loadOrders();
    } catch (err) {
      setError(parseApiError(err, "Không thể xác nhận thanh toán đơn hàng.").message);
    } finally {
      setConfirmingOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Đơn hàng, Doanh thu &amp; Chứng chỉ PDF</h1>
        <p className="mt-1 text-sm text-slate-600">
          Theo dõi doanh thu từ đơn hàng thanh toán, xác nhận thanh toán thủ công và tra cứu chứng chỉ đã cấp trên SpeakFlow AI.
        </p>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && <AlertMessage variant="success" message={notice} onClose={() => setNotice(null)} />}

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Tổng doanh thu (Đã thanh toán)
          </p>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">
            {formatCurrencyVnd(orderData?.totalPaidRevenue ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Từ {orderData?.paidOrders ?? 0} đơn đã thanh toán
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Tổng số đơn hàng
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {orderData?.totalOrders ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Thất bại / Hủy: {orderData?.failedOrders ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
            Đơn chờ thanh toán
          </p>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">
            {orderData?.pendingOrders ?? 0}
          </p>
          <p className="mt-1 text-xs text-amber-700">Có thể duyệt thủ công khi nhận chuyển khoản</p>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-2xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-800">
            Chứng chỉ đã cấp
          </p>
          <p className="mt-2 text-2xl font-extrabold text-indigo-800">
            {certData?.validCertificates ?? 0}
          </p>
          <p className="mt-1 text-xs text-indigo-700">
            Tổng bản ghi: {certData?.totalCertificates ?? 0}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("orders")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === "orders"
              ? "bg-indigo-700 text-white shadow-2xs"
              : "bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Quản lý đơn hàng &amp; Doanh thu ({orderData?.orders.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("certificates")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === "certificates"
              ? "bg-indigo-700 text-white shadow-2xs"
              : "bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Danh sách chứng chỉ đã cấp ({certData?.certificates.length ?? 0})
        </button>
      </div>

      {activeTab === "orders" ? (
        <div className="space-y-4">
          {/* Filters */}
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-3">
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Tìm mã đơn, tên/email học viên, khóa học..."
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Pending">Chờ thanh toán (Pending)</option>
              <option value="Paid">Đã thanh toán (Paid)</option>
              <option value="Failed">Thất bại (Failed)</option>
              <option value="Cancelled">Đã hủy (Cancelled)</option>
            </select>
          </div>

          {loading ? (
            <div className="h-56 animate-pulse rounded-2xl bg-white" />
          ) : !orderData || orderData.orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Chưa có đơn hàng nào khớp bộ lọc.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã đơn</th>
                    <th className="px-4 py-3">Học viên</th>
                    <th className="px-4 py-3">Khóa học</th>
                    <th className="px-4 py-3">Số tiền</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orderData.orders.map((order) => {
                    const badge = getOrderBadge(order.status);
                    const canManualConfirm = order.status !== "Paid";

                    return (
                      <tr key={order.orderId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-800">
                          {order.orderCode}
                          <span className="block font-sans text-[10px] font-normal text-slate-500">
                            {order.paymentMethod}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{order.studentName}</p>
                          <p className="text-[11px] text-slate-500">{order.studentEmail}</p>
                        </td>
                        <td className="max-w-xs px-4 py-3 font-medium text-slate-800">
                          {order.courseTitle}
                        </td>
                        <td className="px-4 py-3 font-bold text-indigo-900">
                          {formatCurrencyVnd(order.totalAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badge.className}`}>
                            {badge.label}
                          </span>
                          {order.hasActiveEnrollment && (
                            <span className="mt-1 block text-[10px] font-medium text-emerald-700">
                              ✓ Đã cấp quyền học
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          <p>Tạo: {formatDateTime(order.createdAt)}</p>
                          {order.paidAt && (
                            <p className="text-emerald-700">TT: {formatDateTime(order.paidAt)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManualConfirm ? (
                            <button
                              type="button"
                              disabled={confirmingOrderId === order.orderId}
                              onClick={() => void handleManualConfirm(order)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {confirmingOrderId === order.orderId
                                ? "Đang xác nhận..."
                                : "Xác nhận thanh toán"}
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-400">
                              Hoàn tất
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Certificate Search */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <input
              type="text"
              value={certSearch}
              onChange={(e) => setCertSearch(e.target.value)}
              placeholder="Tra cứu theo mã chứng chỉ, tên/email học viên hoặc tên khóa học..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {loading ? (
            <div className="h-56 animate-pulse rounded-2xl bg-white" />
          ) : !certData || certData.certificates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Chưa có chứng chỉ nào được cấp trong hệ thống.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã chứng chỉ</th>
                    <th className="px-4 py-3">Học viên</th>
                    <th className="px-4 py-3">Khóa học</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Ngày cấp</th>
                    <th className="px-4 py-3 text-right">Bản in / PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {certData.certificates.map((cert) => (
                    <tr key={cert.certificateId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-indigo-800">
                        {cert.certificateCode}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{cert.studentName}</p>
                        {cert.studentEmail && (
                          <p className="text-[11px] text-slate-500">{cert.studentEmail}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{cert.courseTitle}</p>
                        <p className="text-[11px] text-slate-500">{cert.courseLevel}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold ${
                            cert.status === "Valid"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {cert.status === "Valid" ? "Hợp lệ" : cert.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatDateTime(cert.issuedAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                          target="_blank"
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Xem / In PDF ↗
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
