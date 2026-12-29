"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { StarRatingDisplay } from "@/components/StarRating";
import {
  AdminBadge,
  AdminButton,
  AdminEmptyState,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
  AdminTableSkeleton,
  useAdminToast,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, reviewService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminCourseReviewListResponse,
  CourseReviewItemResponse,
} from "@/types";

const PAGE_SIZE = 10;

export default function AdminReviewsPage() {
  const toast = useAdminToast();

  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [data, setData] = useState<AdminCourseReviewListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [courseFilter, setCourseFilter] = useState("");
  const [ratingFilter, setRatingFilter] = useState("");
  const [replyStatusFilter, setReplyStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Reply-once modal
  const [replyTarget, setReplyTarget] = useState<CourseReviewItemResponse | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await reviewService.getAdminReviews({
        courseId: courseFilter ? Number(courseFilter) : undefined,
        rating: ratingFilter ? Number(ratingFilter) : undefined,
        replyStatus: replyStatusFilter || undefined,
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
  }, [courseFilter, ratingFilter, replyStatusFilter, search, page]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadReviews();
      },
      search.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [loadReviews, search]);

  function openReplyModal(item: CourseReviewItemResponse) {
    if (item.hasAdminReply) return;
    setReplyTarget(item);
    setReplyText("");
    setReplyError(null);
  }

  async function handleSubmitReply(e?: FormEvent) {
    e?.preventDefault();
    if (!replyTarget || sendingReply) return;

    const trimmed = replyText.trim();
    if (trimmed.length < 5) {
      setReplyError("Vui lòng nhập nội dung phản hồi tối thiểu 5 ký tự.");
      return;
    }

    setSendingReply(true);
    setReplyError(null);
    try {
      await reviewService.replyReviewOnce(replyTarget.reviewId, { reply: trimmed });
      toast.success(
        `Đã gửi phản hồi công khai (1/1) tới đánh giá của "${replyTarget.studentName}".`,
      );
      setReplyTarget(null);
      setReplyText("");
      await loadReviews();
    } catch (err) {
      const msg = parseApiError(err, "Không thể gửi phản hồi đánh giá.").message;
      setReplyError(msg);
      toast.error(msg);
    } finally {
      setSendingReply(false);
    }
  }

  const hasFilters = Boolean(courseFilter || ratingFilter || replyStatusFilter || search.trim());
  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Đánh giá từ học viên"
        description="Theo dõi phản hồi công khai của học viên theo từng khóa học và gửi phản hồi chính thức từ Ban Đào tạo."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
            loading={loading}
            onClick={() => void loadReviews()}
          >
            Làm mới
          </AdminButton>
        }
      />

      {/* KPI Strip — 4 chỉ số */}
      <AdminMetricStrip
        ariaLabel="Thống kê đánh giá học viên"
        items={[
          {
            label: "Tổng đánh giá công khai",
            value: data?.totalReviews ?? 0,
            subtext: "Hiển thị minh bạch, không thể ẩn/xóa",
            tone: "blue",
            onClick: () => {
              setReplyStatusFilter("");
              setPage(1);
            },
          },
          {
            label: "Điểm trung bình",
            value: data && data.totalReviews > 0 ? `${data.averageRating.toFixed(1)} / 5` : "—",
            subtext: "Mức độ hài lòng trung bình toàn hệ thống",
            tone: "amber",
          },
          {
            label: "Chờ phản hồi",
            value: data?.unrepliedCount ?? 0,
            subtext: "Đánh giá chưa có phản hồi từ Admin",
            tone: "red",
            onClick: () => {
              setReplyStatusFilter((prev) => (prev === "Unreplied" ? "" : "Unreplied"));
              setPage(1);
            },
          },
          {
            label: "Đã phản hồi (1/1)",
            value: data?.repliedCount ?? 0,
            subtext: "Mỗi đánh giá được trả lời tối đa 1 lần",
            tone: "emerald",
            onClick: () => {
              setReplyStatusFilter((prev) => (prev === "Replied" ? "" : "Replied"));
              setPage(1);
            },
          },
        ]}
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Main Flat Panel */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Transparency Policy Strip */}
        <div className="border-b border-slate-200/80 bg-blue-50/45 px-4 py-2.5 text-xs text-slate-700 sm:px-5">
          <strong className="text-slate-900">Quy chế minh bạch đánh giá:</strong> Quản trị viên{" "}
          <strong>không có quyền ẩn hoặc xóa</strong> đánh giá của học viên, chỉ được{" "}
          <strong>trả lời công khai đúng 1 lần duy nhất</strong> cho mỗi đánh giá. Học viên được
          chỉnh sửa đánh giá tối đa 1 lần.
        </div>

        {/* Filter Bar */}
        <div className="border-b border-slate-200/80 bg-white/30 px-4 py-3 sm:px-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <AdminSearchInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                onClear={() => {
                  setSearch("");
                  setPage(1);
                }}
                placeholder="Tìm tên học viên, khóa học, nội dung..."
                aria-label="Tìm kiếm đánh giá học viên"
              />
            </div>

            <div className="lg:col-span-3">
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
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div className="lg:col-span-2">
              <AdminSelect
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
              </AdminSelect>
            </div>

            <div className="lg:col-span-2">
              <AdminSelect
                value={replyStatusFilter}
                onChange={(e) => {
                  setReplyStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo trạng thái phản hồi"
              >
                <option value="">Tất cả phản hồi</option>
                <option value="Unreplied">Chờ phản hồi</option>
                <option value="Replied">Đã phản hồi (1/1)</option>
              </AdminSelect>
            </div>

            <div className="lg:col-span-1">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                disabled={!hasFilters}
                className="w-full"
                onClick={() => {
                  setCourseFilter("");
                  setRatingFilter("");
                  setReplyStatusFilter("");
                  setSearch("");
                  setPage(1);
                }}
              >
                Đặt lại
              </AdminButton>
            </div>
          </div>
        </div>

        {/* List Body */}
        {loading && !data ? (
          <div className="p-5">
            <AdminTableSkeleton rows={5} columns={4} />
          </div>
        ) : items.length === 0 ? (
          <AdminEmptyState
            title="Chưa có đánh giá nào khớp bộ lọc"
            description={
              hasFilters
                ? "Thử thay đổi bộ lọc khóa học, số sao hoặc từ khóa tìm kiếm."
                : "Khi học viên gửi đánh giá công khai cho khóa học, danh sách sẽ hiển thị tại đây để Ban Đào tạo phản hồi."
            }
          />
        ) : (
          <div className="divide-y divide-slate-200/80 bg-white/35">
            {items.map((item) => (
              <article key={item.reviewId} className="space-y-3 px-4 py-4 sm:px-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StarRatingDisplay rating={item.rating} size="sm" />
                      <AdminBadge variant={item.hasAdminReply ? "emerald" : "amber"} dot>
                        {item.hasAdminReply ? "Đã phản hồi (1/1)" : "Chờ phản hồi"}
                      </AdminBadge>
                      <AdminBadge variant="neutral">
                        Tiến độ {item.progressPercentAtReview}%
                      </AdminBadge>
                      {item.editCount > 0 && (
                        <AdminBadge variant="indigo">Học viên đã sửa (1/1)</AdminBadge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-slate-900">{item.studentName}</span>
                      {item.studentEmail && (
                        <span className="text-slate-500">({item.studentEmail})</span>
                      )}
                      <span className="text-slate-300">·</span>
                      <Link
                        href={`/admin/courses/${item.courseId}/content`}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        {item.courseTitle}
                      </Link>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500 tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>

                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                      {item.comment}
                    </p>
                  </div>

                  {/* Hành động duy nhất: Trả lời 1 lần (tuyệt đối không có nút Ẩn/Xóa) */}
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/courses/${item.courseSlug}#reviews`}
                      target="_blank"
                      className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:border-blue-700/40 hover:text-blue-700"
                    >
                      Xem công khai
                    </Link>
                    {!item.hasAdminReply ? (
                      <AdminButton
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => openReplyModal(item)}
                      >
                        Trả lời (1 lần)
                      </AdminButton>
                    ) : (
                      <span className="inline-flex h-9 items-center rounded-md border border-emerald-200 bg-emerald-50/80 px-3 text-xs font-semibold text-emerald-700">
                        Đã khóa phản hồi
                      </span>
                    )}
                  </div>
                </div>

                {item.adminReply && (
                  <div className="border-l-2 border-blue-700 bg-blue-50/55 py-2.5 pl-4 pr-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-blue-800">
                        Phản hồi đã gửi · {item.adminRepliedByName || "Ban Đào tạo English Lab AI"}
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

        <AdminPagination
          page={data?.page ?? page}
          totalPages={Math.max(1, data?.totalPages ?? 1)}
          totalItems={data?.totalFilteredCount ?? items.length}
          itemLabel="đánh giá"
          onPageChange={setPage}
        />
      </section>

      {/* Modal Trả lời đánh giá (1 lần duy nhất) */}
      <AdminModal
        open={replyTarget !== null}
        onClose={() => {
          if (!sendingReply) {
            setReplyTarget(null);
            setReplyText("");
            setReplyError(null);
          }
        }}
        title="Phản hồi đánh giá học viên (1 lần duy nhất)"
        subtitle={
          replyTarget
            ? `${replyTarget.studentName} · ${replyTarget.rating}★ · ${replyTarget.courseTitle}`
            : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          replyTarget ? (
            <>
              <AdminButton
                type="button"
                variant="secondary"
                disabled={sendingReply}
                onClick={() => {
                  setReplyTarget(null);
                  setReplyText("");
                  setReplyError(null);
                }}
              >
                Hủy
              </AdminButton>
              <AdminButton
                type="submit"
                form="admin-review-reply-form"
                variant="primary"
                loading={sendingReply}
              >
                Gửi phản hồi công khai
              </AdminButton>
            </>
          ) : null
        }
      >
        {replyTarget && (
          <form
            id="admin-review-reply-form"
            onSubmit={(e) => void handleSubmitReply(e)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void handleSubmitReply();
              }
            }}
            className="space-y-4"
          >
            {/* Nội dung đánh giá gốc của học viên */}
            <div className="border-l-2 border-amber-600 bg-amber-50/70 py-2.5 pl-3.5 pr-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <StarRatingDisplay rating={replyTarget.rating} size="xs" />
                <span className="font-semibold text-slate-900">{replyTarget.studentName}</span>
                <span className="text-slate-500">· Tiến độ {replyTarget.progressPercentAtReview}%</span>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                {replyTarget.comment}
              </p>
            </div>

            {replyError && (
              <AlertMessage
                variant="error"
                message={replyError}
                onClose={() => setReplyError(null)}
              />
            )}

            <div>
              <label
                htmlFor="admin-review-reply-textarea"
                className="mb-1.5 block text-xs font-semibold text-slate-800"
              >
                Nội dung phản hồi chính thức *
              </label>
              <textarea
                id="admin-review-reply-textarea"
                rows={4}
                maxLength={1000}
                autoFocus
                required
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Nhập lời cảm ơn hoặc phản hồi tiếp thu góp ý gửi tới học viên (tối thiểu 5 ký tự)..."
                className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-amber-800">
                  Lưu ý: Phản hồi hiển thị công khai và không thể sửa hoặc gửi lại sau khi xác nhận.
                </span>
                <span className="text-slate-500 tabular-nums">{replyText.trim().length}/1000</span>
              </div>
            </div>
          </form>
        )}
      </AdminModal>
    </div>
  );
}
