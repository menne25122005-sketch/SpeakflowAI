"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService } from "@/services";
import type { OrderListItemResponse } from "@/types";

function getStatusBadge(status: string): { label: string; className: string } {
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

function MyOrdersContent() {
  const [orders, setOrders] = useState<OrderListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    orderService
      .getMyOrders()
      .then((list) => {
        if (mounted) setOrders(list);
      })
      .catch((err) => {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải danh sách đơn hàng của bạn.").message);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Đơn hàng của tôi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi lịch sử đăng ký khóa học và trạng thái thanh toán trên SpeakFlow AI.
          </p>
        </div>
        <Link
          href="/courses"
          className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
        >
          Khám phá khóa học
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">Bạn chưa có đơn hàng nào.</p>
          <p className="mt-1 text-xs text-slate-500">
            Chọn một khóa học tiếng Anh phù hợp để bắt đầu hành trình học tập cùng SpeakFlow AI.
          </p>
          <Link
            href="/courses"
            className="mt-4 inline-block rounded-xl bg-indigo-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            Xem danh mục khóa học
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const badge = getStatusBadge(order.status);
            return (
              <article
                key={order.orderId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-700">{order.orderCode}</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                      {order.paymentMethod}
                    </span>
                  </div>

                  <h2 className="text-base font-bold text-slate-900">
                    <Link href={`/courses/${order.courseSlug}`} className="hover:text-indigo-700">
                      {order.courseTitle}
                    </Link>
                  </h2>

                  <p className="text-xs text-slate-500">
                    Tạo lúc: {formatDateTime(order.createdAt)}
                    {order.paidAt ? ` · Thanh toán: ${formatDateTime(order.paidAt)}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-right">
                    <p className="text-lg font-extrabold text-indigo-900">
                      {formatCurrencyVnd(order.totalAmount)}
                    </p>
                  </div>

                  {order.status === "Paid" && order.isEnrolled ? (
                    <div className="flex gap-2">
                      <Link
                        href={`/learn/${order.courseId}`}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Vào học ngay
                      </Link>
                      <Link
                        href={`/orders/${order.orderId}`}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Chi tiết
                      </Link>
                    </div>
                  ) : (
                    <Link
                      href={`/orders/${order.orderId}`}
                      className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
                    >
                      Thanh toán tiếp →
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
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
