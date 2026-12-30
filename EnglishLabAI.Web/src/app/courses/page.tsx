"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
type CourseSortMode = "featured" | "newest" | "price_asc" | "price_desc";

function CoursesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();
  const initialFreeOnly = searchParams.get("price") === "free";

  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("");
  const [freeOnly, setFreeOnly] = useState(initialFreeOnly);
  const [ownershipTab, setOwnershipTab] = useState<OwnershipFilterTab>("ALL");
  const [sortBy, setSortBy] = useState<CourseSortMode>("featured");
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
    setSortBy("featured");
    if (freeOnly) {
      setFreeOnly(false);
      router.replace("/courses", { scroll: false });
    }
  }

  const hasActiveFilters = Boolean(
    search.trim() || level || programDetailId !== null || freeOnly || sortBy !== "featured",
  );

  const displayedCourses = useMemo(() => {
    const base =
      !isAuthenticated || ownershipTab === "ALL"
        ? visibleCourses
        : ownershipTab === "OWNED"
          ? ownedCourses
          : unpurchasedCourses;

    if (sortBy === "featured") {
      return [...base].sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
    }
    if (sortBy === "newest") {
      return [...base].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : a.courseId;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : b.courseId;
        return tb - ta;
      });
    }
    if (sortBy === "price_asc") {
      return [...base].sort((a, b) => a.price - b.price);
    }
    return [...base].sort((a, b) => b.price - a.price);
  }, [isAuthenticated, ownershipTab, ownedCourses, sortBy, unpurchasedCourses, visibleCourses]);

  const ownershipTabs: Array<{ key: OwnershipFilterTab; label: string; count: number }> = [
    { key: "ALL", label: "Tất cả", count: visibleCourses.length },
    { key: "OWNED", label: "Khóa học của tôi", count: ownedCourses.length },
    { key: "UNPURCHASED", label: "Khám phá thêm", count: unpurchasedCourses.length },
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
        <div className="relative h-44 w-full overflow-hidden">
          {course.thumbnailUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={course.thumbnailUrl}
              alt={course.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center border-b border-slate-200/75 bg-blue-50/70 text-sm font-semibold text-blue-800">
              English Lab AI · {course.level}
            </div>
          )}

          {course.isFeatured && (
            <span className="absolute top-2.5 left-2.5 rounded border border-amber-200 bg-amber-100/95 px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-amber-800 uppercase">
              Nổi bật
            </span>
          )}

          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50/95 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {isDone ? "Đã hoàn thành" : "Đã sở hữu"}
          </span>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {course.programName && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                  {course.programName}
                </span>
              )}
              <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                {course.level}
              </span>
            </div>
            {(course.reviewCount ?? 0) > 0 && (
              <span className="shrink-0 text-xs font-semibold text-amber-700 tabular-nums">
                ★ {(course.averageRating ?? 0).toFixed(1)} ({course.reviewCount})
              </span>
            )}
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
      <div className="relative h-44 w-full overflow-hidden">
        {course.thumbnailUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={course.thumbnailUrl}
            alt={course.title}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center border-b border-slate-200/75 bg-slate-100/70 text-sm font-semibold text-slate-700">
            English Lab AI · {course.level}
          </div>
        )}

        {course.isFeatured && (
          <span className="absolute top-2.5 left-2.5 rounded border border-amber-200 bg-amber-100/95 px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-amber-800 uppercase">
            Nổi bật
          </span>
        )}

        <span
          className={`absolute top-2.5 right-2.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${
            course.price <= 0
              ? "border-emerald-200 bg-emerald-50/95 text-emerald-700"
              : "border-slate-200/90 bg-white/95 text-slate-700"
          }`}
        >
          {course.price <= 0 ? "Miễn phí" : "Chưa đăng ký"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {course.programName && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                {course.programName}
              </span>
            )}
            <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
              {course.level}
            </span>
          </div>
          {(course.reviewCount ?? 0) > 0 && (
            <span className="shrink-0 text-xs font-semibold text-amber-700 tabular-nums">
              ★ {(course.averageRating ?? 0).toFixed(1)} ({course.reviewCount})
            </span>
          )}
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

  return (
    <div className="space-y-6">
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

      {/* Unified Compact Glass Filter Panel (Underline Tabs + Single-Row Auto-Filter Bar) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Clean Underline Ownership Tabs (no competing blue pill fill) */}
        {isAuthenticated && (
          <div
            role="tablist"
            aria-label="Phân loại khóa học của tôi và khóa học khám phá thêm"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              const idx = ownershipTabs.findIndex((t) => t.key === ownershipTab);
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setOwnershipTab(ownershipTabs[(idx + 1) % ownershipTabs.length].key);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                setOwnershipTab(
                  ownershipTabs[(idx - 1 + ownershipTabs.length) % ownershipTabs.length].key,
                );
              } else if (e.key === "Home") {
                e.preventDefault();
                setOwnershipTab(ownershipTabs[0].key);
              } else if (e.key === "End") {
                e.preventDefault();
                setOwnershipTab(ownershipTabs[ownershipTabs.length - 1].key);
              }
            }}
            className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/80 px-4 sm:gap-2 sm:px-5"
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
                  className={`relative -mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    active
                      ? "border-blue-700 font-semibold text-blue-700"
                      : "border-transparent font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active ? "bg-blue-50 text-blue-700" : "bg-slate-100/90 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Single-Row Real-Time Filter Bar */}
        <div className="p-3.5 sm:px-5 sm:py-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:items-center">
            <div className="relative sm:col-span-2 lg:min-w-0 lg:flex-1">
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
                aria-label="Tìm tên khóa học hoặc kỹ năng tiếng Anh"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Escape") {
                    if (search) {
                      e.preventDefault();
                      setSearch("");
                    } else {
                      searchInputRef.current?.blur();
                    }
                  }
                }}
                placeholder="Tìm tên khóa học, kỹ năng tiếng Anh..."
                className={`liquid-glass-input h-10 w-full rounded-md pl-9.5 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:outline-none ${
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
                  title="Xóa tìm kiếm (Esc)"
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    className="h-3.5 w-3.5"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {programs.length > 0 && (
              <div className="lg:w-44 lg:shrink-0">
                <AppSelect
                  id="course-program"
                  surface="glass"
                  aria-label="Lọc theo chương trình học"
                  value={programDetailId === null ? "" : String(programDetailId)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setProgramDetailId(raw ? Number(raw) : null);
                  }}
                >
                  <option value="">Tất cả chương trình</option>
                  {programs.map((prog) => (
                    <option key={prog.categoryDetailId} value={String(prog.categoryDetailId)}>
                      {prog.name}
                    </option>
                  ))}
                </AppSelect>
              </div>
            )}

            <div className="lg:w-36 lg:shrink-0">
              <AppSelect
                id="course-level"
                surface="glass"
                aria-label="Lọc theo trình độ"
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

            <div className="lg:w-40 lg:shrink-0">
              <AppSelect
                id="course-sort"
                surface="glass"
                clearable={false}
                aria-label="Sắp xếp khóa học"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CourseSortMode)}
              >
                <option value="featured">Nổi bật nhất</option>
                <option value="newest">Mới nhất</option>
                <option value="price_asc">Giá thấp → cao</option>
                <option value="price_desc">Giá cao → thấp</option>
              </AppSelect>
            </div>

            <div className="flex items-center gap-2 sm:col-span-2 lg:shrink-0">
              <label
                className={`inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold whitespace-nowrap transition-colors select-none sm:flex-none ${
                  freeOnly
                    ? "border-emerald-300 bg-emerald-50/90 text-emerald-700"
                    : "border-slate-200/90 bg-white/75 text-slate-700 hover:bg-white hover:text-slate-900"
                }`}
              >
                <input
                  type="checkbox"
                  checked={freeOnly}
                  onChange={handleToggleFreeOnly}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Miễn phí (0 đ)</span>
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white/80 px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Đặt lại
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="liquid-glass h-80 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : displayedCourses.length === 0 ? (
        <div className="liquid-glass rounded-lg px-6 py-14 text-center">
          <p className="font-heading text-base font-semibold text-slate-900">
            {isAuthenticated && ownershipTab === "OWNED"
              ? "Bạn chưa sở hữu khóa học nào khớp bộ lọc này"
              : isAuthenticated && ownershipTab === "UNPURCHASED"
                ? "Bạn đã sở hữu toàn bộ khóa học khớp bộ lọc này"
                : "Không tìm thấy khóa học phù hợp"}
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {isAuthenticated && ownershipTab === "OWNED"
              ? "Chuyển sang mục Khám phá thêm để tìm và đăng ký khóa học mới."
              : isAuthenticated && ownershipTab === "UNPURCHASED"
                ? "Chuyển sang mục Khóa học của tôi để tiếp tục học tập ngay."
                : freeOnly
                  ? "Hiện chưa có khóa học miễn phí nào khớp với bộ lọc đang chọn."
                  : "Hãy thử thay đổi từ khóa tìm kiếm hoặc chọn trình độ khác."}
          </p>
          {isAuthenticated && ownershipTab === "OWNED" && (
            <button
              type="button"
              onClick={() => setOwnershipTab("UNPURCHASED")}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
            >
              Khám phá thêm khóa học
            </button>
          )}
          {isAuthenticated && ownershipTab === "UNPURCHASED" && (
            <button
              type="button"
              onClick={() => setOwnershipTab("OWNED")}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800"
            >
              Xem Khóa học của tôi
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {displayedCourses.map((course) => {
            const isOwned =
              isAuthenticated && (course.isEnrolled || Boolean(myCoursesById[course.courseId]));
            return isOwned
              ? renderOwnedCourseCard(course)
              : renderUnpurchasedCourseCard(course);
          })}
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
