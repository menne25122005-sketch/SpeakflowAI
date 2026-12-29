"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { AppSelect } from "@/components/ui/AppSelect";
import { useAuth } from "@/hooks/useAuth";
import {
  DEFAULT_COURSE_LEVEL_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import {
  getFormattedEvaluationScore,
  getGradeBadgeClassName,
  getShortGradeBadgeLabel,
} from "@/lib/evaluation";
import {
  formatCurrencyVnd,
  formatTotalDurationLabel,
  parseApiError,
} from "@/lib/format";
import { categoryService, courseService, learningService } from "@/services";
import type {
  CategoryDetailItemResponse,
  MyCourseItemResponse,
  PublicCourseCardResponse,
} from "@/types";

type OwnershipFilterTab = "ALL" | "OWNED" | "UNPURCHASED";

function CoursesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();
  const initialFreeOnly = searchParams.get("price") === "free";

  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [freeOnly, setFreeOnly] = useState(initialFreeOnly);
  const [ownershipTab, setOwnershipTab] = useState<OwnershipFilterTab>("ALL");
  const { options: levelOptions } = useCategoryOptions(
    "COURSE_LEVEL",
    DEFAULT_COURSE_LEVEL_OPTIONS,
  );
  const [programDetailId, setProgramDetailId] = useState<number | null>(null);
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [courses, setCourses] = useState<PublicCourseCardResponse[]>([]);
  const [rawMyCoursesById, setRawMyCoursesById] = useState<Record<number, MyCourseItemResponse>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const myCoursesById = useMemo(
    () => (isAuthenticated ? rawMyCoursesById : {}),
    [isAuthenticated, rawMyCoursesById],
  );

  const visibleCourses = useMemo(
    () => (freeOnly ? courses.filter((c) => c.price <= 0) : courses),
    [courses, freeOnly],
  );

  const ownedCourses = useMemo(
    () =>
      isAuthenticated
        ? visibleCourses.filter((c) => c.isEnrolled || Boolean(myCoursesById[c.courseId]))
        : [],
    [isAuthenticated, visibleCourses, myCoursesById],
  );

  const unpurchasedCourses = useMemo(
    () =>
      isAuthenticated
        ? visibleCourses.filter((c) => !c.isEnrolled && !myCoursesById[c.courseId])
        : visibleCourses,
    [isAuthenticated, visibleCourses, myCoursesById],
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

  useEffect(() => {
    if (!isAuthenticated) return;

    let active = true;
    async function loadOwned() {
      try {
        const list = await learningService.getMyCourses();
        if (!active) return;
        const map: Record<number, MyCourseItemResponse> = {};
        for (const item of list) {
          map[item.courseId] = item;
        }
        setRawMyCoursesById(map);
      } catch {
        if (active) setRawMyCoursesById({});
      }
    }
    void loadOwned();

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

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
  }, [search, level, programDetailId, loadCatalog, isAuthenticated]);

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
    setOwnershipTab("ALL");
    if (freeOnly) {
      setFreeOnly(false);
      router.replace("/courses", { scroll: false });
    }
  }

  const ownershipTabs: Array<{ key: OwnershipFilterTab; label: string; count: number }> = [
    { key: "ALL", label: "Tất cả", count: visibleCourses.length },
    { key: "OWNED", label: "Khóa học của tôi", count: ownedCourses.length },
    { key: "UNPURCHASED", label: "Khóa chưa mua", count: unpurchasedCourses.length },
  ];

  const renderOwnedCourseCard = (course: PublicCourseCardResponse) => {
    const myInfo = myCoursesById[course.courseId];
    const progressPercent = myInfo?.progressPercent ?? 0;
    const completedLessons = myInfo?.completedLessons ?? 0;
    const totalLessons = myInfo?.totalLessons || myInfo?.totalRequiredLessons || course.lessonCount;
    const targetLessonId = myInfo?.lastLessonId ?? myInfo?.nextLessonId;
    const learnHref = targetLessonId
      ? `/learn/${course.courseId}/${targetLessonId}`
      : `/learn/${course.courseId}`;
    const isDone = progressPercent >= 100;

    return (
      <article
        key={course.courseId}
        className="liquid-glass flex flex-col overflow-hidden rounded-lg border-emerald-200/90 transition-colors duration-150 hover:border-blue-700/40"
      >
        {course.thumbnailUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={course.thumbnailUrl}
            alt={course.title}
            className="h-44 w-full object-cover"
          />
        ) : (
          <div className="flex h-44 w-full items-center justify-center border-b border-slate-200/75 bg-blue-50/70 text-sm font-semibold text-blue-800">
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
            <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {isDone ? "Đã hoàn thành" : "Đã sở hữu"}
            </span>
          </div>

          <h3 className="font-heading line-clamp-2 text-[18px] leading-[1.35] font-semibold text-slate-900">
            <Link
              href={learnHref}
              className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              {course.title}
            </Link>
          </h3>

          {myInfo?.lastLessonTitle ? (
            <p className="mt-1.5 line-clamp-1 text-xs text-slate-600" title={myInfo.lastLessonTitle}>
              {isDone ? "Bài gần nhất:" : "Đang học:"}{" "}
              <strong className="font-medium text-slate-900">{myInfo.lastLessonTitle}</strong>
            </p>
          ) : (
            <p className="mt-2 line-clamp-2 text-sm leading-[1.5] text-slate-700">
              {course.description || "Khóa học tiếng Anh trực tuyến bạn đã kích hoạt."}
            </p>
          )}

          {/* Tiến độ học + Xếp loại */}
          <div className="mt-auto space-y-2 pt-4">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-slate-700">
                Tiến độ: <strong className="text-slate-900">{completedLessons}</strong> / {totalLessons} bài
              </span>
              <strong className={isDone ? "text-emerald-600" : "text-blue-700"}>
                {progressPercent}%
              </strong>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
              <div
                className={`h-full rounded-full transition-all ${
                  isDone ? "bg-emerald-500" : "bg-blue-700"
                }`}
                style={{ width: `${Math.min(100, progressPercent)}%` }}
              />
            </div>

            {myInfo?.evaluation && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                <span className="text-slate-600 tabular-nums">
                  Tổng kết:{" "}
                  <strong className="font-semibold text-slate-900">
                    {getFormattedEvaluationScore(myInfo.evaluation)}
                  </strong>
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getGradeBadgeClassName(
                    myInfo.evaluation.gradeLetter,
                    myInfo.evaluation.isGraduated,
                  )}`}
                >
                  {getShortGradeBadgeLabel(myInfo.evaluation)}
                </span>
              </div>
            )}
          </div>

          {/* Strict Button Order: Secondary left -> Primary rightmost */}
          <div className="mt-4 flex gap-2 border-t border-slate-200/75 pt-3">
            <Link
              href={`/my-exams?courseId=${course.courseId}`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Thi &amp; Ôn luyện
            </Link>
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
  };

  const renderUnpurchasedCourseCard = (course: PublicCourseCardResponse) => (
    <article
      key={course.courseId}
      className="liquid-glass flex flex-col overflow-hidden rounded-lg transition-colors duration-150 hover:border-blue-700/35"
    >
      {course.thumbnailUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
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
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              course.price <= 0
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            {course.price <= 0 ? "Miễn phí" : "Chưa mua"}
          </span>
        </div>
        <h3 className="font-heading line-clamp-2 text-[18px] leading-[1.35] font-semibold text-slate-900">
          <Link
            href={`/courses/${course.slug}`}
            className="transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            {course.title}
          </Link>
        </h3>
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
            className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            {course.price <= 0 ? "Đăng ký học" : "Xem & Mua"}
          </Link>
        </div>
      </div>
    </article>
  );

  const showOwnedSection =
    isAuthenticated && (ownershipTab === "ALL" || ownershipTab === "OWNED") && ownedCourses.length > 0;
  const showUnpurchasedSection =
    !isAuthenticated ||
    ((ownershipTab === "ALL" || ownershipTab === "UNPURCHASED") && unpurchasedCourses.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[28px] leading-[1.25] font-bold tracking-tight text-slate-900 sm:text-[32px]">
            Danh mục khóa học tiếng Anh
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            {isAuthenticated
              ? "Tách riêng các khóa học bạn đã sở hữu để tiếp tục học nhanh và các khóa chưa đăng ký để khám phá thêm."
              : "Tìm kiếm khóa học theo chương trình, mục tiêu học và trình độ; xem trước video giới thiệu và bài học mẫu miễn phí."}
          </p>
        </div>

        {isAuthenticated && (
          <Link
            href="/my-courses"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white/80 px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Quản lý Khóa học của tôi
          </Link>
        )}
      </div>

      {/* Unified Glass Filter Surface (0 nested cards) */}
      <section className="liquid-glass rounded-lg p-4 sm:p-5">
        {/* Ownership Tabs cho học viên đã đăng nhập */}
        {isAuthenticated && (
          <div className="flex flex-col gap-2 border-b border-slate-200/70 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Phân loại khóa học đã mua và chưa mua"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const idx = ownershipTabs.findIndex((t) => t.key === ownershipTab);
                const delta = e.key === "ArrowRight" ? 1 : -1;
                const next =
                  ownershipTabs[(idx + delta + ownershipTabs.length) % ownershipTabs.length];
                setOwnershipTab(next.key);
              }}
              className="flex flex-wrap items-center gap-1.5"
            >
              {ownershipTabs.map((tab) => {
                const active = ownershipTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setOwnershipTab(tab.key)}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-9 ${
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
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dynamic Program Quick Filters từ bảng CategoryDetails (COURSE_PROGRAM) */}
        {programs.length > 0 && (
          <div
            className={`flex flex-wrap items-center gap-2 border-b border-slate-200/70 pb-3.5 ${
              isAuthenticated ? "pt-3.5" : ""
            }`}
          >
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
            <AppSelect
              id="course-level"
              surface="glass"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            >
              <option value="">Tất cả trình độ</option>
              {levelOptions.map((lv) => (
                <option key={lv.value} value={lv.value}>
                  {lv.label}
                </option>
              ))}
            </AppSelect>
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
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
      ) : !isAuthenticated ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCourses.map(renderUnpurchasedCourseCard)}
        </div>
      ) : (
        <div className="space-y-8">
          {/* SECTION A: KHÓA HỌC CỦA TÔI (Đã sở hữu) */}
          {showOwnedSection && (
            <section aria-label="Khóa học của tôi" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-[20px] leading-[1.3] font-semibold text-slate-900 sm:text-[24px]">
                      Khóa học của tôi
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Đã sở hữu · {ownedCourses.length} khóa
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                    Các khóa học bạn đã kích hoạt quyền truy cập — tiếp tục học ngay không cần mua lại.
                  </p>
                </div>
                <Link
                  href="/my-courses"
                  className="text-xs font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:text-sm"
                >
                  Mở trang Khóa học của tôi
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {ownedCourses.map(renderOwnedCourseCard)}
              </div>
            </section>
          )}

          {/* Empty state khi học viên chọn riêng tab "Khóa học của tôi" mà chưa có khóa khớp */}
          {ownershipTab === "OWNED" && ownedCourses.length === 0 && (
            <div className="liquid-glass rounded-lg px-6 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                Bạn chưa sở hữu khóa học nào khớp bộ lọc này
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Chuyển sang mục Khóa chưa mua để khám phá và đăng ký khóa học mới.
              </p>
              <button
                type="button"
                onClick={() => setOwnershipTab("UNPURCHASED")}
                className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
              >
                Xem các khóa học chưa mua
              </button>
            </div>
          )}

          {/* SECTION B: KHÓA HỌC CHƯA MUA (Khám phá thêm) */}
          {showUnpurchasedSection && (
            <section aria-label="Khóa học chưa mua" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-[20px] leading-[1.3] font-semibold text-slate-900 sm:text-[24px]">
                      Khóa học chưa mua · Khám phá thêm
                    </h2>
                    <span className="rounded border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                      {unpurchasedCourses.length} khóa
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                    Xem trước video giới thiệu, bài mẫu miễn phí và đăng ký khi sẵn sàng.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {unpurchasedCourses.map(renderUnpurchasedCourseCard)}
              </div>
            </section>
          )}

          {/* Empty state khi chọn tab "Khóa chưa mua" mà đã mua hết */}
          {ownershipTab === "UNPURCHASED" && unpurchasedCourses.length === 0 && (
            <div className="liquid-glass rounded-lg px-6 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                Bạn đã sở hữu toàn bộ khóa học khớp bộ lọc này
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Chuyển sang mục Khóa học của tôi để tiếp tục học tập ngay.
              </p>
              <button
                type="button"
                onClick={() => setOwnershipTab("OWNED")}
                className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
              >
                Xem Khóa học của tôi
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
