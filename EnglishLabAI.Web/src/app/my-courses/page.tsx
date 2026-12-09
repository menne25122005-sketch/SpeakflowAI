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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Khóa học của tôi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tiếp tục học các khóa học đã kích hoạt và theo dõi tiến độ hoàn thành.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/learning-history"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Lịch sử học tập
          </Link>
          <Link
            href="/courses"
            className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-800"
          >
            Khám phá thêm
          </Link>
        </div>
      </div>

      {error && <AlertMessage variant="error" message={error} />}

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-800">
            Bạn chưa đăng ký khóa học nào đang hoạt động
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Hãy khám phá danh mục khóa học tiếng Anh qua video của SpeakFlow AI.
          </p>
          <Link
            href="/courses"
            className="mt-4 inline-block rounded-xl bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
          >
            Xem danh mục khóa học
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((course) => (
            <article
              key={course.courseId}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
            >
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="h-40 w-full object-cover"
                />
              ) : (
                <div className="flex h-40 items-center justify-center bg-gradient-to-br from-indigo-100 to-slate-100 text-sm font-bold text-indigo-800">
                  SpeakFlow AI · {course.level}
                </div>
              )}

              <div className="flex flex-1 flex-col p-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    {course.level}
                  </span>
                  {course.courseStatus === "Hidden" && (
                    <span
                      title="Khóa học đã ngừng bán mới nhưng bạn vẫn giữ đầy đủ quyền học"
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600"
                    >
                      Lưu trữ
                    </span>
                  )}
                </div>

                <h2 className="line-clamp-2 text-base font-bold text-slate-900">{course.title}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Kích hoạt: {formatDateTime(course.activatedAt)}
                </p>

                <div className="mt-auto space-y-2 pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      Hoàn thành <strong>{course.completedLessons}</strong> / {course.totalRequiredLessons} bài bắt buộc
                    </span>
                    <strong className="text-indigo-700">{course.progressPercent}%</strong>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${
                        course.progressPercent >= 100 ? "bg-emerald-600" : "bg-indigo-600"
                      }`}
                      style={{ width: `${Math.min(100, course.progressPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <Link
                    href={
                      course.nextLessonId
                        ? `/learn/${course.courseId}/${course.nextLessonId}`
                        : `/learn/${course.courseId}`
                    }
                    className="flex-1 rounded-xl bg-indigo-700 px-4 py-2 text-center text-xs font-semibold text-white transition hover:bg-indigo-800"
                  >
                    {course.progressPercent > 0 ? "Tiếp tục học" : "Bắt đầu học"}
                  </Link>
                  <Link
                    href={`/courses/${course.slug}`}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Chi tiết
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
