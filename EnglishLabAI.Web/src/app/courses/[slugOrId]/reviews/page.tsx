"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { StarRatingDisplay, StarRatingInput } from "@/components/StarRating";
import { AppSelect } from "@/components/ui/AppSelect";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, reviewService } from "@/services";
import type {
  CourseReviewItemResponse,
  PublicCourseDetailResponse,
  PublicCourseReviewListResponse,
} from "@/types";

const PAGE_SIZE = 10;

export default function CourseDedicatedReviewsPage() {
  const params = useParams<{ slugOrId: string }>();
  const slugOrId = params?.slugOrId ?? "";
  const { isAuthenticated, isStudent } = useAuth();
  const toast = useToast();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [course, setCourse] = useState<PublicCourseDetailResponse | null>(null);
  const [courseLoading, setCourseLoading] = useState(true);
  const [courseError, setCourseError] = useState<string | null>(null);

  const [data, setData] = useState<PublicCourseReviewListResponse | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  // Filters (scoped strictly to this course — no course dropdown)
  const [ratingFilter, setRatingFilter] = useState<string>("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  // Inline create / edit-once composer (locked to this course)
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [ratingInput, setRatingInput] = useState(5);
  const [commentInput, setCommentInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Global keyboard shortcuts: `/` or `Ctrl+K` focuses search (IME-safe)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      const isTypingField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (!isTypingField && e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Load course info first
  useEffect(() => {
    if (!slugOrId) return;
    let active = true;

    async function fetchCourse() {
      setCourseLoading(true);
      setCourseError(null);
      try {
        const detail = await courseService.getPublicCourseDetail(slugOrId);
        if (!active) return;
        setCourse(detail);
      } catch (err) {
        if (!active) return;
        setCourse(null);
        setCourseError(parseApiError(err, "Không tìm thấy thông tin khóa học.").message);
      } finally {
        if (active) setCourseLoading(false);
      }
    }

    void fetchCourse();
    return () => {
      active = false;
    };
  }, [slugOrId, isAuthenticated]);

  // Load reviews strictly for this courseId
  const loadReviews = useCallback(async () => {
    if (!course) return;
    setReviewsLoading(true);
    setReviewsError(null);
    try {
      const res = await reviewService.getPublicReviews({
        courseId: course.courseId,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      setReviewsError(parseApiError(err, "Không thể tải danh sách đánh giá của khóa học.").message);
    } finally {
      setReviewsLoading(false);
    }
  }, [course, ratingFilter, debouncedSearch, page]);

  useEffect(() => {
    if (!course) return;
    const timer = window.setTimeout(() => {
      void loadReviews();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [course, loadReviews]);

  function openCreateComposer() {
    setEditingReviewId(null);
    setRatingInput(5);
    setCommentInput("");
    setFormError(null);
    setComposerOpen(true);
    window.requestAnimationFrame(() => commentTextareaRef.current?.focus());
  }

  function openEditOnceComposer(review: CourseReviewItemResponse) {
    if (!review.canEdit) return;
    setEditingReviewId(review.reviewId);
    setRatingInput(review.rating);
    setCommentInput(review.comment);
    setFormError(null);
    setComposerOpen(true);
    window.requestAnimationFrame(() => commentTextareaRef.current?.focus());
  }

  function closeComposer() {
    setComposerOpen(false);
    setEditingReviewId(null);
    setFormError(null);
  }

  async function handleSubmitReview(e?: FormEvent) {
    e?.preventDefault();
    if (!course || submitting) return;

    const trimmed = commentInput.trim();
    if (trimmed.length < 10) {
      setFormError("Vui lòng nhập nhận xét tối thiểu 10 ký tự.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (editingReviewId) {
        await reviewService.updateReviewOnce(editingReviewId, {
          rating: ratingInput,
          comment: trimmed,
        });
        toast.success("Đã cập nhật đánh giá của bạn (đã dùng 1/1 lần chỉnh sửa).");
      } else {
        await reviewService.createReview({
          courseId: course.courseId,
          rating: ratingInput,
          comment: trimmed,
        });
        toast.success("Cảm ơn bạn đã gửi đánh giá công khai cho khóa học!");
      }
      setComposerOpen(false);
      setEditingReviewId(null);
      setCommentInput("");
      setRatingInput(5);
      setPage(1);
      await loadReviews();
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu đánh giá khóa học.").message;
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (courseLoading) {
    return (
      <div className="space-y-4">
        <div className="h-5 w-64 animate-pulse rounded bg-slate-200/70" />
        <div className="liquid-glass h-32 animate-pulse rounded-lg" />
        <div className="liquid-glass h-64 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (courseError || !course) {
    return (
      <div className="space-y-4">
        <AlertMessage
          variant="error"
          message={courseError || "Không tìm thấy khóa học để xem đánh giá."}
        />
        <Link
          href="/courses"
          className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          ← Quay lại danh sách khóa học
        </Link>
      </div>
    );
  }

  const courseHref = `/courses/${course.slug || course.courseId}`;
  const summary = data?.summary;
  const totalReviews = summary?.totalReviews ?? 0;
  const avgRating = summary?.averageRating ?? 0;
  const myReview = data?.myReview ?? null;
  const canCreate = Boolean(isStudent && course.isEnrolled && data?.canSubmitReviewForCourse && !myReview);
  const hasFilters = Boolean(ratingFilter || searchInput.trim());

  const starBars = [
    { star: 5, count: summary?.fiveStarCount ?? 0 },
    { star: 4, count: summary?.fourStarCount ?? 0 },
    { star: 3, count: summary?.threeStarCount ?? 0 },
    { star: 2, count: summary?.twoStarCount ?? 0 },
    { star: 1, count: summary?.oneStarCount ?? 0 },
  ];

  const currentPage = data?.page ?? page;
  const totalPages = Math.max(1, data?.totalPages ?? 1);

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        <Link
          href="/courses"
          className="font-medium transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          Khóa học
        </Link>
        <span aria-hidden="true" className="text-slate-400">
          /
        </span>
        <Link
          href={courseHref}
          className="max-w-full truncate font-medium text-slate-800 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          {course.title}
        </Link>
        <span aria-hidden="true" className="text-slate-400">
          /
        </span>
        <span className="font-semibold text-blue-700">Đánh giá</span>
      </nav>

      {/* Page Header (strictly scoped to this course) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
              {course.level}
            </span>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              {totalReviews} đánh giá đã xác thực
            </span>
          </div>
          <h1 className="mt-1.5 font-heading text-[24px] leading-[1.25] font-bold break-words text-slate-900 sm:text-[30px]">
            Đánh giá: {course.title}
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Hiển thị 100% đánh giá công khai từ học viên đã đăng ký khóa học này.
          </p>
        </div>

        {/* Action buttons: Secondary (Quay lại khóa học) on the left, Primary (Viết đánh giá) on the far right */}
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <Link
            href={courseHref}
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            ← Quay lại khóa học
          </Link>

          {canCreate && !composerOpen && (
            <button
              type="button"
              onClick={openCreateComposer}
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Viết đánh giá khóa này
            </button>
          )}
        </div>
      </div>

      {/* Overview Rating Panel (Flat 1-panel, 0 nested cards) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 divide-y divide-slate-200/80 md:grid-cols-12 md:divide-x md:divide-y-0">
          <div className="flex flex-col items-center justify-center px-6 py-6 text-center md:col-span-4">
            <p className="text-xs font-medium text-slate-600">Điểm hài lòng trung bình</p>
            <p className="mt-1 font-heading text-4xl font-bold text-slate-900 tabular-nums">
              {totalReviews > 0 ? avgRating.toFixed(1) : "—"}
              <span className="text-lg font-medium text-slate-500"> / 5</span>
            </p>
            <div className="mt-2">
              <StarRatingDisplay rating={avgRating} size="md" />
            </div>
            <p className="mt-2 text-xs text-slate-600 tabular-nums">
              Dựa trên <strong>{totalReviews}</strong> đánh giá đã xác thực ·{" "}
              <strong>{summary?.repliedCount ?? 0}</strong> đã được Ban Đào tạo phản hồi
            </p>
          </div>

          <div className="space-y-1.5 px-5 py-5 md:col-span-8">
            {starBars.map((bar) => {
              const pct = totalReviews > 0 ? Math.round((bar.count / totalReviews) * 100) : 0;
              const active = ratingFilter === String(bar.star);
              return (
                <button
                  key={bar.star}
                  type="button"
                  onClick={() => {
                    setRatingFilter((prev) => (prev === String(bar.star) ? "" : String(bar.star)));
                    setPage(1);
                  }}
                  className={`flex w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    active ? "bg-amber-100/80 font-semibold text-amber-900" : "hover:bg-white/70"
                  }`}
                >
                  <span className="w-12 shrink-0 text-left font-semibold text-slate-800 tabular-nums">
                    {bar.star} sao
                  </span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200/90">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right text-slate-600 tabular-nums">
                    {bar.count} ({pct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Inline Review Composer (Create or Edit Once, locked to this course) */}
      {composerOpen && (
        <section className="liquid-glass rounded-lg border-l-4 border-l-blue-700 p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-base font-semibold text-slate-900">
                {editingReviewId
                  ? "Chỉnh sửa đánh giá của bạn (chỉ được sửa 1 lần)"
                  : `Viết đánh giá cho khóa học: ${course.title}`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Đánh giá của bạn sẽ hiển thị công khai ngay lập tức cùng huy hiệu Học viên đã xác thực.
              </p>
            </div>
            <button
              type="button"
              onClick={closeComposer}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Đóng
            </button>
          </div>

          <form
            onSubmit={(e) => void handleSubmitReview(e)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Escape") {
                e.preventDefault();
                closeComposer();
                return;
              }
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmitReview();
              }
            }}
            className="space-y-4"
          >
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-800">
                Mức độ hài lòng <span className="text-red-600">*</span>
              </span>
              <StarRatingInput
                value={ratingInput}
                onChange={setRatingInput}
                disabled={submitting}
              />
            </div>

            <div>
              <label
                htmlFor="course-review-comment"
                className="mb-1.5 block text-xs font-semibold text-slate-800"
              >
                Nội dung nhận xét <span className="text-red-600">*</span>
              </label>
              <textarea
                ref={commentTextareaRef}
                id="course-review-comment"
                rows={4}
                maxLength={1500}
                value={commentInput}
                onChange={(e) => {
                  setCommentInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Chia sẻ trải nghiệm thực tế về nội dung bài giảng, lộ trình, bài tập hoặc hỗ trợ học tập..."
                className="liquid-glass-input w-full rounded-md px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>Tối thiểu 10 ký tự · Nhấn Ctrl+Enter để gửi nhanh</span>
                <span className="tabular-nums">{commentInput.length}/1500</span>
              </div>
            </div>

            {formError && <AlertMessage variant="error" message={formError} />}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={closeComposer}
                className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting
                  ? "Đang lưu..."
                  : editingReviewId
                    ? "Lưu chỉnh sửa (1/1)"
                    : "Gửi đánh giá công khai"}
              </button>
            </div>
          </form>
        </section>
      )}

      {reviewsError && <AlertMessage variant="error" message={reviewsError} />}

      {/* Filter Bar + Course Reviews List (Flat 1-panel, NO course dropdown, NO repeated course name per row) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="border-b border-slate-200/80 bg-white/35 px-4 py-3.5 sm:px-6">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              >
                <circle cx="9" cy="9" r="5.5" />
                <path strokeLinecap="round" d="m13.2 13.2 3.3 3.3" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Escape") {
                    if (searchInput) {
                      e.preventDefault();
                      setSearchInput("");
                    } else {
                      e.currentTarget.blur();
                    }
                  }
                }}
                placeholder="Tìm theo tên học viên hoặc nội dung nhận xét..."
                aria-label="Tìm kiếm đánh giá trong khóa học này"
                className={`liquid-glass-input h-10 w-full rounded-md pl-9 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none ${
                  searchInput ? "pr-9" : "pr-3.5"
                }`}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  title="Xóa tìm kiếm (Esc)"
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  ×
                </button>
              )}
            </div>

            <div className="w-full sm:w-44">
              <AppSelect
                surface="glass"
                value={ratingFilter}
                onChange={(e) => {
                  setRatingFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo số sao"
              >
                <option value="">Tất cả số sao</option>
                <option value="5">5 sao</option>
                <option value="4">4 sao</option>
                <option value="3">3 sao</option>
                <option value="2">2 sao</option>
                <option value="1">1 sao</option>
              </AppSelect>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setRatingFilter("");
                  setSearchInput("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Đặt lại
              </button>
            )}
          </div>
        </div>

        {reviewsLoading ? (
          <div className="space-y-3 p-5 sm:p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-md bg-slate-200/70" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="font-heading text-base font-semibold text-slate-900">
              {hasFilters
                ? "Không có đánh giá nào khớp bộ lọc trong khóa học này"
                : "Khóa học này chưa có đánh giá nào"}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {hasFilters
                ? "Thử xóa bộ lọc số sao hoặc từ khóa để xem toàn bộ đánh giá của khóa học."
                : course.isEnrolled
                  ? "Hãy là học viên đầu tiên chia sẻ cảm nhận sau khi tham gia khóa học này."
                  : "Đăng ký khóa học để trải nghiệm nội dung và gửi đánh giá đã xác thực."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {data.items.map((item) => (
              <article key={item.reviewId} className="space-y-3 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 font-heading text-sm font-bold text-blue-700">
                      {item.studentName.charAt(0).toUpperCase()}
                    </span>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          {item.studentName}
                        </p>
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Đã xác thực · {item.progressPercentAtReview}% tiến độ
                        </span>
                        {item.editCount > 0 && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Đã chỉnh sửa (1/1)
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <StarRatingDisplay rating={item.rating} size="xs" />
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {item.canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditOnceComposer(item)}
                      className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      Chỉnh sửa (còn 1 lần)
                    </button>
                  )}
                </div>

                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                  {item.comment}
                </p>

                {item.adminReply && (
                  <div className="border-l-2 border-blue-700 bg-blue-50/55 py-2.5 pr-3 pl-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-blue-800">
                        Phản hồi từ {item.adminRepliedByName || "Ban Đào tạo English Lab AI"}
                      </span>
                      {item.adminRepliedAt && (
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatDateTime(item.adminRepliedAt)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                      {item.adminReply}
                    </p>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {/* Footer Pagination (Always visible even when totalPages <= 1) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-white/40 px-5 py-3.5 text-xs text-slate-600 sm:px-6">
          <span className="tabular-nums">
            Trang {currentPage} / {totalPages} · Tổng {data?.totalFilteredCount ?? 0} đánh giá
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-9 items-center rounded border border-slate-300 bg-white px-3 font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Trước
            </button>
            <span className="inline-flex h-9 min-w-9 items-center justify-center rounded bg-blue-700 px-2.5 font-semibold text-white tabular-nums">
              {currentPage}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-9 items-center rounded border border-slate-300 bg-white px-3 font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Sau
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
