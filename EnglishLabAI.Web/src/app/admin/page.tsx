"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminCard,
  AdminCardHeader,
  AdminPageHeader,
} from "@/components/admin";
import { ADMIN_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatCurrencyVnd, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminDashboardResponse, AdminReportsResponse } from "@/types";

function getOrderStatusLabel(status: string): {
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
    default:
      return { label: "Đã hủy", variant: "neutral" };
  }
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [report, setReport] = useState<AdminReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [summaryRes, reportRes] = await Promise.all([
          adminService.getDashboardSummary(),
          adminService.getReports().catch(() => null),
        ]);
        if (mounted) {
          setData(summaryRes);
          setReport(reportRes);
        }
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải số liệu tổng quan Dashboard.").message);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();

    const handleRealtime = () => {
      void load();
    };
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);

    return () => {
      mounted = false;
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 animate-pulse rounded-md bg-slate-200/70" />
        <div className="liquid-glass h-28 animate-pulse rounded-lg" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="liquid-glass h-72 animate-pulse rounded-lg lg:col-span-7" />
          <div className="liquid-glass h-72 animate-pulse rounded-lg lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return <AlertMessage variant="error" message={error || "Không có dữ liệu Dashboard."} />;
  }

  const enrolledCount = data.enrolledCount ?? 0;
  const inProgressCount = data.inProgressCount ?? 0;
  const completedCount = data.completedCount ?? 0;
  const completionRate =
    enrolledCount > 0 ? Math.round((completedCount / enrolledCount) * 100) : 0;

  const revenuePeriods = report?.revenueByPeriod.slice(-8) ?? [];
  const maxRevenue = Math.max(1, ...revenuePeriods.map((r) => r.revenue));
  const topCourses = (report?.courseReports ?? []).slice(0, 5);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Dashboard tổng quan"
        description="Toàn cảnh doanh thu, học viên và hiệu quả khóa học trên English Lab AI."
      />

      {/* Unified KPI Metric Strip — 1 bề mặt kính phẳng, đủ vạch chia đều 1px giữa mọi cột */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4">
          <Link
            href="/admin/orders"
            className="group block px-5 py-4 transition-colors hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:border-r sm:border-b sm:border-slate-200/80 xl:border-b-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Tổng doanh thu (Paid)
              </span>
            </div>
            <p className="font-heading mt-2.5 truncate text-[26px] leading-tight font-bold tracking-tight text-slate-900 tabular-nums transition-colors group-hover:text-blue-700">
              {data.totalRevenue > 0 ? formatCurrencyVnd(data.totalRevenue) : "0 đ"}
            </p>
            <p className="mt-1.5 text-xs text-slate-700">
              {data.paidOrders} / {data.totalOrders} đơn hàng đã thanh toán
            </p>
          </Link>

          <Link
            href="/admin/reports"
            className="group block px-5 py-4 transition-colors hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:border-b sm:border-slate-200/80 xl:border-r xl:border-b-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <span className="h-2 w-2 rounded-full bg-blue-700" />
                Lượt học đang hiệu lực
              </span>
            </div>
            <p className="font-heading mt-2.5 truncate text-[26px] leading-tight font-bold tracking-tight text-slate-900 tabular-nums transition-colors group-hover:text-blue-700">
              {enrolledCount.toLocaleString("vi-VN")}
            </p>
            <p className="mt-1.5 text-xs text-slate-700">
              {inProgressCount} đang học · {completedCount} hoàn thành ({completionRate}%)
            </p>
          </Link>

          <Link
            href="/admin/courses"
            className="group block px-5 py-4 transition-colors hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:border-r sm:border-slate-200/80"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <span className="h-2 w-2 rounded-full bg-blue-700" />
                Khóa học &amp; Học viên
              </span>
            </div>
            <p className="font-heading mt-2.5 truncate text-[26px] leading-tight font-bold tracking-tight text-slate-900 tabular-nums transition-colors group-hover:text-blue-700">
              {data.totalCourses} khóa · {data.totalStudents} HV
            </p>
            <p className="mt-1.5 text-xs text-slate-700">
              {data.publishedCourses} đang xuất bản · {data.activeStudents} HV hoạt động
            </p>
          </Link>

          <Link
            href="/admin/ai-questions"
            className="group block px-5 py-4 transition-colors hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <span
                  className={`h-2 w-2 rounded-full ${
                    data.pendingAiDrafts > 0 ? "bg-amber-700" : "bg-blue-700"
                  }`}
                />
                AI Gemini &amp; Chứng chỉ
              </span>
              {data.pendingAiDrafts > 0 && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-amber-800 uppercase">
                  Cần duyệt
                </span>
              )}
            </div>
            <p className="font-heading mt-2.5 truncate text-[26px] leading-tight font-bold tracking-tight text-slate-900 tabular-nums transition-colors group-hover:text-blue-700">
              {data.pendingAiDrafts} chờ duyệt
            </p>
            <p className="mt-1.5 text-xs text-slate-700">
              {data.totalCertificates} chứng chỉ hợp lệ đã cấp
            </p>
          </Link>
        </div>
      </section>

      {/* Real-Data Analytics Row — 0 nested cards, phân tách thuần bằng khoảng trắng & đường kẻ mảnh 1px */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Revenue & Order Status */}
        <AdminCard className="lg:col-span-7">
          <AdminCardHeader
            title="Biểu đồ doanh thu & trạng thái đơn hàng"
            subtitle="Số liệu thực tế từ các đơn hàng đã thanh toán (Paid)"
            action={
              <Link
                href="/admin/reports"
                className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Xem báo cáo chi tiết
              </Link>
            }
          />
          <div className="px-5 py-5">
            {revenuePeriods.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-900">
                  Chưa phát sinh giao dịch thanh toán thành công
                </p>
                <p className="mt-1 text-xs text-slate-700">
                  Biểu đồ sẽ tự động hiển thị khi có đơn hàng ở trạng thái Paid.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto pb-1">
                <div className="flex h-48 min-w-[320px] items-end gap-3 border-b border-slate-200/75 px-2 pt-4 pb-2">
                  {revenuePeriods.map((item) => {
                    const heightPct = Math.max(12, Math.round((item.revenue / maxRevenue) * 100));
                    return (
                      <div
                        key={item.periodKey}
                        className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
                      >
                        <span className="text-[11px] font-medium text-slate-700 transition-colors group-hover:text-blue-700 tabular-nums">
                          {item.paidOrderCount} đơn
                        </span>
                        <div className="flex w-full max-w-[40px] flex-1 items-end">
                          <div
                            title={`${item.periodLabel}: ${formatCurrencyVnd(item.revenue)} (${item.paidOrderCount} đơn)`}
                            className="w-full rounded-t bg-blue-700 transition-colors duration-150 group-hover:bg-blue-800"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="truncate text-[11px] text-slate-700">
                          {item.periodLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Order Status Breakdown — Mobile-First 1 cột → 2 cột (sm) → 4 cột (lg) với vạch chia đều */}
            {report && (
              <div className="mt-5 grid grid-cols-1 divide-y divide-slate-200/70 border-t border-slate-200/75 pt-4 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
                {report.orderStatusBreakdown.map((item, idx) => {
                  const meta = getOrderStatusLabel(item.status);
                  const borderClass =
                    idx === 0
                      ? "sm:border-r sm:border-b sm:border-slate-200/70 lg:border-b-0"
                      : idx === 1
                        ? "sm:border-b sm:border-slate-200/70 lg:border-r lg:border-b-0"
                        : idx === 2
                          ? "sm:border-r sm:border-slate-200/70"
                          : "";
                  return (
                    <div
                      key={item.status}
                      className={`py-2.5 sm:px-3 sm:py-2.5 lg:py-0 ${idx === 0 ? "sm:pl-0" : ""} ${borderClass}`}
                    >
                      <AdminBadge variant={meta.variant} dot>
                        {meta.label}
                      </AdminBadge>
                      <p className="mt-2 text-base font-bold text-slate-900 tabular-nums">
                        {item.count}{" "}
                        <span className="text-xs font-normal text-slate-700">
                          ({item.percentage}%)
                        </span>
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </AdminCard>

        {/* Course Performance & Learner Progress */}
        <AdminCard className="lg:col-span-5">
          <AdminCardHeader
            title="Hiệu quả khóa học & tiến độ"
            subtitle={`Tỷ lệ hoàn thành toàn hệ thống: ${report?.overallCompletionRatePercent ?? completionRate}%`}
            action={
              <Link
                href="/admin/courses"
                className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Tất cả khóa học
              </Link>
            }
          />
          <div className="px-5 py-5">
            {topCourses.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-900">Chưa có khóa học nào</p>
                <p className="mt-1 text-xs text-slate-700">
                  Khóa học đã tạo sẽ hiển thị tỷ lệ hoàn thành tại đây.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70">
                {topCourses.map((course) => (
                  <div key={course.courseId} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Link
                        href={`/admin/courses/${course.courseId}/content`}
                        className="truncate font-semibold text-slate-900 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        {course.courseTitle}
                      </Link>
                      <span className="shrink-0 font-semibold text-slate-700 tabular-nums">
                        {course.enrolledCount} HV ·{" "}
                        <span className="text-blue-700">{course.completionRatePercent}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full bg-blue-700 transition-all"
                        style={{ width: `${Math.min(100, course.completionRatePercent)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-700">
                      <span>
                        {course.level} · {course.inProgressCount} đang học · {course.completedCount}{" "}
                        hoàn thành
                      </span>
                      {course.quizAttemptCount > 0 && (
                        <span>TB bài thi: {course.averageQuizScorePercent}%</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Flat Quiz Summary Strip — 0 nested sub-cards */}
            <div className="mt-5 grid grid-cols-2 divide-x divide-slate-200/75 border-t border-slate-200/75 pt-4">
              <div className="pr-4">
                <p className="text-xs font-medium text-slate-700">Lượt thi đã nộp</p>
                <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                  {report?.totalQuizAttempts ?? 0}
                </p>
              </div>
              <div className="pl-4">
                <p className="text-xs font-medium text-slate-700">Tỷ lệ đạt bài kiểm tra</p>
                <p className="mt-1 text-lg font-bold text-emerald-600 tabular-nums">
                  {report?.quizPassRatePercent ?? 0}%
                </p>
              </div>
            </div>
          </div>
        </AdminCard>
      </div>
    </div>
  );
}
