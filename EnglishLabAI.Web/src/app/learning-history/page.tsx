"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AdminPagination, AdminSelect } from "@/components/admin";
import {
  formatDateTime,
  formatDuration,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { learningService } from "@/services";
import type { LearningHistoryPageResponse, MyCourseItemResponse } from "@/types";

const PAGE_SIZE = 15;

function LearningHistoryContent() {
  const [historyData, setHistoryData] = useState<LearningHistoryPageResponse | null>(null);
  const [courses, setCourses] = useState<MyCourseItemResponse[]>([]);
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"InProgress" | "Completed" | "">("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tải danh sách khóa học đã học để lọc dropdown
  useEffect(() => {
    let cancelled = false;
    void learningService
      .getMyCourses()
      .then((list) => {
        if (!cancelled) setCourses(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Tải lịch sử học tập phân trang từ server theo bộ lọc
  useEffect(() => {
    let cancelled = false;
    const parsedCourseId = courseFilter ? Number(courseFilter) : undefined;

    void learningService
      .getHistory({
        courseId: parsedCourseId && Number.isFinite(parsedCourseId) ? parsedCourseId : undefined,
        status: statusFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      })
      .then((res) => {
        if (cancelled) return;
        setHistoryData(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(parseApiError(err, "Không thể tải lịch sử học tập.").message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseFilter, statusFilter, page]);

  const items = historyData?.items ?? [];
  const totalCount = historyData?.totalCount ?? 0;
  const totalPages = historyData?.totalPages ?? 1;
  const currentPage = historyData?.page ?? page;
  const hasFilters = Boolean(courseFilter || statusFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Lịch sử học tập
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Theo dõi các bài học đã mở, mốc thời gian dừng video và quay lại học ngay tại đúng vị trí cũ.
          </p>
        </div>
        <Link
          href="/my-courses"
          className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-white/75 px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:w-auto"
        >
          Khóa học của tôi
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Main Glass Panel: Filter Bar + History Table + Pagination */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Filter Bar */}
        <div className="flex flex-col gap-3 border-b border-slate-200/75 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
            <div className="sm:w-64">
              <AdminSelect
                value={courseFilter}
                onChange={(e) => {
                  setCourseFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo khóa học"
              >
                <option value="">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={String(c.courseId)}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div className="sm:w-48">
              <AdminSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "InProgress" | "Completed" | "");
                  setPage(1);
                }}
                aria-label="Lọc theo trạng thái bài học"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="InProgress">Đang học</option>
                <option value="Completed">Hoàn thành</option>
              </AdminSelect>
            </div>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setCourseFilter("");
                setStatusFilter("");
                setPage(1);
              }}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Đặt lại lọc
            </button>
          )}
        </div>

        {/* Table Body */}
        {loading && !historyData ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-slate-200/60" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-heading text-base font-semibold text-slate-900">
              {hasFilters ? "Không có bài học nào khớp bộ lọc" : "Chưa có lịch sử học tập"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {hasFilters
                ? "Thử thay đổi khóa học hoặc trạng thái bài học để xem toàn bộ lịch sử."
                : "Khi bạn mở và xem bài học trong mục Khóa học của tôi, tiến độ sẽ tự động lưu tại đây."}
            </p>
            <div className="mt-4">
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setCourseFilter("");
                    setStatusFilter("");
                    setPage(1);
                  }}
                  className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
                >
                  Xóa bộ lọc
                </button>
              ) : (
                <Link
                  href="/my-courses"
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800"
                >
                  Vào Khóa học của tôi
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/75 text-sm">
              <thead className="bg-slate-50/75 text-left text-[11px] font-semibold tracking-[0.06em] text-slate-700 uppercase">
                <tr>
                  <th className="w-12 px-3 py-3 text-center">STT</th>
                  <th className="min-w-[240px] px-4 py-3">Khóa học &amp; Chương / Bài học</th>
                  <th className="whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                  <th className="min-w-[170px] px-4 py-3">Tiến độ &amp; Mốc dừng</th>
                  <th className="whitespace-nowrap px-4 py-3">Cập nhật gần nhất</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/65 bg-white/40">
                {items.map((item, idx) => {
                  const stt = (currentPage - 1) * PAGE_SIZE + idx + 1;
                  const isDone = item.status === "Completed";
                  const pct = Math.min(100, Math.max(0, item.progressPercent));

                  return (
                    <tr
                      key={`${item.courseId}-${item.lessonId}`}
                      className="transition-colors hover:bg-white/75"
                    >
                      <td className="px-3 py-3.5 text-center text-xs font-semibold text-slate-500 tabular-nums">
                        {stt}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          {item.courseThumbnailUrl ? (
                            <img
                              src={item.courseThumbnailUrl}
                              alt={item.courseTitle}
                              className="hidden h-10 w-14 shrink-0 rounded border border-slate-200 object-cover sm:block"
                            />
                          ) : null}
                          <div className="min-w-0">
                            <Link
                              href={`/learn/${item.courseId}/${item.lessonId}`}
                              className="line-clamp-1 font-semibold text-slate-900 transition-colors hover:text-blue-700"
                            >
                              {item.lessonTitle}
                            </Link>
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">
                              {item.courseTitle}
                              {item.sectionTitle ? ` · ${item.sectionTitle}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            isDone
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-100 text-amber-800"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isDone ? "bg-emerald-500" : "bg-amber-700"
                            }`}
                          />
                          {getProgressStatusLabel(item.status)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                          <span
                            className={`font-semibold ${
                              isDone ? "text-emerald-700" : "text-blue-700"
                            }`}
                          >
                            {pct}%
                          </span>
                          <span className="text-[11px] text-slate-600">
                            {formatDuration(item.lastPositionSeconds)}
                            {item.durationSeconds > 0
                              ? ` / ${formatDuration(item.durationSeconds)}`
                              : ""}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              isDone ? "bg-emerald-500" : "bg-blue-700"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                        {formatDateTime(item.updatedAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <Link
                          href={`/learn/${item.courseId}/${item.lessonId}`}
                          className={`inline-flex h-9 items-center justify-center rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8 ${
                            isDone
                              ? "border border-slate-200 bg-white text-slate-800 hover:border-blue-700/40 hover:text-blue-700"
                              : "bg-blue-700 text-white hover:bg-blue-800"
                          }`}
                        >
                          {isDone ? "Xem lại" : "Học tiếp"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <AdminPagination
          page={currentPage}
          totalPages={totalPages}
          totalItems={totalCount}
          itemLabel="bài học"
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}

export default function LearningHistoryPage() {
  return (
    <ProtectedRoute>
      <LearningHistoryContent />
    </ProtectedRoute>
  );
}
