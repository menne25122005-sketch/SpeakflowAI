"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { BrandMascot } from "@/components/BrandMascot";
import { useAuth } from "@/hooks/useAuth";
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
import { courseService, learningService } from "@/services";
import type { MyCourseItemResponse, PublicCourseCardResponse } from "@/types";

export default function HomePage() {
  const { isAuthenticated, isAdmin, isStudent } = useAuth();
  const [catalogCourses, setCatalogCourses] = useState<PublicCourseCardResponse[]>([]);
  const [rawMyCourses, setRawMyCourses] = useState<MyCourseItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMyCourses, setLoadingMyCourses] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myCourses = useMemo(
    () => (isAuthenticated ? rawMyCourses : []),
    [isAuthenticated, rawMyCourses],
  );

  useEffect(() => {
    let mounted = true;
    async function loadCatalog() {
      try {
        const catalog = await courseService.getPublicCatalog();
        if (mounted) {
          setCatalogCourses(catalog.courses);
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
    void loadCatalog();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;

    let mounted = true;
    async function loadOwned() {
      setLoadingMyCourses(true);
      try {
        const list = await learningService.getMyCourses();
        if (mounted) setRawMyCourses(list);
      } catch {
        if (mounted) setRawMyCourses([]);
      } finally {
        if (mounted) setLoadingMyCourses(false);
      }
    }
    void loadOwned();

    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  const ownedCourseIds = useMemo(
    () => new Set(myCourses.map((c) => c.courseId)),
    [myCourses],
  );

  // Khi đã đăng nhập: tách hoàn toàn khóa chưa mua ra section riêng để không trùng lặp
  const exploreCourses = useMemo(() => {
    if (!isAuthenticated) {
      return catalogCourses.slice(0, 6);
    }
    return catalogCourses
      .filter((c) => !c.isEnrolled && !ownedCourseIds.has(c.courseId))
      .slice(0, 6);
  }, [catalogCourses, isAuthenticated, ownedCourseIds]);

  const visibleMyCourses = useMemo(() => myCourses.slice(0, 6), [myCourses]);
  const showMyCoursesSection = isAuthenticated && (isStudent || myCourses.length > 0);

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
              {!isAuthenticated ? (
                <>
                  <Link
                    href="/courses?price=free"
                    className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/80 px-5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Xem khóa học miễn phí
                  </Link>
                  <Link
                    href="/courses"
                    className="inline-flex h-10 items-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                  >
                    Khám phá khóa học
                  </Link>
                </>
              ) : isAdmin ? (
                <>
                  <Link
                    href="/courses"
                    className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/80 px-5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Khám phá khóa học
                  </Link>
                  <Link
                    href="/admin"
                    className="inline-flex h-10 items-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                  >
                    Vào khu vực Quản trị
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/courses"
                    className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/80 px-5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Khám phá khóa mới
                  </Link>
                  <Link
                    href="/my-courses"
                    className="inline-flex h-10 items-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
                  >
                    Vào khóa học của tôi ({myCourses.length})
                  </Link>
                </>
              )}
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

      {/* SECTION 1 (Dành cho Học viên đã đăng nhập): KHÓA HỌC CỦA TÔI (Đã sở hữu) */}
      {showMyCoursesSection && (
        <section aria-label="Khóa học của tôi" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
                  Khóa học của tôi
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 tabular-nums">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Đã sở hữu · {myCourses.length} khóa
                </span>
              </div>
              <p className="mt-0.5 text-sm text-slate-700">
                Các khóa học bạn đã đăng ký và kích hoạt — bấm tiếp tục để vào thẳng bài đang học dở.
              </p>
            </div>
            <Link
              href="/my-courses"
              className="rounded-md px-2 py-1 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Xem tất cả khóa của tôi
            </Link>
          </div>

          {loadingMyCourses ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="liquid-glass h-72 animate-pulse rounded-lg" />
              ))}
            </div>
          ) : visibleMyCourses.length === 0 ? (
            <div className="liquid-glass flex flex-col items-start justify-between gap-4 rounded-lg px-5 py-6 sm:flex-row sm:items-center sm:px-6">
              <div>
                <p className="font-heading text-base font-semibold text-slate-900">
                  Bạn chưa đăng ký khóa học nào
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  Chọn một khóa học ở mục Khám phá bên dưới hoặc bắt đầu ngay với các khóa học miễn phí.
                </p>
              </div>
              <Link
                href="/courses?price=free"
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                Xem khóa miễn phí
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleMyCourses.map((course) => {
                const totalCount = course.totalLessons || course.totalRequiredLessons;
                const targetLessonId = course.lastLessonId ?? course.nextLessonId;
                const learnHref = targetLessonId
                  ? `/learn/${course.courseId}/${targetLessonId}`
                  : `/learn/${course.courseId}`;
                const isDone = course.progressPercent >= 100;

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
                        className="h-40 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-40 w-full items-center justify-center border-b border-slate-200/75 bg-blue-50/70 text-sm font-semibold text-blue-800">
                        English Lab AI · {course.level}
                      </div>
                    )}

                    <div className="flex flex-1 flex-col p-5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {course.programName && (
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              {course.programName}
                            </span>
                          )}
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                            {course.level}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {isDone ? "Đã hoàn thành" : "Đang học"}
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

                      {course.lastLessonTitle && (
                        <p
                          className="mt-1.5 line-clamp-1 text-xs text-slate-600"
                          title={course.lastLessonTitle}
                        >
                          {isDone ? "Bài gần nhất:" : "Đang học:"}{" "}
                          <strong className="font-medium text-slate-900">
                            {course.lastLessonTitle}
                          </strong>
                        </p>
                      )}

                      {/* Tiến độ học + Xếp loại */}
                      <div className="mt-auto space-y-2 pt-4">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-slate-700">
                            Hoàn thành <strong className="text-slate-900">{course.completedLessons}</strong> /{" "}
                            {totalCount} bài
                          </span>
                          <strong className={isDone ? "text-emerald-600" : "text-blue-700"}>
                            {course.progressPercent}%
                          </strong>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isDone ? "bg-emerald-500" : "bg-blue-700"
                            }`}
                            style={{ width: `${Math.min(100, course.progressPercent)}%` }}
                          />
                        </div>

                        {course.evaluation && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                            <span className="text-slate-600 tabular-nums">
                              Tổng kết:{" "}
                              <strong className="font-semibold text-slate-900">
                                {getFormattedEvaluationScore(course.evaluation)}
                              </strong>
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getGradeBadgeClassName(
                                course.evaluation.gradeLetter,
                                course.evaluation.isGraduated,
                              )}`}
                            >
                              {getShortGradeBadgeLabel(course.evaluation)}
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
              })}
            </div>
          )}
        </section>
      )}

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

      {/* SECTION 2: KHÓA HỌC CHƯA MUA / KHÁM PHÁ THÊM */}
      <section aria-label="Khóa học khám phá thêm" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
                {isAuthenticated ? "Khóa học chưa mua · Khám phá thêm" : "Khóa học nổi bật"}
              </h2>
              {isAuthenticated && exploreCourses.length > 0 && (
                <span className="rounded border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                  Chưa đăng ký · {exploreCourses.length} khóa gợi ý
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-700">
              {isAuthenticated
                ? "Các khóa học bạn chưa đăng ký — xem trước bài giảng mẫu miễn phí trước khi mua."
                : "Các khóa học tiếng Anh đang mở đăng ký và cho phép xem trước bài mẫu."}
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
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="liquid-glass h-80 animate-pulse rounded-lg p-4"
              />
            ))}
          </div>
        ) : exploreCourses.length === 0 ? (
          <div className="liquid-glass rounded-lg px-6 py-10 text-center text-sm text-slate-700">
            {isAuthenticated && myCourses.length > 0 ? (
              <>
                <p className="font-heading text-base font-semibold text-slate-900">
                  Bạn đã sở hữu tất cả các khóa học đang mở hiện tại
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Vào mục Khóa học của tôi để tiếp tục học tập và hoàn thành chứng chỉ.
                </p>
              </>
            ) : (
              "Hiện chưa có khóa học nào được xuất bản công khai."
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {exploreCourses.map((course) => (
              <article
                key={course.courseId}
                className="liquid-glass flex flex-col overflow-hidden rounded-lg transition-colors duration-150 hover:border-blue-700/30"
              >
                {course.thumbnailUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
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
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {course.programName && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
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
                      className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                    >
                      {course.price <= 0 ? "Đăng ký học" : "Xem & Mua"}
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
