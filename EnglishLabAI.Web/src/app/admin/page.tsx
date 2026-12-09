"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminDashboardResponse } from "@/types";

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await adminService.getDashboardSummary();
        if (mounted) setData(res);
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải số liệu tổng quan Dashboard.").message);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return <AlertMessage variant="error" message={error || "Không có dữ liệu Dashboard."} />;
  }

  const enrolledCount = data.enrolledCount ?? 0;
  const inProgressCount = data.inProgressCount ?? 0;
  const completedCount = data.completedCount ?? 0;

  const coreMetricCards = [
    {
      label: "Tổng doanh thu (Đơn đã thanh toán)",
      value: data.totalRevenue > 0 ? formatCurrencyVnd(data.totalRevenue) : "0 đ",
      sub: `${data.paidOrders} đơn đã thanh toán / ${data.totalOrders} tổng đơn hàng`,
      accent: "border-l-emerald-600",
      valueClass: "text-emerald-700",
    },
    {
      label: "Học viên đang học",
      value: inProgressCount.toLocaleString("vi-VN"),
      sub: `Trong tổng số ${enrolledCount.toLocaleString("vi-VN")} lượt đăng ký đang hiệu lực`,
      accent: "border-l-amber-500",
      valueClass: "text-amber-700",
    },
    {
      label: "Học viên đã hoàn thành khóa học",
      value: completedCount.toLocaleString("vi-VN"),
      sub: `${data.totalCertificates.toLocaleString("vi-VN")} chứng chỉ hợp lệ đã cấp`,
      accent: "border-l-indigo-600",
      valueClass: "text-indigo-700",
    },
  ];

  const kpiCards = [
    {
      label: "Tài khoản học viên",
      value: data.totalStudents.toLocaleString("vi-VN"),
      sub: `${data.activeStudents} hoạt động · ${data.lockedStudents} bị khóa`,
      accent: "border-l-slate-500",
    },
    {
      label: "Khóa học LMS",
      value: data.totalCourses.toLocaleString("vi-VN"),
      sub: `${data.publishedCourses} đang hiển thị công khai`,
      accent: "border-l-sky-600",
    },
    {
      label: "Câu hỏi AI chờ duyệt",
      value: `${data.pendingAiDrafts} bản nháp`,
      sub: "Từ Google Gemini AI chờ Admin kiểm duyệt",
      accent: "border-l-violet-600",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard tổng quan</h1>
          <p className="mt-1 text-sm text-slate-600">
            Thống kê Doanh thu – Đang học – Đã hoàn thành và nhật ký thao tác quản trị SpeakFlow AI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/courses/new"
            className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            + Tạo khóa học mới
          </Link>
          <Link
            href="/admin/orders"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Đơn hàng &amp; Chứng chỉ
          </Link>
          <Link
            href="/admin/users"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Quản lý học viên
          </Link>
        </div>
      </div>

      {/* 3 Core LMS Metrics: Doanh thu - Đang học - Đã hoàn thành */}
      <div className="grid gap-4 md:grid-cols-3">
        {coreMetricCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border border-slate-200 border-l-4 ${card.accent} bg-white p-5 shadow-2xs`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {card.label}
            </p>
            <p className={`mt-2 text-2xl font-extrabold ${card.valueClass}`}>{card.value}</p>
            <p className="mt-1 text-xs text-slate-600">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Secondary Operational KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border border-slate-200 border-l-4 ${card.accent} bg-white p-5 shadow-2xs`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {card.label}
            </p>
            <p className="mt-2 text-xl font-bold text-slate-900">{card.value}</p>
            <p className="mt-1 text-xs text-slate-600">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Recent Audit Logs */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Nhật ký hoạt động quản trị gần đây (8 thao tác mới nhất)
          </h2>
        </div>

        {data.recentAuditLogs.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            Chưa có nhật ký thao tác quản trị nào được ghi nhận.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Quản trị viên</th>
                  <th className="px-4 py-3">Hành động</th>
                  <th className="px-4 py-3">Đối tượng</th>
                  <th className="px-4 py-3">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentAuditLogs.map((log) => (
                  <tr key={log.logId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500">#{log.logId}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{log.adminName}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {log.objectType}
                      {log.objectId ? ` #${log.objectId}` : ""}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
