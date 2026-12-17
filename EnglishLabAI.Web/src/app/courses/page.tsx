"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  DEFAULT_COURSE_LEVEL_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import {
  formatCurrencyVnd,
  formatTotalDurationLabel,
  parseApiError,
} from "@/lib/format";
import { categoryService, courseService } from "@/services";
import type { CategoryDetailItemResponse, PublicCourseCardResponse } from "@/types";

function CoursesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialFreeOnly = searchParams.get("price") === "free";

  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [freeOnly, setFreeOnly] = useState(initialFreeOnly);
  const { options: levelOptions } = useCategoryOptions(
    "COURSE_LEVEL",
    DEFAULT_COURSE_LEVEL_OPTIONS,
  );
  const [programDetailId, setProgramDetailId] = useState<number | null>(null);
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [courses, setCourses] = useState<PublicCourseCardResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const visibleCourses = useMemo(
    () => (freeOnly ? courses.filter((c) => c.price <= 0) : courses),
    [courses, freeOnly],
  );

  useEffect(() => {
    let active = true;
    categoryService
      .getPublicDetailsByCode("COURSE_PROGRAM")
      .then((items) => {
        if (active) setPrograms(items);
      })
      .catch(() => {
        // Bỏ qua nếu chưa cấu hình chương trình học
      });
    return () => {
      active = false;
    };
  }, []);

  const loadCatalog = useCallback(
    async (qSearch: string, qLevel: string, qProgramId: number | null) => {
      setLoading(true);
      setError(null);
      try {
        const data = await courseService.getPublicCatalog({
          search: qSearch.trim() || undefined,
          level: qLevel || undefined,
          programDetailId: qProgramId ?? undefined,
        });
        setCourses(data.courses);
      } catch (err) {
        setError(parseApiError(err, "Không thể tải danh mục khóa học.").message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog(search, level, programDetailId);
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [search, level, programDetailId, loadCatalog]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
      const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!isCtrlK && !isSlash) return;

      const target = e.target as HTMLElement | null;
      if (
        isSlash &&
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    void loadCatalog(search, level, programDetailId);
  }

  function handleToggleFreeOnly() {
    const next = !freeOnly;
    setFreeOnly(next);
    router.replace(next ? "/courses?price=free" : "/courses", { scroll: false });
  }

  function handleReset() {
    setSearch("");
    setLevel("");
    setProgramDetailId(null);
    if (freeOnly) {
      setFreeOnly(false);
      router.replace("/courses", { scroll: false });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-[28px] leading-[1.25] font-bold tracking-tight text-slate-900 sm:text-[32px]">
          Danh mục khóa học tiếng Anh
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          Tìm kiếm khóa học theo chương trình, mục tiêu học và trình độ; xem trước video giới thiệu và bài
          học mẫu miễn phí.
        </p>
      </div>

      {/* Unified Glass Filter Surface (0 nested cards) */}
      <section className="liquid-glass rounded-lg p-4 sm:p-5">
        {/* Dynamic Program Quick Filters từ bảng CategoryDetails (COURSE_PROGRAM) */}
        {programs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 pb-3.5">
            <span className="mr-1 text-xs font-medium text-slate-700">Chương trình học:</span>
            <button
              type="button"
              onClick={() => setProgramDetailId(null)}
              className={`min-h-10 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-0 ${
                programDetailId === null
                  ? "bg-blue-700 text-white"
                  : "border border-white/80 bg-white/45 text-slate-700 hover:bg-blue-50/90 hover:text-blue-700"
              }`}
            >
              Tất cả chương trình
            </button>
            {programs.map((prog) => {
              const active = programDetailId === prog.categoryDetailId;
              return (
                <button
                  key={prog.categoryDetailId}
                  type="button"
                  onClick={() => setProgramDetailId(prog.categoryDetailId)}
                  className={`min-h-10 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-0 ${
                    active
                      ? "bg-blue-700 text-white"
                      : "border border-white/80 bg-white/45 text-slate-700 hover:bg-blue-50/90 hover:text-blue-700"
                  }`}
                >
                  {prog.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleToggleFreeOnly}
              aria-pressed={freeOnly}
              className={`min-h-10 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:min-h-0 ${
                freeOnly
                  ? "bg-emerald-500 text-white"
                  : "border border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              Miễn phí (0 đ)
            </button>
          </div>
        )}

        {/* Search & Level Form — Thứ tự nút chuẩn Rule: [Đặt lại (Secondary)] → [Tìm kiếm (Primary)] */}
        <form onSubmit={handleFilterSubmit} className="mt-3.5 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label htmlFor="course-search" className="mb-1 block text-xs font-medium text-slate-900">
              Từ khóa
            </label>
            <div className="relative">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" strokeLinejoin="round" d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={searchInputRef}
                id="course-search"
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
                      searchInputRef.current?.blur();
                    }
                  }
                }}
                placeholder="Nhập tên khóa học, kỹ năng tiếng Anh..."
                className={`liquid-glass-input h-10 w-full rounded-md pl-9.5 text-sm text-slate-900 placeholder:text-slate-600 transition-colors focus:outline-none ${
                  search ? "pr-9" : "pr-3.5"
                }`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="course-level" className="mb-1 block text-xs font-medium text-slate-900">
              Trình độ
            </label>
            <div className="group relative">
              <select
                id="course-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape" && level) {
                    e.preventDefault();
                    setLevel("");
                  }
                }}
                className={`liquid-glass-input h-10 w-full appearance-none rounded-md pr-8 pl-3 text-sm transition-colors focus:outline-none [&>option]:font-normal [&>option]:text-slate-900 ${
                  level ? "font-medium text-slate-900" : "text-slate-500"
                }`}
              >
                <option value="">Tất cả trình độ</option>
                {levelOptions.map((lv) => (
                  <option key={lv.value} value={lv.value}>
                    {lv.label}
                  </option>
                ))}
              </select>
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-600 transition-opacity duration-150 ${
                  level
                    ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
                    : ""
                }`}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="m6 8 4 4 4-4" />
              </svg>
              {level && (
                <button
                  type="button"
                  onClick={() => setLevel("")}
                  aria-label="Bỏ lọc trình độ"
                  title="Bỏ lọc (Esc)"
                  className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400/80 transition-all duration-150 hover:bg-slate-200/75 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3 w-3">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-end justify-end gap-2 md:col-span-3">
            <button
              type="button"
              onClick={handleReset}
              className="h-10 rounded-md border border-slate-200 bg-white/75 px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Đặt lại
            </button>
            <button
              type="submit"
              className="h-10 flex-1 rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Tìm kiếm
            </button>
          </div>
        </form>
      </section>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="liquid-glass h-80 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : visibleCourses.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-14 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            Không tìm thấy khóa học phù hợp
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {freeOnly
              ? "Hiện chưa có khóa học miễn phí nào khớp với bộ lọc đang chọn."
              : "Hãy thử thay đổi từ khóa tìm kiếm hoặc chọn trình độ khác."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCourses.map((course) => (
            <article
              key={course.courseId}
              className="liquid-glass flex flex-col overflow-hidden rounded-lg transition-colors duration-150 hover:border-blue-700/35"
            >
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="h-44 w-full object-cover"
                />
              ) : (
                <div className="flex h-44 w-full items-center justify-center bg-slate-100/70 text-sm font-semibold text-slate-700">
                  English Lab AI · {course.level}
                </div>
              )}
              <div className="flex flex-1 flex-col p-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {course.programName && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                        {course.programName}
                      </span>
                    )}
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                      {course.level}
                    </span>
                  </div>
                  {course.isEnrolled && (
                    <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Đã đăng ký
                    </span>
                  )}
                </div>
                <h2 className="font-heading line-clamp-2 text-[18px] leading-[1.35] font-semibold text-slate-900">
                  <Link
                    href={`/courses/${course.slug}`}
                    className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    {course.title}
                  </Link>
                </h2>
                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-[1.5] text-slate-700">
                  {course.description ||
                    "Khóa học tiếng Anh trực tuyến với hệ thống video bài giảng và đánh giá."}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-200/75 pt-3">
                  <div>
                    <p className="text-[13px] italic text-slate-700">
                      {course.lessonCount} bài học · {formatTotalDurationLabel(course.totalDurationSeconds)}
                    </p>
                    <p className="text-base font-bold text-blue-700 tabular-nums">
                      {formatCurrencyVnd(course.price)}
                    </p>
                  </div>
                  <Link
                    href={`/courses/${course.slug}`}
                    className="rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                  >
                    {course.isEnrolled ? "Vào học" : "Xem chi tiết"}
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="liquid-glass h-80 animate-pulse rounded-lg" />
          ))}
        </div>
      }
    >
      <CoursesPageContent />
    </Suspense>
  );
}
