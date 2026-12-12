"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService } from "@/services";
import type { OrderDetailResponse } from "@/types";

function getOrderStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "Paid":
      return { label: "Đã thanh toán", className: "bg-emerald-100 text-emerald-800" };
    case "Pending":
      return { label: "Chờ thanh toán", className: "bg-amber-100 text-amber-800" };
    case "Failed":
      return { label: "Thanh toán thất bại", className: "bg-rose-100 text-rose-800" };
    case "Cancelled":
      return { label: "Đã hủy", className: "bg-slate-200 text-slate-700" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700" };
  }
}

function OrderPaymentContent() {
  const params = useParams<{ orderId: string }>();
  const orderIdNum = Number(params?.orderId);

  const [order, setOrder] = useState<OrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [processingOutcome, setProcessingOutcome] = useState<"Success" | "Failed" | null>(null);

  const loadOrder = useCallback(async () => {
    if (!orderIdNum || Number.isNaN(orderIdNum)) {
      setError("Mã đơn hàng không hợp lệ.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await orderService.getOrderDetail(orderIdNum);
      setOrder(data);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải thông tin đơn hàng.").message);
    } finally {
      setLoading(false);
    }
  }, [orderIdNum]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  async function handleSimulate(outcome: "Success" | "Failed") {
    if (!order) return;
    setProcessingOutcome(outcome);
    setError(null);
    setNotice(null);
    try {
      const updated = await orderService.simulatePayment(order.orderId, { outcome });
      setOrder(updated);
      if (outcome === "Success") {
        setNotice(
          updated.alreadyActivated
            ? "Đơn hàng này đã được xác nhận thanh toán trước đó. Quyền học của bạn đang hoạt động."
            : "Thanh toán thành công! Khóa học đã được mở khóa trong tài khoản của bạn.",
        );
      } else {
        setNotice("Đã ghi nhận giao dịch thanh toán thất bại (Sandbox). Bạn có thể thử thanh toán lại.");
      }
    } catch (err) {
      setError(parseApiError(err, "Không thể xử lý giao dịch thanh toán thử nghiệm.").message);
    } finally {
      setProcessingOutcome(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white" />
        <div className="h-80 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage variant="error" message={error || "Không tìm thấy đơn hàng."} />
        <Link
          href="/my-orders"
          className="inline-block rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
        >
          ← Xem danh sách đơn hàng
        </Link>
      </div>
    );
  }

  const badge = getOrderStatusBadge(order.status);
  const isPaid = order.status === "Paid";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/my-orders" className="text-xs font-semibold text-indigo-700 hover:underline">
            ← Đơn hàng của tôi
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Thanh toán đơn hàng #{order.orderCode}
          </h1>
        </div>
        <span className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && (
        <AlertMessage
          variant={isPaid ? "success" : "warning"}
          message={notice}
          onClose={() => setNotice(null)}
        />
      )}

      {/* Paid Success Banner */}
      {isPaid && (
        <section className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-emerald-900">
                ✓ Khóa học đã được kích hoạt thành công!
              </h2>
              <p className="mt-1 text-sm text-emerald-800">
                Bạn đã sở hữu toàn bộ bài giảng video, tài liệu đính kèm, bài kiểm tra trắc nghiệm AI và quyền nhận chứng chỉ cho khóa học <strong>{order.courseTitle}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/learn/${order.courseId}`}
                className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                Bắt đầu học ngay →
              </Link>
              <Link
                href="/my-courses"
                className="rounded-xl border border-emerald-300 bg-white px-4 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Khóa học của tôi
              </Link>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Order Info */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-6">
          <h2 className="text-base font-bold text-slate-900">Thông tin đơn hàng</h2>

          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-500">Mã đơn hàng</dt>
              <dd className="font-mono font-bold text-slate-900">{order.orderCode}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-500">Khóa học</dt>
              <dd className="text-right font-semibold text-indigo-800">
                <Link href={`/courses/${order.courseSlug}`} className="hover:underline">
                  {order.courseTitle}
                </Link>
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-500">Học viên</dt>
              <dd className="text-right font-medium text-slate-800">
                {order.studentName}
                <span className="block text-xs text-slate-500">{order.studentEmail}</span>
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-500">Phương thức</dt>
              <dd className="font-medium text-slate-800">{order.paymentMethod}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-500">Ngày tạo</dt>
              <dd className="text-slate-700">{formatDateTime(order.createdAt)}</dd>
            </div>
            {order.paidAt && (
              <div className="flex justify-between gap-2 py-2.5">
                <dt className="text-slate-500">Thanh toán lúc</dt>
                <dd className="font-medium text-emerald-700">{formatDateTime(order.paidAt)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-2 pt-3 text-base">
              <dt className="font-bold text-slate-900">Tổng thanh toán</dt>
              <dd className="text-lg font-extrabold text-indigo-900">
                {formatCurrencyVnd(order.totalAmount)}
              </dd>
            </div>
          </dl>

          {/* Payment Transactions History */}
          {order.transactions.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Lịch sử giao dịch ({order.transactions.length})
              </h3>
              <ul className="mt-2 space-y-2">
                {order.transactions.map((tx) => (
                  <li
                    key={tx.transactionId}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800">
                        {tx.providerReference}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          tx.status === "Success"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      Cổng: {tx.provider} · {formatCurrencyVnd(tx.amount)} ·{" "}
                      {formatDateTime(tx.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Right: Sandbox QR Payment Box */}
        <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-2xs lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-indigo-950">
              Thanh toán trực tuyến thử nghiệm (Sandbox QR)
            </h2>
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
              SANDBOX
            </span>
          </div>

          {!isPaid ? (
            <div className="mt-4 space-y-4">
              {/* Mock QR Visual */}
              <div className="flex flex-col items-center rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-5 text-center">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <svg
                    viewBox="0 0 120 120"
                    className="h-40 w-40 text-indigo-950"
                    aria-label="Mã QR thanh toán thử nghiệm English Lab AI"
                  >
                    <rect width="120" height="120" fill="#ffffff" />
                    {/* 3 finder squares */}
                    <rect x="8" y="8" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="6" />
                    <rect x="16" y="16" width="12" height="12" fill="currentColor" />
                    <rect x="84" y="8" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="6" />
                    <rect x="92" y="16" width="12" height="12" fill="currentColor" />
                    <rect x="8" y="84" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="6" />
                    <rect x="16" y="92" width="12" height="12" fill="currentColor" />
                    {/* Data matrix pattern */}
                    <rect x="46" y="10" width="8" height="8" fill="currentColor" />
                    <rect x="62" y="10" width="8" height="8" fill="currentColor" />
                    <rect x="46" y="24" width="14" height="8" fill="currentColor" />
                    <rect x="68" y="24" width="8" height="8" fill="currentColor" />
                    <rect x="10" y="46" width="8" height="14" fill="currentColor" />
                    <rect x="24" y="46" width="12" height="8" fill="currentColor" />
                    <rect x="44" y="44" width="32" height="32" rx="6" fill="#4f46e5" />
                    <text
                      x="60"
                      y="64"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="12"
                      fontWeight="bold"
                    >
                      SF
                    </text>
                    <rect x="86" y="46" width="10" height="8" fill="currentColor" />
                    <rect x="102" y="46" width="8" height="16" fill="currentColor" />
                    <rect x="86" y="62" width="12" height="10" fill="currentColor" />
                    <rect x="46" y="86" width="10" height="10" fill="currentColor" />
                    <rect x="64" y="86" width="12" height="8" fill="currentColor" />
                    <rect x="84" y="86" width="12" height="12" fill="currentColor" />
                    <rect x="102" y="86" width="8" height="24" fill="currentColor" />
                    <rect x="46" y="102" width="22" height="8" fill="currentColor" />
                    <rect x="76" y="102" width="16" height="8" fill="currentColor" />
                  </svg>
                </div>

                <p className="mt-3 text-xs font-semibold text-indigo-950">
                  Môi trường thử nghiệm — Không phát sinh trừ tiền thật
                </p>

                {order.paymentInstruction && (
                  <div className="mt-3 w-full space-y-1.5 rounded-xl bg-white p-3 text-left text-xs text-slate-700 border border-slate-200">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Ngân hàng:</span>
                      <strong className="text-right">{order.paymentInstruction.bankName}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Số tài khoản:</span>
                      <strong className="font-mono">{order.paymentInstruction.accountNumber}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Chủ tài khoản:</span>
                      <strong>{order.paymentInstruction.accountName}</strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Nội dung CK:</span>
                      <strong className="font-mono text-indigo-700">
                        {order.paymentInstruction.transferContent}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Số tiền:</span>
                      <strong className="text-indigo-900">
                        {formatCurrencyVnd(order.paymentInstruction.amount)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={processingOutcome !== null}
                  onClick={() => void handleSimulate("Success")}
                  className="w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {processingOutcome === "Success"
                    ? "Đang xác nhận giao dịch..."
                    : "✓ Xác nhận thanh toán thành công (Sandbox)"}
                </button>

                <button
                  type="button"
                  disabled={processingOutcome !== null}
                  onClick={() => void handleSimulate("Failed")}
                  className="w-full rounded-xl border border-rose-200 bg-rose-50 px-5 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                >
                  {processingOutcome === "Failed"
                    ? "Đang ghi nhận..."
                    : "✕ Hủy / Thanh toán thất bại (Sandbox)"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-xl font-bold text-white">
                ✓
              </div>
              <p className="mt-3 text-sm font-bold text-emerald-900">
                Giao dịch đã hoàn tất
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Hệ thống đảm bảo idempotent — mỗi đơn hàng chỉ kích hoạt quyền học đúng 1 lần duy nhất.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function OrderPaymentPage() {
  return (
    <ProtectedRoute>
      <OrderPaymentContent />
    </ProtectedRoute>
  );
}
