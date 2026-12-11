"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminCard,
  AdminCardHeader,
  AdminPageHeader,
  AdminStatCard,
  IconBookOpen,
  IconChart,
  IconGraduationCap,
  IconSparkles,
  IconWallet,
} from "@/components/admin";
import { formatCurrencyVnd, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminDashboardResponse, AdminReportsResponse } from "@/types";

function getOrderStatusLabel(status: string): { label: string; variant: "emerald" | "amber" | "rose" | "neutral" } {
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
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-12 w-72 animate-pulse rounded-xl bg-slate-200/70" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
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
    <div className="space-y-6">
      <AdminPageHeader
        title="Dashboard tổng quan"
        description="Toàn cảnh doanh thu, học viên và hiệu quả khóa học trên SpeakFlow AI."
      />

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          label="Tổng doanh thu (Paid)"
          value={data.totalRevenue > 0 ? formatCurrencyVnd(data.totalRevenue) : "0 đ"}
          subtext={`${data.paidOrders} / ${data.totalOrders} đơn hàng đã thanh toán`}
          tone="emerald"
          icon={<IconWallet className="h-5 w-5" />}
        />

        <AdminStatCard
          label="Lượt học đang hiệu lực"
          value={enrolledCount.toLocaleString("vi-VN")}
          subtext={`${inProgressCount} đang học · ${completedCount} hoàn thành (${completionRate}%)`}
          tone="indigo"
          icon={<IconGraduationCap className="h-5 w-5" />}
        />

        <AdminStatCard
          label="Khóa học & Học viên"
          value={`${data.totalCourses} khóa · ${data.totalStudents} HV`}
          subtext={`${data.publishedCourses} đang xuất bản · ${data.activeStudents} HV hoạt động`}
          tone="sky"
          icon={<IconBookOpen className="h-5 w-5" />}
        />

        <AdminStatCard
          label="AI Gemini & Chứng chỉ"
          value={`${data.pendingAiDrafts} chờ duyệt`}
          subtext={`${data.totalCertificates} chứng chỉ hợp lệ đã cấp`}
          tone={data.pendingAiDrafts > 0 ? "amber" : "violet"}
          icon={<IconSparkles className="h-5 w-5" />}
        />
      </div>

      {/* Real-Data Analytics Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Revenue & Order Status Chart */}
        <AdminCard className="lg:col-span-7">
          <AdminCardHeader
            title="Biểu đồ doanh thu & trạng thái đơn hàng"
            subtitle="Số liệu thực tế từ các đơn hàng đã thanh toán (Paid)"
            action={
              <Link
                href="/admin/reports"
                className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
              >
                Xem báo cáo chi tiết →
              </Link>
            }
          />
          <div className="p-5">
            {revenuePeriods.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                <IconChart className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-600">
                  Chưa phát sinh giao dịch thanh toán thành công
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Biểu đồ sẽ tự động hiển thị khi có đơn hàng ở trạng thái Paid.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex h-48 items-end gap-3 rounded-xl bg-slate-50/70 px-4 pt-6 pb-3">
                  {revenuePeriods.map((item) => {
                    const heightPct = Math.max(12, Math.round((item.revenue / maxRevenue) * 100));
                    return (
                      <div
                        key={item.periodKey}
                        className="group flex flex-1 flex-col items-center justify-end gap-2 h-full"
                      >
                        <span className="text-[10px] font-semibold text-slate-500 opacity-85 transition group-hover:text-indigo-700 tabular-nums">
                          {item.paidOrderCount} đơn
                        </span>
                        <div className="flex w-full max-w-[44px] flex-1 items-end">
                          <div
                            title={`${item.periodLabel}: ${formatCurrencyVnd(item.revenue)} (${item.paidOrderCount} đơn)`}
                            className="w-full rounded-t-lg bg-gradient-to-t from-indigo-600 to-indigo-400 transition-all duration-200 group-hover:from-indigo-700 group-hover:to-violet-500"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="truncate text-[10px] font-medium text-slate-500">
                          {item.periodLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Order Status Pills */}
            {report && (
              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-4">
                {report.orderStatusBreakdown.map((item) => {
                  const meta = getOrderStatusLabel(item.status);
                  return (
                    <div
                      key={item.status}
                      className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5"
                    >
                      <AdminBadge variant={meta.variant} dot>
                        {meta.label}
                      </AdminBadge>
                      <p className="mt-1.5 text-sm font-bold text-slate-900 tabular-nums">
                        {item.count}{" "}
                        <span className="text-[11px] font-normal text-slate-500">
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
            title="Hiệu quả khóa học & tiến độ học viên"
            subtitle={`Tỷ lệ hoàn thành toàn hệ thống: ${report?.overallCompletionRatePercent ?? completionRate}%`}
            action={
              <Link
                href="/admin/courses"
                className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
              >
                Tất cả khóa học →
              </Link>
            }
          />
          <div className="p-5">
            {topCourses.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                <IconBookOpen className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-600">Chưa có khóa học nào</p>
              </div>
            ) : (
              <div className="space-y-4">
                {topCourses.map((course) => (
                  <div key={course.courseId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Link
                        href={`/admin/courses/${course.courseId}/content`}
                        className="truncate font-semibold text-slate-800 transition hover:text-indigo-600"
                      >
                        {course.courseTitle}
                      </Link>
                      <span className="shrink-0 font-semibold text-slate-600 tabular-nums">
                        {course.enrolledCount} HV ·{" "}
                        <span className="text-indigo-700">{course.completionRatePercent}%</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all"
                        style={{ width: `${Math.min(100, course.completionRatePercent)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {course.level} · {course.inProgressCount} đang học · {course.completedCount} hoàn thành
                      </span>
                      {course.quizAttemptCount > 0 && (
                        <span>TB bài thi: {course.averageQuizScorePercent}%</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
              <div className="rounded-xl bg-indigo-50/60 px-3.5 py-2.5">
                <p className="text-[11px] text-indigo-700">Lượt thi đã nộp</p>
                <p className="mt-0.5 text-base font-bold text-indigo-950 tabular-nums">
                  {report?.totalQuizAttempts ?? 0}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50/60 px-3.5 py-2.5">
                <p className="text-[11px] text-emerald-700">Tỷ lệ đạt bài kiểm tra</p>
                <p className="mt-0.5 text-base font-bold text-emerald-900 tabular-nums">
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
