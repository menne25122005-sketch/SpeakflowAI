"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { StarRatingDisplay, StarRatingInput } from "@/components/StarRating";
import { useToast } from "@/contexts/ToastContext";
import { formatDateTime, parseApiError } from "@/lib/format";
import { reviewService } from "@/services";
import type { CourseReviewItemResponse, PublicCourseReviewListResponse } from "@/types";

interface CourseReviewsSectionProps {
  courseId: number;
  courseSlug?: string;
  courseTitle: string;
  isEnrolled: boolean;
  isAuthenticated: boolean;
}

const PAGE_SIZE = 5;

export function CourseReviewsSection({
  courseId,
  courseSlug,
  courseTitle,
  isEnrolled,
  isAuthenticated,
}: CourseReviewsSectionProps) {
  const toast = useToast();

  const [data, setData] = useState<PublicCourseReviewListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  // Create / Edit once state
  const [ratingInput, setRatingInput] = useState(5);
  const [commentInput, setCommentInput] = useState("");
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    try {
      const res = await reviewService.getPublicReviews({
        courseId,
        rating: ratingFilter ?? undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(res);
    } catch {
      // Không chặn trang chi tiết khóa học
    } finally {
      setLoading(false);
    }
  }, [courseId, ratingFilter, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReviews();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReviews]);

  function startEditingMyReview(review: CourseReviewItemResponse) {
    if (!review.canEdit) return;
    setEditingReviewId(review.reviewId);
    setRatingInput(review.rating);
    setCommentInput(review.comment);
    setFormError(null);
  }

  function cancelEditing() {
    setEditingReviewId(null);
    setRatingInput(5);
    setCommentInput("");
    setFormError(null);
  }

  async function handleSubmitReview(e?: FormEvent) {
    e?.preventDefault();
    if (submitting) return;

    const trimmed = commentInput.trim();
    if (trimmed.length < 10) {
      setFormError("Vui lòng nhập nhận xét tối thiểu 10 ký tự để chia sẻ trải nghiệm cụ thể.");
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
        setEditingReviewId(null);
      } else {
        await reviewService.createReview({
          courseId,
          rating: ratingInput,
          comment: trimmed,
        });
        toast.success("Cảm ơn bạn đã gửi đánh giá công khai cho khóa học!");
      }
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

  const summary = data?.summary;
  const totalReviews = summary?.totalReviews ?? 0;
  const avgRating = summary?.averageRating ?? 0;
  const myReview = data?.myReview ?? null;
  const canCreate = Boolean(data?.canSubmitReviewForCourse && isEnrolled && !myReview);

  const starBars = [
    { star: 5, count: summary?.fiveStarCount ?? 0 },
    { star: 4, count: summary?.fourStarCount ?? 0 },
    { star: 3, count: summary?.threeStarCount ?? 0 },
    { star: 2, count: summary?.twoStarCount ?? 0 },
    { star: 1, count: summary?.oneStarCount ?? 0 },
  ];

  return (
    <section
      id="reviews"
      aria-label="Đánh giá từ học viên"
      className="liquid-glass overflow-hidden rounded-lg"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-4 sm:px-6">
        <div>
          <h2 className="font-heading text-base font-semibold text-slate-900">
            Đánh giá từ học viên ({totalReviews})
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            100% đánh giá từ học viên đã đăng ký khóa học, hiển thị công khai và minh bạch.
          </p>
        </div>
        <Link
          href={`/courses/${courseSlug || courseId}/reviews`}
          className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          Xem tất cả đánh giá
        </Link>
      </div>

      {/* Summary Bar (Flat 2-column split, 0 nested cards) */}
      <div className="grid grid-cols-1 divide-y divide-slate-200/80 border-b border-slate-200/80 bg-white/35 md:grid-cols-12 md:divide-x md:divide-y-0">
        <div className="flex flex-col items-center justify-center px-5 py-5 text-center md:col-span-4">
          <p className="font-heading text-4xl font-bold text-slate-900 tabular-nums">
            {totalReviews > 0 ? avgRating.toFixed(1) : "—"}
          </p>
          <div className="mt-1.5">
            <StarRatingDisplay rating={avgRating} size="md" />
          </div>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {totalReviews > 0 ? `${totalReviews} đánh giá đã xác thực` : "Chưa có đánh giá nào"}
          </p>
        </div>

        <div className="space-y-1.5 px-5 py-4 md:col-span-8">
          {starBars.map((bar) => {
            const pct = totalReviews > 0 ? Math.round((bar.count / totalReviews) * 100) : 0;
            const isActive = ratingFilter === bar.star;
            return (
              <button
                key={bar.star}
                type="button"
                onClick={() => {
                  setRatingFilter((prev) => (prev === bar.star ? null : bar.star));
                  setPage(1);
                }}
                className={`flex w-full items-center gap-3 rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  isActive ? "bg-amber-100/80 font-semibold text-amber-900" : "hover:bg-white/70"
                }`}
              >
                <span className="w-10 shrink-0 text-left font-semibold text-slate-800 tabular-nums">
                  {bar.star} sao
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/90">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-14 shrink-0 text-right text-slate-600 tabular-nums">
                  {bar.count} ({pct}%)
                </span>
              </button>
            );
          })}
          {ratingFilter !== null && (
            <div className="pt-1 text-right">
              <button
                type="button"
                onClick={() => {
                  setRatingFilter(null);
                  setPage(1);
                }}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Bỏ lọc {ratingFilter} sao
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Student Create / Edit-Once Zone */}
      {(canCreate || myReview) && (
        <div className="border-b border-slate-200/80 bg-blue-50/35 px-5 py-4 sm:px-6">
          {canCreate || editingReviewId ? (
            <form
              onSubmit={(e) => void handleSubmitReview(e)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSubmitReview();
                }
              }}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-heading text-sm font-semibold text-slate-900">
                  {editingReviewId
                    ? "Chỉnh sửa đánh giá của bạn (Lần sửa duy nhất 1/1)"
                    : `Viết đánh giá của bạn cho "${courseTitle}"`}
                </p>
                <span className="text-[11px] font-medium text-amber-800">
                  {editingReviewId
                    ? "Sau khi lưu sẽ không thể chỉnh sửa thêm lần nữa"
                    : "Đánh giá công khai · Được chỉnh sửa tối đa 1 lần"}
                </span>
              </div>

              {formError && (
                <AlertMessage
                  variant="error"
                  message={formError}
                  onClose={() => setFormError(null)}
                />
              )}

              <div>
                <StarRatingInput
                  value={ratingInput}
                  onChange={setRatingInput}
                  disabled={submitting}
                />
              </div>

              <div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm thực tế của bạn về bài giảng video, bài kiểm tra, AI chữa bài hoặc tài liệu học tập (tối thiểu 10 ký tự)..."
                  className="w-full rounded-md border border-slate-300 bg-white/95 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Nhấn Ctrl+Enter để gửi nhanh</span>
                  <span className="tabular-nums">{commentInput.trim().length}/1000</span>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                {editingReviewId && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={cancelEditing}
                    className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Hủy
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  {submitting
                    ? "Đang gửi..."
                    : editingReviewId
                      ? "Lưu chỉnh sửa (1/1)"
                      : "Gửi đánh giá"}
                </button>
              </div>
            </form>
          ) : myReview ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900">Đánh giá của bạn:</span>
                  <StarRatingDisplay rating={myReview.rating} size="xs" />
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {myReview.canEdit
                      ? "Còn 1 lần chỉnh sửa"
                      : "Đã sử dụng hết 1/1 lần chỉnh sửa"}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-slate-700">{myReview.comment}</p>
              </div>

              {myReview.canEdit && (
                <button
                  type="button"
                  onClick={() => startEditingMyReview(myReview)}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Chỉnh sửa (còn 1 lần)
                </button>
              )}
            </div>
          ) : null}
        </div>
      )}

      {!isEnrolled && (
        <div className="border-b border-slate-200/80 bg-slate-50/70 px-5 py-2.5 text-xs text-slate-600 sm:px-6">
          {isAuthenticated
            ? "Đăng ký tham gia khóa học này để gửi đánh giá học viên đã xác thực."
            : "Đăng nhập và đăng ký khóa học để gửi đánh giá trải nghiệm học tập của bạn."}
        </div>
      )}

      {/* Review List */}
      {loading ? (
        <div className="space-y-3 p-5 sm:p-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-md bg-slate-200/70" />
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="px-6 py-10 text-center text-sm text-slate-600">
          {ratingFilter
            ? `Chưa có đánh giá ${ratingFilter} sao nào cho khóa học này.`
            : "Chưa có đánh giá nào cho khóa học này."}
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80">
          {data.items.map((item) => (
            <article key={item.reviewId} className="space-y-3 px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 font-heading text-xs font-bold text-blue-700">
                    {item.studentName.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-semibold text-slate-900">{item.studentName}</p>
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Đã xác thực · {item.progressPercentAtReview}%
                      </span>
                      {item.editCount > 0 && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          Đã chỉnh sửa
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <StarRatingDisplay rating={item.rating} size="xs" />
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {item.canEdit && editingReviewId !== item.reviewId && (
                  <button
                    type="button"
                    onClick={() => startEditingMyReview(item)}
                    className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
                  >
                    Chỉnh sửa (1 lần)
                  </button>
                )}
              </div>

              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                {item.comment}
              </p>

              {item.adminReply && (
                <div className="border-l-2 border-blue-700 bg-blue-50/55 py-2.5 pl-3.5 pr-3">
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-white/40 px-5 py-3 text-xs text-slate-600 sm:px-6">
        <span className="tabular-nums">
          Trang {data?.page ?? page} / {Math.max(1, data?.totalPages ?? 1)} · Tổng{" "}
          {data?.totalFilteredCount ?? 0} đánh giá
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={(data?.page ?? page) <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex h-8 items-center rounded border border-slate-300 bg-white px-2.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Trước
          </button>
          <span className="inline-flex h-8 min-w-8 items-center justify-center rounded bg-blue-700 px-2 font-semibold text-white tabular-nums">
            {data?.page ?? page}
          </span>
          <button
            type="button"
            disabled={(data?.page ?? page) >= Math.max(1, data?.totalPages ?? 1)}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex h-8 items-center rounded border border-slate-300 bg-white px-2.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Sau
          </button>
        </div>
      </div>
    </section>
  );
}
