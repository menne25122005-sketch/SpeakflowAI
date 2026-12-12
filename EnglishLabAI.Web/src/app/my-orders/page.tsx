"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { orderService } from "@/services";
import type { OrderListItemResponse } from "@/types";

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
    default:
      return {
        label: status,
        className: "bg-slate-100 text-slate-700 border-slate-200",
        dot: "bg-slate-500",
      };
  }
}

function MyOrdersContent() {
  const [orders, setOrders] = useState<OrderListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Đơn hàng của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Theo dõi lịch sử đăng ký khóa học và trạng thái thanh toán trên English Lab AI.
          </p>
        </div>
        <Link
          href="/courses"
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:w-auto"
        >
          Khám phá khóa học
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="liquid-glass divide-y divide-slate-200/75 rounded-lg">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse p-5" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-14 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            Bạn chưa có đơn hàng nào
          </p>
          <p className="mt-1 text-sm text-slate-700">
            Chọn một khóa học tiếng Anh phù hợp để bắt đầu hành trình học tập cùng English Lab AI.
          </p>
          <Link
            href="/courses"
            className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            Xem danh mục khóa học
          </Link>
        </div>
      ) : (
        /* 1 bề mặt kính phẳng chia hàng bằng divide-y (0 card rời rạc/lồng nhau) */
        <section className="liquid-glass divide-y divide-slate-200/75 overflow-hidden rounded-lg">
          {orders.map((order) => {
            const badge = getStatusBadge(order.status);
            return (
              <article
                key={order.orderId}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-white/35 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900">{order.orderCode}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>
                    <span className="rounded bg-slate-100/90 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {order.paymentMethod}
                    </span>
                  </div>

                  <h2 className="font-heading text-base font-semibold text-slate-900">
                    <Link
                      href={`/courses/${order.courseSlug}`}
                      className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      {order.courseTitle}
                    </Link>
                  </h2>

                  <p className="text-xs italic text-slate-700">
                    Tạo lúc: {formatDateTime(order.createdAt)}
                    {order.paidAt ? ` · Thanh toán: ${formatDateTime(order.paidAt)}` : ""}
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <p className="text-lg font-bold text-slate-900 tabular-nums sm:text-right">
                    {formatCurrencyVnd(order.totalAmount)}
                  </p>

                  {/* Thứ tự nút chuẩn Rule: [Chi tiết (Secondary — trái)] → [Hành động chính (Primary — phải)] */}
                  {order.status === "Paid" && order.isEnrolled ? (
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Link
                        href={`/orders/${order.orderId}`}
                        className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-slate-200 bg-white/75 px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:flex-initial"
                      >
                        Chi tiết
                      </Link>
                      <Link
                        href={`/learn/${order.courseId}`}
                        className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:flex-initial"
                      >
                        Vào học ngay
                      </Link>
                    </div>
                  ) : (
                    <Link
                      href={`/orders/${order.orderId}`}
                      className="inline-flex h-10 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:w-auto"
                    >
                      Thanh toán tiếp
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </section>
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
