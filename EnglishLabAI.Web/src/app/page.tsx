"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { useAuth } from "@/hooks/useAuth";
import {
  formatCurrencyVnd,
  formatTotalDurationLabel,
  parseApiError,
} from "@/lib/format";
import { courseService } from "@/services";
import type { PublicCourseCardResponse } from "@/types";

export default function HomePage() {
  const { isAuthenticated, isAdmin, isStudent } = useAuth();
  const [courses, setCourses] = useState<PublicCourseCardResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadFeatured() {
      try {
        const catalog = await courseService.getPublicCatalog();
        if (mounted) {
          setCourses(catalog.courses.slice(0, 6));
        }
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không thể tải danh sách khóa học nổi bật.").message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    void loadFeatured();
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-indigo-700 px-6 py-12 text-white shadow-lg sm:px-10 sm:py-16">
        <div className="relative z-10 max-w-3xl space-y-5">
          <span className="inline-flex items-center rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-indigo-100 backdrop-blur">
            SpeakFlow AI · Nền tảng LMS Video &amp; AI Đánh Giá
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
            Học tiếng Anh qua video bài giảng bài bản, tích hợp AI hỗ trợ đánh giá
          </h1>
          <p className="text-base leading-relaxed text-indigo-100 sm:text-lg">
            Theo dõi tiến độ chi tiết từng bài học, tải tài liệu đính kèm, làm bài kiểm tra trắc nghiệm
            chấm điểm tự động và nhận giải thích lỗi sai chuyên sâu từ Google Gemini AI.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/courses"
              className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-900 shadow-sm transition hover:bg-indigo-50"
            >
              Khám phá khóa học
            </Link>
            {!isAuthenticated ? (
              <>
                <Link
                  href="/register"
                  className="rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                >
                  Đăng ký học viên
                </Link>
                <Link
                  href="/login"
                  className="rounded-xl border border-white/20 px-5 py-3 text-sm font-medium text-indigo-100 transition hover:bg-white/10"
                >
                  Đăng nhập
                </Link>
              </>
            ) : isAdmin ? (
              <Link
                href="/admin"
                className="rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Vào khu vực Quản trị
              </Link>
            ) : isStudent ? (
              <Link
                href="/my-courses"
                className="rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Vào khóa học của tôi
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-lg font-bold text-indigo-700">
            01
          </div>
          <h2 className="text-base font-bold text-slate-900">Học qua video &amp; tài liệu</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Cấu trúc chương – bài học rõ ràng, hỗ trợ phát video MP4 cục bộ &amp; YouTube, tự động lưu vị trí xem và tải tài liệu đính kèm.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-lg font-bold text-emerald-700">
            02
          </div>
          <h2 className="text-base font-bold text-slate-900">Theo dõi tiến độ minh bạch</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Tự động ghi nhận phần trăm hoàn thành từng bài học, lịch sử truy cập và tỷ lệ hoàn thành khóa học theo đúng điều kiện cấp chứng chỉ.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-lg font-bold text-sky-700">
            03
          </div>
          <h2 className="text-base font-bold text-slate-900">AI hỗ trợ kiểm tra đánh giá</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Ứng dụng Google Gemini hỗ trợ giảng viên biên soạn câu hỏi có kiểm duyệt và giải thích chi tiết lỗi sai cho học viên sau khi nộp bài.
          </p>
        </div>
      </section>

      {/* Featured Courses */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Khóa học nổi bật</h2>
            <p className="text-sm text-slate-600">
              Các khóa học tiếng Anh đang mở đăng ký và cho phép xem trước bài mẫu.
            </p>
          </div>
          <Link
            href="/courses"
            className="text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          >
            Xem tất cả khóa học →
          </Link>
        </div>

        {error && <AlertMessage variant="error" message={error} />}

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
              />
            ))}
          </div>
        ) : courses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
            Hiện chưa có khóa học nào được xuất bản công khai.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <article
                key={course.courseId}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md"
              >
                {course.thumbnailUrl ? (
                  <img
                    src={course.thumbnailUrl}
                    alt={course.title}
                    className="h-44 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-44 w-full items-center justify-center bg-gradient-to-br from-indigo-100 to-slate-100 text-sm font-bold text-indigo-800">
                    SpeakFlow AI · {course.level}
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      {course.level}
                    </span>
                    {course.isEnrolled && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        Đã đăng ký
                      </span>
                    )}
                  </div>
                  <h3 className="line-clamp-2 text-base font-bold text-slate-900">
                    <Link href={`/courses/${course.slug}`} className="hover:text-indigo-700">
                      {course.title}
                    </Link>
                  </h3>
                  <p className="mt-2 line-clamp-2 flex-1 text-sm text-slate-600">
                    {course.description || "Khóa học tiếng Anh trực tuyến theo lộ trình bài bản."}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {course.lessonCount} bài · {formatTotalDurationLabel(course.totalDurationSeconds)}
                      </p>
                      <p className="text-base font-bold text-indigo-700">
                        {formatCurrencyVnd(course.price)}
                      </p>
                    </div>
                    <Link
                      href={`/courses/${course.slug}`}
                      className="rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-800"
                    >
                      {course.isEnrolled ? "Vào học" : "Xem chi tiết"}
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
