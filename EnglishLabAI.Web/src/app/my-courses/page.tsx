"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatDateTime, formatDuration, parseApiError } from "@/lib/format";
import {
  getFormattedEvaluationScore,
  getGradeBadgeClassName,
  getShortGradeBadgeLabel,
} from "@/lib/evaluation";
import { learningService } from "@/services";
import type { MyCourseItemResponse } from "@/types";

type CourseFilterTab = "ALL" | "IN_PROGRESS" | "COMPLETED";

const FILTER_TABS: Array<{ key: CourseFilterTab; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "IN_PROGRESS", label: "Đang học" },
  { key: "COMPLETED", label: "Đã hoàn thành" },
];

function MyCoursesContent() {
  const [items, setItems] = useState<MyCourseItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<CourseFilterTab>("ALL");
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void learningService
      .getMyCourses()
      .then((data) => {
        if (!cancelled) {
          setItems(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(parseApiError(err, "Không thể tải danh sách khóa học của bạn.").message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const completed = items.filter((c) => c.progressPercent >= 100).length;
    return {
      ALL: items.length,
      IN_PROGRESS: items.length - completed,
      COMPLETED: completed,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((course) => {
      if (activeTab === "COMPLETED" && course.progressPercent < 100) return false;
      if (activeTab === "IN_PROGRESS" && course.progressPercent >= 100) return false;
      if (keyword) {
        const hay = `${course.title} ${course.level} ${course.programName ?? ""}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });
  }, [items, activeTab, search]);

  const hasFilters = activeTab !== "ALL" || Boolean(search.trim());

  return (
    <div className="space-y-6">
      {/* Header — Thứ tự nút chuẩn Rule: [Phụ (Secondary)] → [Chính (Primary)] */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Khóa học của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tiếp tục học đúng bài đang dở, theo dõi tiến độ hoàn thành và tải chứng chỉ khóa học.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Link
            href="/learning-history"
            className="inline-flex h-10 flex-1 items-center justify-center rounded-md border border-slate-200 bg-white/75 px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:flex-initial"
          >
            Lịch sử học tập
          </Link>
          <Link
            href="/courses"
            className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:flex-initial"
          >
            Khám phá thêm
          </Link>
        </div>
      </div>

      {/* Filter Tabs + Search Bar */}
      {!loading && items.length > 0 && (
        <section className="liquid-glass flex flex-col gap-3 rounded-lg p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Lọc trạng thái khóa học"
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const idx = FILTER_TABS.findIndex((t) => t.key === activeTab);
              const delta = e.key === "ArrowRight" ? 1 : -1;
              const next = FILTER_TABS[(idx + delta + FILTER_TABS.length) % FILTER_TABS.length];
              setActiveTab(next.key);
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9 ${
                    active
                      ? "bg-blue-700 text-white"
                      : "border border-slate-200 bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {counts[tab.key]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
            >
              <circle cx="9" cy="9" r="6" />
              <path strokeLinecap="round" d="m14 14 3.5 3.5" />
            </svg>
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  if (search) {
                    e.preventDefault();
                    setSearch("");
                  } else {
                    searchRef.current?.blur();
                  }
                }
              }}
              placeholder="Tìm tên khóa học..."
              aria-label="Tìm theo tên khóa học"
              className={`h-10 w-full rounded-md border border-slate-200 bg-white/90 pl-9 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 ${
                search ? "pr-9" : "pr-3"
              }`}
            />
            {search && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setSearch("");
                  searchRef.current?.focus();
                }}
                className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
                </svg>
              </button>
            )}
          </div>
        </section>
      )}

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="liquid-glass h-80 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-14 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            Bạn chưa đăng ký khóa học nào đang hoạt động
          </p>
          <p className="mt-1 text-sm text-slate-700">
            Hãy khám phá danh mục khóa học tiếng Anh qua video của English Lab AI.
          </p>
          <Link
            href="/courses"
            className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            Xem danh mục khóa học
          </Link>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-12 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            Không có khóa học nào khớp bộ lọc
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Thử chọn lại tab trạng thái hoặc xóa từ khóa tìm kiếm.
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setActiveTab("ALL");
                setSearch("");
              }}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50"
            >
              Xem tất cả khóa học
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((course) => {
            const totalCount = course.totalLessons || course.totalRequiredLessons;
            const targetLessonId = course.lastLessonId ?? course.nextLessonId;
            const learnHref = targetLessonId
              ? `/learn/${course.courseId}/${targetLessonId}`
              : `/learn/${course.courseId}`;
            const isDone = course.progressPercent >= 100;

            return (
              <article
                key={course.courseId}
                className="liquid-glass flex flex-col overflow-hidden rounded-lg"
              >
                {course.thumbnailUrl ? (
                  <img
                    src={course.thumbnailUrl}
                    alt={course.title}
                    className="h-40 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-40 items-center justify-center border-b border-slate-200/75 bg-blue-50/80 px-4 text-center">
                    <div>
                      <p className="font-heading text-sm font-bold text-blue-700">English Lab AI</p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-700">{course.level}</p>
                    </div>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-4 sm:p-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {course.programName && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {course.programName}
                        </span>
                      )}
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                        {course.level}
                      </span>
                    </div>
                    {course.certificateCode ? (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Đã có chứng chỉ
                      </span>
                    ) : course.courseStatus === "Hidden" ? (
                      <span
                        title="Khóa học đã ngừng bán mới nhưng bạn vẫn giữ đầy đủ quyền học"
                        className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                      >
                        Lưu trữ
                      </span>
                    ) : null}
                  </div>

                  <h2 className="font-heading line-clamp-2 text-[18px] leading-[1.35] font-semibold text-slate-900">
                    <Link
                      href={learnHref}
                      className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      {course.title}
                    </Link>
                  </h2>

                  {/* Current lesson in progress & last accessed */}
                  <div className="mt-2 space-y-1 text-xs text-slate-700">
                    {course.lastLessonTitle && (
                      <p className="line-clamp-1" title={course.lastLessonTitle}>
                        <span className="text-slate-500">
                          {isDone ? "Bài gần nhất:" : "Đang học:"}
                        </span>{" "}
                        <strong className="font-medium text-slate-900">
                          {course.lastLessonTitle}
                        </strong>
                        {!isDone && course.lastPositionSeconds > 0 && (
                          <span className="text-slate-500 tabular-nums">
                            {" "}
                            ({formatDuration(course.lastPositionSeconds)})
                          </span>
                        )}
                      </p>
                    )}
                    <p className="text-[11px] italic text-slate-600 tabular-nums">
                      {course.lastAccessedAt
                        ? `Học gần nhất: ${formatDateTime(course.lastAccessedAt)}`
                        : `Kích hoạt: ${formatDateTime(course.activatedAt)}`}
                    </p>
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-auto space-y-2 pt-4">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-700">
                        Hoàn thành <strong className="text-slate-900">{course.completedLessons}</strong> /{" "}
                        {totalCount} bài
                      </span>
                      <strong
                        className={isDone ? "text-emerald-600" : "text-blue-700"}
                      >
                        {course.progressPercent}%
                      </strong>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isDone ? "bg-emerald-500" : "bg-blue-700"
                        }`}
                        style={{ width: `${Math.min(100, course.progressPercent)}%` }}
                      />
                    </div>
                  </div>

                  {/* Quick link to Exam & Practice Hub + Evaluation summary */}
                  <div className="mt-3 space-y-2 border-t border-slate-200/75 pt-3">
                    {course.evaluation && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 tabular-nums">
                          Tổng kết:{" "}
                          <strong className="font-semibold text-slate-900">
                            {getFormattedEvaluationScore(course.evaluation)}
                          </strong>
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getGradeBadgeClassName(
                            course.evaluation.gradeLetter,
                            course.evaluation.isGraduated,
                          )}`}
                        >
                          {getShortGradeBadgeLabel(course.evaluation)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <Link
                        href={`/my-exams?courseId=${course.courseId}`}
                        className="text-xs font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Thi &amp; Ôn luyện khóa này
                      </Link>
                    </div>
                  </div>

                  {/* Strict Button Order: [Secondary left] -> [Primary rightmost] */}
                  <div className="mt-2.5 flex gap-2">
                    {course.certificateCode ? (
                      <Link
                        href={`/certificates/${encodeURIComponent(course.certificateCode)}`}
                        className="inline-flex h-10 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50/90 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        Xem chứng chỉ
                      </Link>
                    ) : (
                      <Link
                        href={`/courses/${course.slug}`}
                        className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white/75 px-3 text-xs font-semibold text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Chi tiết
                      </Link>
                    )}

                    <Link
                      href={learnHref}
                      className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                    >
                      {isDone ? "Xem lại khóa học" : "Tiếp tục học"}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function MyCoursesPage() {
  return (
    <ProtectedRoute>
      <MyCoursesContent />
    </ProtectedRoute>
  );
}
