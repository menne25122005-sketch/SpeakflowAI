"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { BrandMascot } from "@/components/BrandMascot";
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
    <div className="space-y-8">
      {/* Hero Section — Liquid Glass Surface + Brand Mascot */}
      <section className="liquid-glass rounded-lg px-6 py-8 sm:px-10 sm:py-11">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <span className="inline-flex items-center rounded bg-amber-100 px-2.5 py-1 text-[11px] font-bold tracking-[0.07em] text-amber-800 uppercase">
              TÍCH HỢP AI · VIDEO LMS
            </span>
            <h1 className="font-heading text-[32px] leading-[1.2] font-bold tracking-[-0.01em] text-slate-900 sm:text-[40px]">
              Học tiếng Anh qua video bài bản, tích hợp AI đánh giá chuyên sâu
            </h1>
            <p className="max-w-2xl text-[15px] leading-[1.5] text-slate-700">
              Theo dõi tiến độ chi tiết từng bài học, tải tài liệu đính kèm, làm bài kiểm tra trắc nghiệm
              chấm điểm tự động và nhận giải thích lỗi sai trực tiếp từ Google Gemini AI.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link
                href="/courses"
                className="rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
              >
                Khám phá khóa học
              </Link>
              {!isAuthenticated ? (
                <>
                  <Link
                    href="/register"
                    className="rounded-md border border-slate-200 bg-white/80 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Đăng ký học viên
                  </Link>
                  <Link
                    href="/login"
                    className="rounded-md px-4 py-2.5 text-sm font-medium text-blue-700 transition-colors duration-150 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Đăng nhập
                  </Link>
                </>
              ) : isAdmin ? (
                <Link
                  href="/admin"
                  className="rounded-md border border-slate-200 bg-white/80 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Vào khu vực Quản trị
                </Link>
              ) : isStudent ? (
                <Link
                  href="/my-courses"
                  className="rounded-md border border-slate-200 bg-white/80 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Vào khóa học của tôi
                </Link>
              ) : null}
            </div>
          </div>

          <div className="flex justify-center lg:col-span-4 lg:justify-end">
            <BrandMascot
              className="h-48 w-48 sm:h-56 sm:w-56"
              alt="Mascot English Lab AI — Trợ lý học tiếng Anh"
            />
          </div>
        </div>
      </section>

      {/* Core Value Strip — 1 bề mặt kính, chia 3 cột bằng đường kẻ mảnh (không lồng card) */}
      <section className="liquid-glass rounded-lg">
        <div className="grid divide-y divide-slate-200/80 md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-6">
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Video bài giảng &amp; tài liệu
            </h2>
            <p className="mt-2 text-sm leading-[1.5] text-slate-700">
              Cấu trúc chương – bài học rõ ràng, hỗ trợ phát video trực tiếp, tự động lưu vị trí xem và tải
              tài liệu đính kèm.
            </p>
          </div>

          <div className="p-6">
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Tiến độ minh bạch &amp; chứng chỉ
            </h2>
            <p className="mt-2 text-sm leading-[1.5] text-slate-700">
              Tự động ghi nhận phần trăm hoàn thành từng bài học, lịch sử truy cập và cấp chứng chỉ khi đạt
              đủ điều kiện khóa học.
            </p>
          </div>

          <div className="p-6">
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              AI hỗ trợ kiểm tra đánh giá
            </h2>
            <p className="mt-2 text-sm leading-[1.5] text-slate-700">
              Google Gemini hỗ trợ giảng viên biên soạn câu hỏi có kiểm duyệt và giải thích chi tiết lỗi sai
              bằng tiếng Việt sau khi nộp bài.
            </p>
          </div>
        </div>
      </section>

      {/* Featured Courses */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
              Khóa học nổi bật
            </h2>
            <p className="mt-0.5 text-sm text-slate-700">
              Các khóa học tiếng Anh đang mở đăng ký và cho phép xem trước bài mẫu.
            </p>
          </div>
          <Link
            href="/courses"
            className="rounded-md px-2 py-1 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Xem tất cả khóa học
          </Link>
        </div>

        {error && <AlertMessage variant="error" message={error} />}

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="liquid-glass h-80 animate-pulse rounded-lg p-4"
              />
            ))}
          </div>
        ) : courses.length === 0 ? (
          <div className="liquid-glass rounded-lg px-6 py-12 text-center text-sm text-slate-700">
            Hiện chưa có khóa học nào được xuất bản công khai.
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <article
                key={course.courseId}
                className="liquid-glass flex flex-col overflow-hidden rounded-lg transition-colors duration-150 hover:border-blue-700/30"
              >
                {course.thumbnailUrl ? (
                  <img
                    src={course.thumbnailUrl}
                    alt={course.title}
                    className="h-44 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-44 w-full items-center justify-center bg-slate-100/80 text-sm font-semibold text-slate-700">
                    English Lab AI · {course.level}
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                      {course.level}
                    </span>
                    {course.isEnrolled && (
                      <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Đã đăng ký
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
                  <p className="mt-2 line-clamp-2 flex-1 text-sm leading-[1.5] text-slate-700">
                    {course.description || "Khóa học tiếng Anh trực tuyến theo lộ trình bài bản."}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3">
                    <div>
                      <p className="text-[13px] italic text-slate-700">
                        {course.lessonCount} bài · {formatTotalDurationLabel(course.totalDurationSeconds)}
                      </p>
                      <p className="text-base font-bold text-blue-700 tabular-nums">
                        {formatCurrencyVnd(course.price)}
                      </p>
                    </div>
                    <Link
                      href={`/courses/${course.slug}`}
                      className="rounded-md bg-blue-700 px-3.5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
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
