"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatDateTime, parseApiError } from "@/lib/format";
import { learningService } from "@/services";
import type { MyCourseItemResponse } from "@/types";

function MyCoursesContent() {
  const [items, setItems] = useState<MyCourseItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const data = await learningService.getMyCourses();
        if (mounted) {
          setItems(data);
        }
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải danh sách khóa học của bạn.").message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Mobile-First Header — Thứ tự nút chuẩn Rule: [Phụ (Secondary)] → [Chính (Primary)] */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Khóa học của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tiếp tục học các khóa học đã kích hoạt và theo dõi tiến độ hoàn thành.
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

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="liquid-glass h-72 animate-pulse rounded-lg" />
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
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((course) => (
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
                <div className="flex h-40 items-center justify-center bg-slate-100/75 text-sm font-semibold text-slate-700">
                  English Lab AI · {course.level}
                </div>
              )}

              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                    {course.level}
                  </span>
                  {course.courseStatus === "Hidden" && (
                    <span
                      title="Khóa học đã ngừng bán mới nhưng bạn vẫn giữ đầy đủ quyền học"
                      className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                    >
                      Lưu trữ
                    </span>
                  )}
                </div>

                <h2 className="font-heading line-clamp-2 text-[18px] leading-[1.35] font-semibold text-slate-900">
                  {course.title}
                </h2>
                <p className="mt-1 text-xs italic text-slate-700">
                  Kích hoạt: {formatDateTime(course.activatedAt)}
                </p>

                <div className="mt-auto space-y-2 pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700">
                      Hoàn thành <strong className="text-slate-900">{course.completedLessons}</strong> /{" "}
                      {course.totalRequiredLessons} bài bắt buộc
                    </span>
                    <strong
                      className={`tabular-nums ${
                        course.progressPercent >= 100 ? "text-emerald-600" : "text-blue-700"
                      }`}
                    >
                      {course.progressPercent}%
                    </strong>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className={`h-full rounded-full transition-all ${
                        course.progressPercent >= 100 ? "bg-emerald-500" : "bg-blue-700"
                      }`}
                      style={{ width: `${Math.min(100, course.progressPercent)}%` }}
                    />
                  </div>
                </div>

                {/* Thứ tự nút chuẩn Rule: [Chi tiết (Secondary — trái)] → [Tiếp tục học (Primary — phải)] */}
                <div className="mt-4 flex gap-2">
                  <Link
                    href={`/courses/${course.slug}`}
                    className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white/75 px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Chi tiết
                  </Link>
                  <Link
                    href={
                      course.nextLessonId
                        ? `/learn/${course.courseId}/${course.nextLessonId}`
                        : `/learn/${course.courseId}`
                    }
                    className="inline-flex h-10 flex-1 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                  >
                    {course.progressPercent > 0 ? "Tiếp tục học" : "Bắt đầu học"}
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

export default function MyCoursesPage() {
  return (
    <ProtectedRoute>
      <MyCoursesContent />
    </ProtectedRoute>
  );
}
