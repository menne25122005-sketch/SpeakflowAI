"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminEmptyState,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminSelect,
  AdminStatCard,
  AdminTableContainer,
  AdminTableSkeleton,
  IconBookOpen,
  IconChart,
  IconCheck,
  IconClock,
  IconGraduationCap,
  IconQuiz,
  IconUsers,
  IconWallet,
} from "@/components/admin";
import { formatCurrencyVnd, parseApiError } from "@/lib/format";
import { adminService, courseService } from "@/services";
import type { AdminCourseListItemResponse, AdminReportsResponse } from "@/types";

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function computePreviousPeriod(
  fromDateStr: string,
  toDateStr: string,
): { prevFrom: string; prevTo: string; days: number } | null {
  if (!fromDateStr || !toDateStr) return null;
  const from = new Date(`${fromDateStr}T00:00:00`);
  const to = new Date(`${toDateStr}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return null;

  const diffDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1);
  const prevEnd = new Date(from);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (diffDays - 1));

  return {
    prevFrom: toDateInputValue(prevStart),
    prevTo: toDateInputValue(prevEnd),
    days: diffDays,
  };
}

function getOrderStatusMeta(status: string): {
  label: string;
  barClass: string;
  variant: "emerald" | "amber" | "rose" | "neutral";
} {
  switch (status) {
    case "Paid":
      return { label: "Đã thanh toán", barClass: "bg-emerald-500", variant: "emerald" };
    case "Pending":
      return { label: "Chờ thanh toán", barClass: "bg-amber-400", variant: "amber" };
    case "Failed":
      return { label: "Thất bại", barClass: "bg-rose-500", variant: "rose" };
    default:
      return { label: "Đã hủy", barClass: "bg-slate-400", variant: "neutral" };
  }
}

export default function AdminReportsPage() {
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [courseId, setCourseId] = useState("");
  const [activePreset, setActivePreset] = useState<number | null>(null);
  const [dateValidationError, setDateValidationError] = useState<string | null>(null);

  const [report, setReport] = useState<AdminReportsResponse | null>(null);
  const [prevReport, setPrevReport] = useState<AdminReportsResponse | null>(null);
  const [prevRangeLabel, setPrevRangeLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadReports = useCallback(async (fDate: string, tDate: string, cId: string) => {
    if (fDate && tDate && fDate > tDate) {
      setDateValidationError("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }

    setDateValidationError(null);
    setLoading(true);
    setError(null);

    const prevPeriod = computePreviousPeriod(fDate, tDate);
    const courseIdNum = cId ? Number(cId) : undefined;

    try {
      const [currentRes, previousRes] = await Promise.all([
        adminService.getReports({
          fromDate: fDate || undefined,
          toDate: tDate || undefined,
          courseId: courseIdNum,
        }),
        prevPeriod
          ? adminService
              .getReports({
                fromDate: prevPeriod.prevFrom,
                toDate: prevPeriod.prevTo,
                courseId: courseIdNum,
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      setReport(currentRes);
      setPrevReport(previousRes);
      setPrevRangeLabel(
        prevPeriod ? `${prevPeriod.prevFrom} → ${prevPeriod.prevTo} (${prevPeriod.days} ngày)` : null,
      );
    } catch (err) {
      setError(parseApiError(err, "Không thể tải báo cáo thống kê.").message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReports("", "", "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReports]);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    void loadReports(fromDate, toDate, courseId);
  }

  function applyQuickDays(days: number | null) {
    setActivePreset(days);
    setDateValidationError(null);
    if (days === null) {
      setFromDate("");
      setToDate("");
      void loadReports("", "", courseId);
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    const f = toDateInputValue(start);
    const t = toDateInputValue(end);
    setFromDate(f);
    setToDate(t);
    void loadReports(f, t, courseId);
  }

  // Computed real chart datasets from API response
  const [courseReportPage, setCourseReportPage] = useState(1);
  const COURSE_REPORT_PAGE_SIZE = 10;

  const courseReportTotalPages = Math.max(
    1,
    Math.ceil((report?.courseReports.length ?? 0) / COURSE_REPORT_PAGE_SIZE),
  );
  const safeCourseReportPage = Math.min(courseReportPage, courseReportTotalPages);
  const pagedCourseReports = useMemo(() => {
    if (!report) return [];
    const start = (safeCourseReportPage - 1) * COURSE_REPORT_PAGE_SIZE;
    return report.courseReports.slice(start, start + COURSE_REPORT_PAGE_SIZE);
  }, [report, safeCourseReportPage]);

  const maxPeriodRevenue = useMemo(
    () => (report ? Math.max(1, ...report.revenueByPeriod.map((p) => p.revenue)) : 1),
    [report],
  );

  const maxPeriodOrders = useMemo(
    () => (report ? Math.max(1, ...report.revenueByPeriod.map((p) => p.paidOrderCount)) : 1),
    [report],
  );

  const revenueByCourse = useMemo(() => {
    if (!report) return [];
    return [...report.courseReports]
      .filter((c) => c.revenue > 0 || c.paidOrders > 0)
      .sort((a, b) => b.revenue - a.revenue);
  }, [report]);

  const maxCourseRevenue = useMemo(
    () => Math.max(1, ...revenueByCourse.map((c) => c.revenue)),
    [revenueByCourse],
  );

  const enrolledCourseReports = useMemo(() => {
    if (!report) return [];
    return [...report.courseReports]
      .filter((c) => c.enrolledCount > 0)
      .sort((a, b) => b.enrolledCount - a.enrolledCount);
  }, [report]);

  const quizCourseReports = useMemo(() => {
    if (!report) return [];
    return [...report.courseReports]
      .filter((c) => c.quizAttemptCount > 0)
      .sort((a, b) => b.quizAttemptCount - a.quizAttemptCount);
  }, [report]);

  const revenueComparison = useMemo(() => {
    if (!report || !prevReport) return null;
    const diff = report.totalPaidRevenue - prevReport.totalPaidRevenue;
    const pct =
      prevReport.totalPaidRevenue > 0
        ? Math.round((diff / prevReport.totalPaidRevenue) * 1000) / 10
        : report.totalPaidRevenue > 0
          ? 100
          : 0;
    const orderDiff = report.paidOrders - prevReport.paidOrders;
    return {
      currentRevenue: report.totalPaidRevenue,
      previousRevenue: prevReport.totalPaidRevenue,
      diff,
      pct,
      orderDiff,
      previousOrders: prevReport.paidOrders,
    };
  }, [report, prevReport]);

  const quizFailRatePercent = report
    ? report.totalQuizAttempts > 0
      ? Math.max(0, Math.round((100 - report.quizPassRatePercent) * 10) / 10)
      : 0
    : 0;

  return (
    <div className="space-y-6">
      {/* Header + Xuất báo cáo (vị trí giao diện sẵn sàng, ghi rõ chưa có API) */}
      <AdminPageHeader
        title="Báo cáo và thống kê"
        description="Phân tích doanh thu thực tế (Paid), tình hình đơn hàng, tiến độ học tập và kết quả bài kiểm tra trắc nghiệm."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              disabled
              title="Backend hiện chưa triển khai API xuất file Excel"
            >
              <span>Xuất Excel</span>
              <AdminBadge variant="neutral" className="text-[10px]">
                Chưa có API
              </AdminBadge>
            </AdminButton>
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              disabled
              title="Backend hiện chưa triển khai API xuất file PDF"
            >
              <span>Xuất PDF</span>
              <AdminBadge variant="neutral" className="text-[10px]">
                Chưa có API
              </AdminBadge>
            </AdminButton>
          </div>
        }
      />

      {/* Bộ lọc đồng bộ cho toàn bộ KPI & Biểu đồ */}
      <AdminCard className="p-4 sm:p-5">
        <form onSubmit={handleFilterSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">Khoảng thời gian nhanh:</span>
            {[
              { label: "Tất cả", days: null },
              { label: "7 ngày qua", days: 7 },
              { label: "30 ngày qua", days: 30 },
              { label: "90 ngày qua", days: 90 },
            ].map((preset) => {
              const isSelected = activePreset === preset.days;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickDays(preset.days)}
                  className={`rounded-full px-3 py-1 font-semibold transition ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">Từ ngày</label>
              <AdminInput
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => {
                  setActivePreset(-1);
                  setDateValidationError(null);
                  setFromDate(e.target.value);
                }}
              />
            </div>
            <div className="md:col-span-3">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">Đến ngày</label>
              <AdminInput
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => {
                  setActivePreset(-1);
                  setDateValidationError(null);
                  setToDate(e.target.value);
                }}
              />
            </div>
            <div className="md:col-span-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">Khóa học</label>
              <AdminSelect value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                <option value="">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>
            <div className="flex items-end md:col-span-2">
              <AdminButton type="submit" size="md" loading={loading} className="w-full">
                Xem báo cáo
              </AdminButton>
            </div>
          </div>

          {dateValidationError && (
            <AlertMessage
              variant="error"
              message={dateValidationError}
              onClose={() => setDateValidationError(null)}
            />
          )}
        </form>
      </AdminCard>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {loading || !report ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
          <AdminTableSkeleton rows={5} columns={6} />
        </div>
      ) : (
        <>
          {/* ==================== KPI TỔNG QUAN ==================== */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminStatCard
              label="Doanh thu thực tế (Paid)"
              value={report.totalPaidRevenue > 0 ? formatCurrencyVnd(report.totalPaidRevenue) : "0 đ"}
              subtext={`${report.paidOrders} / ${report.totalOrders} đơn đã thanh toán`}
              tone="emerald"
              icon={<IconWallet className="h-5 w-5" />}
            />
            <AdminStatCard
              label="Tỷ lệ hoàn thành khóa học"
              value={`${report.overallCompletionRatePercent}%`}
              subtext={`${report.totalCompleted} hoàn thành · ${report.totalInProgress} đang học (${report.totalEnrolled} lượt)`}
              tone="indigo"
              icon={<IconGraduationCap className="h-5 w-5" />}
            />
            <AdminStatCard
              label="Điểm trung bình bài thi"
              value={`${report.averageQuizScorePercent}%`}
              subtext={`Trên tổng ${report.totalQuizAttempts} lượt nộp bài`}
              tone="sky"
              icon={<IconQuiz className="h-5 w-5" />}
            />
            <AdminStatCard
              label="Tỷ lệ đạt bài kiểm tra"
              value={`${report.quizPassRatePercent}%`}
              subtext="Theo ngưỡng điểm đạt của từng đề thi"
              tone="amber"
              icon={<IconChart className="h-5 w-5" />}
            />
          </div>

          {/* ==================== PHẦN 1: PHÂN TÍCH DOANH THU & ĐƠN HÀNG ==================== */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  1. Phân tích doanh thu &amp; đơn hàng
                </h2>
                <p className="text-xs text-slate-500">
                  Doanh thu chỉ tính các đơn hàng thanh toán thành công (Paid), loại trừ đơn chờ thanh toán và thất bại.
                </p>
              </div>
              {revenueComparison && prevRangeLabel && (
                <AdminBadge
                  variant={
                    revenueComparison.diff > 0
                      ? "emerald"
                      : revenueComparison.diff < 0
                        ? "rose"
                        : "neutral"
                  }
                >
                  So với kỳ trước ({prevRangeLabel}):{" "}
                  {revenueComparison.diff > 0 ? "+" : ""}
                  {revenueComparison.pct}% ({revenueComparison.diff >= 0 ? "+" : ""}
                  {formatCurrencyVnd(revenueComparison.diff)})
                </AdminBadge>
              )}
            </div>

            {/* So sánh giữa 2 kỳ (khi có khoảng thời gian) */}
            {revenueComparison && prevRangeLabel && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <p className="text-xs font-medium text-emerald-800">Doanh thu kỳ đang xem</p>
                  <p className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                    {revenueComparison.currentRevenue > 0
                      ? formatCurrencyVnd(revenueComparison.currentRevenue)
                      : "0 đ"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-emerald-700">
                    {report.paidOrders} đơn thanh toán thành công
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Doanh thu kỳ liền trước</p>
                  <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                    {revenueComparison.previousRevenue > 0
                      ? formatCurrencyVnd(revenueComparison.previousRevenue)
                      : "0 đ"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {prevRangeLabel} · {revenueComparison.previousOrders} đơn Paid
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Chênh lệch doanh thu &amp; đơn Paid</p>
                  <p
                    className={`mt-1 text-xl font-bold tabular-nums ${
                      revenueComparison.diff > 0
                        ? "text-emerald-700"
                        : revenueComparison.diff < 0
                          ? "text-rose-700"
                          : "text-slate-700"
                    }`}
                  >
                    {revenueComparison.diff > 0 ? "+" : ""}
                    {revenueComparison.pct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Đơn Paid: {revenueComparison.orderDiff >= 0 ? "+" : ""}
                    {revenueComparison.orderDiff} đơn so với kỳ trước
                  </p>
                </div>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Doanh thu & Số đơn Paid theo ngày/tháng */}
              <AdminCard className="lg:col-span-7">
                <AdminCardHeader
                  title={`Doanh thu & Số đơn Paid theo ${report.groupBy === "month" ? "tháng" : "ngày"}`}
                  subtitle="Biểu đồ kết hợp doanh thu (Paid) và số lượng đơn hàng thành công theo mốc thời gian"
                  action={
                    <AdminBadge variant="neutral">
                      {report.revenueByPeriod.length} mốc thời gian
                    </AdminBadge>
                  }
                />
                <div className="p-5">
                  {report.revenueByPeriod.length === 0 ? (
                    <AdminEmptyState
                      icon={<IconChart className="h-6 w-6" />}
                      title="Chưa phát sinh doanh thu trong khoảng thời gian này"
                      description="Thử mở rộng khoảng ngày hoặc chọn tất cả khóa học để xem dữ liệu."
                    />
                  ) : (
                    <div className="space-y-4">
                      {report.revenueByPeriod.map((item) => {
                        const revPct = Math.max(
                          4,
                          Math.round((item.revenue / maxPeriodRevenue) * 100),
                        );
                        const orderPct = Math.max(
                          4,
                          Math.round((item.paidOrderCount / maxPeriodOrders) * 100),
                        );
                        return (
                          <div key={item.periodKey} className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-800">
                                {item.periodLabel}
                              </span>
                              <span className="tabular-nums">
                                <strong className="text-emerald-700">
                                  {formatCurrencyVnd(item.revenue)}
                                </strong>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span className="font-semibold text-indigo-700">
                                  {item.paidOrderCount} đơn Paid
                                </span>
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all"
                                  style={{ width: `${revPct}%` }}
                                />
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-indigo-400 transition-all"
                                  style={{ width: `${orderPct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-4 rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500" />
                          Doanh thu (Paid)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-1.5 w-4 rounded-full bg-indigo-400" />
                          Số lượng đơn Paid
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </AdminCard>

              {/* Tỷ trọng trạng thái đơn hàng */}
              <AdminCard className="lg:col-span-5">
                <AdminCardHeader
                  title="Tỷ trọng trạng thái đơn hàng"
                  subtitle={`Tổng cộng ${report.totalOrders} đơn hàng trong phạm vi lọc`}
                />
                <div className="space-y-4 p-5">
                  {report.totalOrders === 0 ? (
                    <AdminEmptyState
                      icon={<IconWallet className="h-6 w-6" />}
                      title="Chưa có đơn hàng nào"
                      description="Chưa có giao dịch đặt mua khóa học trong khoảng thời gian đã chọn."
                    />
                  ) : (
                    report.orderStatusBreakdown.map((row) => {
                      const meta = getOrderStatusMeta(row.status);
                      return (
                        <div key={row.status} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <AdminBadge variant={meta.variant} dot>
                              {meta.label}
                            </AdminBadge>
                            <span className="text-slate-600 tabular-nums">
                              <strong className="text-slate-900">{row.count}</strong> đơn (
                              {row.percentage}%) ·{" "}
                              <strong className="text-slate-900">
                                {row.totalAmount > 0 ? formatCurrencyVnd(row.totalAmount) : "0 đ"}
                              </strong>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${meta.barClass}`}
                              style={{ width: `${Math.min(100, row.percentage)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </AdminCard>
            </div>

            {/* Doanh thu theo khóa học */}
            <AdminCard>
              <AdminCardHeader
                title="Doanh thu theo khóa học (Paid)"
                subtitle="Xếp hạng đóng góp doanh thu thực tế giữa các khóa học"
              />
              <div className="p-5">
                {revenueByCourse.length === 0 ? (
                  <AdminEmptyState
                    icon={<IconBookOpen className="h-6 w-6" />}
                    title="Chưa có khóa học nào phát sinh doanh thu Paid"
                    description="Doanh thu theo từng khóa học sẽ hiển thị khi có đơn hàng thanh toán thành công."
                  />
                ) : (
                  <div className="space-y-3.5">
                    {revenueByCourse.map((c) => {
                      const pct = Math.max(5, Math.round((c.revenue / maxCourseRevenue) * 100));
                      return (
                        <div key={c.courseId} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">
                              {c.courseTitle}{" "}
                              <span className="font-normal text-slate-400">({c.level})</span>
                            </span>
                            <span className="font-bold text-emerald-700 tabular-nums">
                              {formatCurrencyVnd(c.revenue)}{" "}
                              <span className="font-normal text-slate-500">
                                ({c.paidOrders} đơn Paid)
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </AdminCard>
          </section>

          {/* ==================== PHẦN 2: PHÂN TÍCH HỌC TẬP ==================== */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">2. Phân tích học tập</h2>
              <p className="text-xs text-slate-500">
                Tổng hợp lượt đăng ký khóa học, số lượt đang học, hoàn thành và tỷ lệ hoàn thành theo khóa học.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <AdminStatCard
                label="Tổng lượt đăng ký"
                value={report.totalEnrolled.toLocaleString("vi-VN")}
                subtext="Quyền học đang hiệu lực"
                tone="indigo"
                icon={<IconUsers className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Số lượt đang học"
                value={report.totalInProgress.toLocaleString("vi-VN")}
                subtext="Chưa hoàn thành 100%"
                tone="amber"
                icon={<IconClock className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Số lượt hoàn thành"
                value={report.totalCompleted.toLocaleString("vi-VN")}
                subtext="Hoàn thành 100% / có chứng chỉ"
                tone="emerald"
                icon={<IconCheck className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Tỷ lệ hoàn thành"
                value={`${report.overallCompletionRatePercent}%`}
                subtext="Hoàn thành / Tổng đăng ký"
                tone="violet"
                icon={<IconGraduationCap className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Tiến độ học tập TB"
                value="—"
                subtext="API báo cáo chưa trả về chỉ số này"
                tone="slate"
                icon={<IconChart className="h-5 w-5" />}
              />
            </div>

            <AdminCard>
              <AdminCardHeader
                title="Biểu đồ đăng ký & hoàn thành theo khóa học"
                subtitle="So sánh số lượt đang học và hoàn thành trên từng khóa học"
              />
              <div className="p-5">
                {enrolledCourseReports.length === 0 ? (
                  <AdminEmptyState
                    icon={<IconGraduationCap className="h-6 w-6" />}
                    title="Chưa có lượt đăng ký khóa học trong phạm vi lọc"
                    description="Dữ liệu tiến độ hoàn thành sẽ hiển thị khi có học viên đăng ký khóa học."
                  />
                ) : (
                  <div className="space-y-4">
                    {enrolledCourseReports.map((c) => {
                      const completedPct = Math.min(100, c.completionRatePercent);
                      const inProgressPct = Math.max(0, 100 - completedPct);
                      return (
                        <div key={c.courseId} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">{c.courseTitle}</span>
                            <span className="text-slate-600 tabular-nums">
                              <strong className="text-slate-900">{c.enrolledCount}</strong> lượt ·{" "}
                              <span className="font-semibold text-emerald-700">
                                {c.completedCount} hoàn thành ({c.completionRatePercent}%)
                              </span>{" "}
                              ·{" "}
                              <span className="font-semibold text-amber-700">
                                {c.inProgressCount} đang học
                              </span>
                            </span>
                          </div>
                          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                            {completedPct > 0 && (
                              <div
                                className="h-full bg-emerald-500 transition-all"
                                style={{ width: `${completedPct}%` }}
                              />
                            )}
                            {inProgressPct > 0 && (
                              <div
                                className="h-full bg-amber-400 transition-all"
                                style={{ width: `${inProgressPct}%` }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        Đã hoàn thành
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                        Đang học
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </AdminCard>
          </section>

          {/* ==================== PHẦN 3: PHÂN TÍCH BÀI KIỂM TRA ==================== */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                3. Phân tích kết quả bài kiểm tra
              </h2>
              <p className="text-xs text-slate-500">
                Thống kê lượt nộp bài, điểm trung bình, tỷ lệ đạt và so sánh kết quả kiểm tra giữa các khóa học.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <AdminStatCard
                label="Tổng lượt làm bài"
                value={report.totalQuizAttempts.toLocaleString("vi-VN")}
                subtext="Lượt đã nộp (Submitted)"
                tone="indigo"
                icon={<IconQuiz className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Điểm trung bình"
                value={`${report.averageQuizScorePercent}%`}
                subtext="Điểm phần trăm trung bình"
                tone="sky"
                icon={<IconChart className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Tỷ lệ đạt bài kiểm tra"
                value={`${report.quizPassRatePercent}%`}
                subtext="Theo ngưỡng PassScore"
                tone="emerald"
                icon={<IconCheck className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Số lượt đạt"
                value={report.totalQuizAttempts === 0 ? "0" : "—"}
                subtext={
                  report.totalQuizAttempts === 0
                    ? "Chưa phát sinh lượt thi"
                    : "API chưa tách số lượt đạt"
                }
                tone="emerald"
                icon={<IconCheck className="h-5 w-5" />}
              />
              <AdminStatCard
                label="Số lượt không đạt"
                value={report.totalQuizAttempts === 0 ? "0" : "—"}
                subtext={
                  report.totalQuizAttempts === 0
                    ? "Chưa phát sinh lượt thi"
                    : "API chưa tách số lượt không đạt"
                }
                tone="rose"
                icon={<IconClock className="h-5 w-5" />}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Phân bố kết quả kiểm tra (Đạt / Không đạt) */}
              <AdminCard className="lg:col-span-5">
                <AdminCardHeader
                  title="Phân bố kết quả kiểm tra"
                  subtitle="Tỷ trọng đạt và không đạt trên tổng lượt nộp bài"
                />
                <div className="p-5">
                  {report.totalQuizAttempts === 0 ? (
                    <AdminEmptyState
                      icon={<IconQuiz className="h-6 w-6" />}
                      title="Chưa có lượt làm bài kiểm tra"
                      description="Biểu đồ phân bố kết quả sẽ tự động hiển thị khi học viên nộp bài kiểm tra."
                    />
                  ) : (
                    <div className="space-y-5">
                      <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
                        {report.quizPassRatePercent > 0 && (
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${Math.min(100, report.quizPassRatePercent)}%` }}
                          />
                        )}
                        {quizFailRatePercent > 0 && (
                          <div
                            className="h-full bg-rose-500 transition-all"
                            style={{ width: `${Math.min(100, quizFailRatePercent)}%` }}
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                          <p className="font-semibold text-emerald-800">Tỷ lệ Đạt</p>
                          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                            {report.quizPassRatePercent}%
                          </p>
                        </div>
                        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                          <p className="font-semibold text-rose-800">Tỷ lệ Không đạt</p>
                          <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
                            {quizFailRatePercent}%
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </AdminCard>

              {/* So sánh kết quả kiểm tra giữa các khóa học */}
              <AdminCard className="lg:col-span-7">
                <AdminCardHeader
                  title="So sánh kết quả kiểm tra giữa các khóa học"
                  subtitle="Điểm trung bình và tỷ lệ đạt của từng khóa học có lượt thi"
                />
                <div className="p-5">
                  {quizCourseReports.length === 0 ? (
                    <AdminEmptyState
                      icon={<IconChart className="h-6 w-6" />}
                      title="Chưa có dữ liệu bài thi theo khóa học"
                      description="Các khóa học có học viên nộp bài kiểm tra sẽ được so sánh tại đây."
                    />
                  ) : (
                    <div className="space-y-4">
                      {quizCourseReports.map((c) => (
                        <div key={c.courseId} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">{c.courseTitle}</span>
                            <span className="tabular-nums">
                              <span className="text-slate-500">{c.quizAttemptCount} lượt · </span>
                              <strong className="text-sky-700">
                                Điểm TB {c.averageQuizScorePercent}%
                              </strong>
                              <span className="mx-1 text-slate-300">·</span>
                              <strong className="text-emerald-700">
                                Đạt {c.quizPassRatePercent}%
                              </strong>
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-sky-500"
                                style={{ width: `${Math.min(100, c.averageQuizScorePercent)}%` }}
                              />
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-emerald-500"
                                style={{ width: `${Math.min(100, c.quizPassRatePercent)}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-4 rounded-full bg-sky-500" />
                          Điểm trung bình (%)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-4 rounded-full bg-emerald-500" />
                          Tỷ lệ đạt (%)
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </AdminCard>
            </div>
          </section>

          {/* ==================== BẢNG CHI TIẾT THEO TỪNG KHÓA HỌC ==================== */}
          <AdminTableContainer
            footer={
              <AdminPagination
                page={safeCourseReportPage}
                totalPages={courseReportTotalPages}
                totalItems={report.courseReports.length}
                itemLabel="khóa học"
                onPageChange={setCourseReportPage}
              />
            }
          >
            <AdminCardHeader
              title="Bảng tổng hợp chi tiết theo từng khóa học"
              subtitle={`${report.courseReports.length} khóa học trong phạm vi báo cáo`}
            />

            {report.courseReports.length === 0 ? (
              <div className="p-6">
                <AdminEmptyState
                  icon={<IconBookOpen className="h-6 w-6" />}
                  title="Chưa có dữ liệu khóa học"
                  description="Không có khóa học nào trong phạm vi lọc hiện tại."
                />
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Khóa học</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-right">Doanh thu (Paid)</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Đăng ký</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">
                      Đang học / Hoàn thành
                    </th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">
                      Tỷ lệ hoàn thành
                    </th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Lượt thi</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-center">
                      Điểm TB / Tỷ lệ đạt
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedCourseReports.map((item) => (
                    <tr key={item.courseId} className="transition-colors hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{item.courseTitle}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {item.level} · {item.status} · {formatCurrencyVnd(item.price)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-bold text-emerald-700 tabular-nums">
                        {item.revenue > 0 ? formatCurrencyVnd(item.revenue) : "0 đ"}
                        <span className="block text-[11px] font-normal text-slate-400">
                          {item.paidOrders} đơn Paid
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center font-bold text-slate-900 tabular-nums">
                        {item.enrolledCount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center tabular-nums">
                        <span className="font-semibold text-amber-700">{item.inProgressCount}</span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span className="font-semibold text-emerald-700">
                          {item.completedCount}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="mx-auto w-28">
                          <div className="mb-1 text-center font-bold text-blue-700 tabular-nums">
                            {item.completionRatePercent}%
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-blue-700"
                              style={{ width: `${Math.min(100, item.completionRatePercent)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center font-semibold text-slate-800 tabular-nums">
                        {item.quizAttemptCount}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-center tabular-nums">
                        {item.quizAttemptCount > 0 ? (
                          <div>
                            <span className="font-bold text-sky-700">
                              {item.averageQuizScorePercent}%
                            </span>
                            <span className="block text-[11px] text-emerald-700">
                              Đạt: {item.quizPassRatePercent}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminTableContainer>
        </>
      )}
    </div>
  );
}
