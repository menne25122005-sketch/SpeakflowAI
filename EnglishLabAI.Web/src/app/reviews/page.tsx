"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { StarRatingDisplay, StarRatingInput } from "@/components/StarRating";
import { AppSelect } from "@/components/ui/AppSelect";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, reviewService } from "@/services";
import type {
  CourseReviewItemResponse,
  PublicCourseCardResponse,
  PublicCourseReviewListResponse,
} from "@/types";

const PAGE_SIZE = 10;

function ReviewsPageContent() {
  const searchParams = useSearchParams();
  const initialCourseId = searchParams.get("courseId") ?? "";
  const { isAuthenticated, isStudent } = useAuth();
  const toast = useToast();

  const [courses, setCourses] = useState<PublicCourseCardResponse[]>([]);
  const [data, setData] = useState<PublicCourseReviewListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [courseFilter, setCourseFilter] = useState(initialCourseId);
  const [ratingFilter, setRatingFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Create / Edit once composer
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [ratingInput, setRatingInput] = useState(5);
  const [commentInput, setCommentInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void courseService
      .getPublicCatalog()
      .then((res) => {
        if (mounted) setCourses(res.courses);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadReviews = useCallback(async () => {
    setError(null);
    try {
      const res = await reviewService.getPublicReviews({
        courseId: courseFilter ? Number(courseFilter) : undefined,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        search: search.trim() || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách đánh giá học viên.").message);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, ratingFilter, search, page]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadReviews();
      },
      search.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [loadReviews, search]);

  const eligibleCourses = data?.eligibleCourses ?? [];
  const createableCourses = eligibleCourses.filter((c) => c.canCreate);

  function openNewReviewComposer() {
    setEditingReviewId(null);
    setSelectedCourseId(createableCourses[0] ? String(createableCourses[0].courseId) : "");
    setRatingInput(5);
    setCommentInput("");
    setFormError(null);
    setComposerOpen(true);
  }

  function openEditOnceComposer(item: CourseReviewItemResponse) {
    if (!item.canEdit) return;
    setEditingReviewId(item.reviewId);
    setSelectedCourseId(String(item.courseId));
    setRatingInput(item.rating);
    setCommentInput(item.comment);
    setFormError(null);
    setComposerOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmitComposer(e?: FormEvent) {
    e?.preventDefault();
    if (submitting) return;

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
        toast.success("Đã cập nhật đánh giá của bạn (đã sử dụng 1/1 lần chỉnh sửa).");
      } else {
        const cid = Number(selectedCourseId);
        if (!cid) {
          setFormError("Vui lòng chọn khóa học đã đăng ký để đánh giá.");
          setSubmitting(false);
          return;
        }
        await reviewService.createReview({
          courseId: cid,
          rating: ratingInput,
          comment: trimmed,
        });
        toast.success("Cảm ơn bạn đã gửi đánh giá công khai trên English Lab AI!");
      }

      setComposerOpen(false);
      setEditingReviewId(null);
      setCommentInput("");
      setRatingInput(5);
      setPage(1);
      await loadReviews();
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu đánh giá.").message;
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const summary = data?.summary;
  const totalReviews = summary?.totalReviews ?? 0;
  const avgRating = summary?.averageRating ?? 0;
  const hasFilters = Boolean(courseFilter || ratingFilter || search.trim());

  const starBars = [
    { star: 5, count: summary?.fiveStarCount ?? 0 },
    { star: 4, count: summary?.fourStarCount ?? 0 },
    { star: 3, count: summary?.threeStarCount ?? 0 },
    { star: 2, count: summary?.twoStarCount ?? 0 },
    { star: 1, count: summary?.oneStarCount ?? 0 },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[26px] leading-[1.25] font-bold text-slate-900 sm:text-[32px]">
            Cảm nhận &amp; Đánh giá học viên
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Mọi đánh giá đều đến từ học viên đã đăng ký khóa học thật, hiển thị công khai và không bị ẩn.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <Link
            href="/courses"
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Khám phá khóa học
          </Link>
          {isStudent && createableCourses.length > 0 && (
            <button
              type="button"
              onClick={openNewReviewComposer}
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Viết đánh giá khóa học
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

      {/* Inline Review Composer (Create or Edit Once) */}
      {composerOpen && (
        <section className="liquid-glass rounded-lg border-l-4 border-l-blue-700 p-5 sm:p-6">
          <form
            onSubmit={(e) => void handleSubmitComposer(e)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmitComposer();
              }
            }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-semibold text-slate-900">
                  {editingReviewId
                    ? "Chỉnh sửa đánh giá của bạn (Lần sửa duy nhất 1/1)"
                    : "Gửi đánh giá khóa học đã đăng ký"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {editingReviewId
                    ? "Sau khi lưu chỉnh sửa này, đánh giá sẽ được khóa cố định để đảm bảo minh bạch."
                    : "Đánh giá của bạn sẽ hiển thị công khai và được phép chỉnh sửa tối đa 1 lần."}
                </p>
              </div>
            </div>

            {formError && (
              <AlertMessage
                variant="error"
                message={formError}
                onClose={() => setFormError(null)}
              />
            )}

            {!editingReviewId && (
              <div>
                <label
                  htmlFor="review-course-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-800"
                >
                  Chọn khóa học bạn đã đăng ký *
                </label>
                <AppSelect
                  id="review-course-select"
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                >
                  {createableCourses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.courseTitle} (Tiến độ: {c.progressPercent}%)
                    </option>
                  ))}
                </AppSelect>
              </div>
            )}

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-800">
                Mức độ hài lòng *
              </span>
              <StarRatingInput
                value={ratingInput}
                onChange={setRatingInput}
                disabled={submitting}
              />
            </div>

            <div>
              <label
                htmlFor="review-comment-input"
                className="mb-1.5 block text-xs font-semibold text-slate-800"
              >
                Nhận xét chi tiết *
              </label>
              <textarea
                id="review-comment-input"
                rows={4}
                maxLength={1000}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Chia sẻ trải nghiệm thực tế của bạn về giáo trình, giảng dạy, bài kiểm tra và AI chữa bài (tối thiểu 10 ký tự)..."
                className="w-full rounded-md border border-slate-300 bg-white/95 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>Nhấn Ctrl+Enter để gửi nhanh</span>
                <span className="tabular-nums">{commentInput.trim().length}/1000</span>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setComposerOpen(false);
                  setEditingReviewId(null);
                  setFormError(null);
                }}
                className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting
                  ? "Đang gửi..."
                  : editingReviewId
                    ? "Lưu chỉnh sửa (1/1)"
                    : "Gửi đánh giá công khai"}
              </button>
            </div>
          </form>
        </section>
      )}

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Filter Bar + Reviews Feed (1 panel kính phẳng) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="border-b border-slate-200/80 bg-white/35 p-4 sm:px-6">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo tên học viên, khóa học hoặc nội dung nhận xét..."
                aria-label="Tìm kiếm đánh giá học viên"
                className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            <div className="lg:col-span-4">
              <AppSelect
                surface="glass"
                value={courseFilter}
                onChange={(e) => {
                  setCourseFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo khóa học"
              >
                <option value="">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AppSelect>
            </div>

            <div className="lg:col-span-2">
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

            <div className="lg:col-span-1">
              <button
                type="button"
                disabled={!hasFilters}
                onClick={() => {
                  setCourseFilter("");
                  setRatingFilter("");
                  setSearch("");
                  setPage(1);
                }}
                className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                Đặt lại
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5 sm:p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-md bg-slate-200/70" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="font-heading text-base font-semibold text-slate-900">
              Không tìm thấy đánh giá nào phù hợp
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {hasFilters
                ? "Thử xóa bộ lọc để xem toàn bộ đánh giá của học viên trên hệ thống."
                : isAuthenticated
                  ? "Hãy là học viên đầu tiên chia sẻ trải nghiệm học tập của bạn."
                  : "Đăng ký khóa học trên English Lab AI để trải nghiệm và gửi đánh giá."}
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
                        <Link
                          href={`/courses/${item.courseSlug}`}
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {item.courseTitle}
                        </Link>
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
                  <div className="border-l-2 border-blue-700 bg-blue-50/55 py-2.5 pl-4 pr-3">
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

        {/* Footer Pagination (Always visible) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-white/40 px-5 py-3.5 text-xs text-slate-600 sm:px-6">
          <span className="tabular-nums">
            Trang {data?.page ?? page} / {Math.max(1, data?.totalPages ?? 1)} · Tổng{" "}
            {data?.totalFilteredCount ?? 0} đánh giá
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={(data?.page ?? page) <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-9 items-center rounded border border-slate-300 bg-white px-3 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Trước
            </button>
            <span className="inline-flex h-9 min-w-9 items-center justify-center rounded bg-blue-700 px-2.5 font-semibold text-white tabular-nums">
              {data?.page ?? page}
            </span>
            <button
              type="button"
              disabled={(data?.page ?? page) >= Math.max(1, data?.totalPages ?? 1)}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex h-9 items-center rounded border border-slate-300 bg-white px-3 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Sau
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function ReviewsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="liquid-glass h-32 animate-pulse rounded-lg" />
          <div className="liquid-glass h-64 animate-pulse rounded-lg" />
        </div>
      }
    >
      <ReviewsPageContent />
    </Suspense>
  );
}
