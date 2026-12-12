"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { useAuth } from "@/hooks/useAuth";
import {
  formatCurrencyVnd,
  formatDuration,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { certificateService, courseService, orderService, quizService } from "@/services";
import type { PublicCourseDetailResponse, StudentCourseQuizItemResponse } from "@/types";

export default function CourseDetailPage() {
  const params = useParams<{ slugOrId: string }>();
  const router = useRouter();
  const slugOrId = params?.slugOrId;
  const { isAuthenticated } = useAuth();

  const [course, setCourse] = useState<PublicCourseDetailResponse | null>(null);
  const [courseQuizzes, setCourseQuizzes] = useState<StudentCourseQuizItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [certStatusMsg, setCertStatusMsg] = useState<string | null>(null);
  const [claimingCert, setClaimingCert] = useState(false);

  useEffect(() => {
    if (!slugOrId) return;
    let mounted = true;
    async function loadDetail() {
      setLoading(true);
      setError(null);
      try {
        const data = await courseService.getPublicCourseDetail(slugOrId);
        if (mounted) {
          setCourse(data);
          if (data.isEnrolled) {
            quizService
              .getCourseQuizzes(data.courseId)
              .then((qList) => {
                if (mounted) setCourseQuizzes(qList);
              })
              .catch(() => {
                if (mounted) setCourseQuizzes([]);
              });
          } else {
            setCourseQuizzes([]);
          }
        }
      } catch (err) {
        if (mounted) {
          setError(parseApiError(err, "Không tìm thấy khóa học hoặc khóa học không khả dụng.").message);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }
    void loadDetail();
    return () => {
      mounted = false;
    };
  }, [slugOrId]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="h-96 animate-pulse rounded-2xl bg-white lg:col-span-2" />
          <div className="h-80 animate-pulse rounded-2xl bg-white" />
        </div>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="space-y-4">
        <AlertMessage variant="error" message={error || "Không tìm thấy khóa học."} />
        <Link
          href="/courses"
          className="inline-block rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
        >
          ← Quay lại danh mục khóa học
        </Link>
      </div>
    );
  }

  async function handleBuyOrEnroll() {
    if (!course) return;
    if (!isAuthenticated) {
      router.push(`/login?redirect=${encodeURIComponent(`/courses/${course.slug}`)}`);
      return;
    }

    setCreatingOrder(true);
    setActionError(null);
    try {
      const order = await orderService.createOrder({
        courseId: course.courseId,
        paymentMethod: course.price <= 0 ? "Free" : "QR_Sandbox",
      });
      router.push(`/orders/${order.orderId}`);
    } catch (err) {
      setActionError(parseApiError(err, "Không thể tạo đơn đăng ký khóa học.").message);
    } finally {
      setCreatingOrder(false);
    }
  }

  async function handleClaimCertificate() {
    if (!course) return;
    setClaimingCert(true);
    setActionError(null);
    setCertStatusMsg(null);
    try {
      const res = await certificateService.claimCertificate(course.courseId);
      if (res.issued && res.certificate) {
        router.push(`/certificates/${encodeURIComponent(res.certificate.certificateCode)}`);
      } else {
        setCertStatusMsg(res.message);
      }
    } catch (err) {
      setActionError(parseApiError(err, "Không thể kiểm tra điều kiện cấp chứng chỉ.").message);
    } finally {
      setClaimingCert(false);
    }
  }

  const objectiveLines = course.objectives
    ? course.objectives
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/" className="hover:text-indigo-700">
          Trang chủ
        </Link>
        <span>/</span>
        <Link href="/courses" className="hover:text-indigo-700">
          Khóa học
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-slate-800">{course.title}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Main Content */}
        <div className="space-y-6 lg:col-span-2">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {course.programName && (
                <span className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                  {course.programName}
                </span>
              )}
              <span className="rounded bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                {course.level}
              </span>
              {course.isEnrolled && (
                <span className="rounded bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Bạn đã sở hữu khóa học này
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{course.title}</h1>
          </div>

          {/* Preview Video */}
          {course.previewVideoUrl && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
                Video giới thiệu khóa học (Xem trước miễn phí)
              </div>
              <div className="aspect-video w-full bg-slate-950">
                {course.previewVideoType === "YouTube" && course.previewYouTubeVideoId ? (
                  <iframe
                    src={`https://www.youtube.com/embed/${course.previewYouTubeVideoId}`}
                    title="Video giới thiệu khóa học"
                    className="h-full w-full"
                    allowFullScreen
                  />
                ) : (
                  <video
                    controls
                    preload="metadata"
                    src={course.previewVideoUrl}
                    className="h-full w-full"
                  />
                )}
              </div>
            </div>
          )}

          {course.description && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h2 className="text-lg font-bold text-slate-900">Giới thiệu khóa học</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {course.description}
              </p>
            </section>
          )}

          {objectiveLines.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h2 className="text-lg font-bold text-slate-900">Mục tiêu đạt được</h2>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                {objectiveLines.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-0.5 font-bold text-emerald-600">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Curriculum */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Chương trình học</h2>
            {course.sections.length === 0 ? (
              <p className="text-sm text-slate-500">Nội dung khóa học đang được cập nhật.</p>
            ) : (
              <div className="space-y-4">
                {course.sections.map((section) => (
                  <div
                    key={section.sectionId}
                    className="overflow-hidden rounded-xl border border-slate-200"
                  >
                    <div className="flex items-center justify-between bg-slate-50 px-4 py-3">
                      <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 border border-slate-200">
                        {section.lessons.length} bài
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {section.lessons.map((lesson) => (
                        <li
                          key={lesson.lessonId}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900">{lesson.title}</span>
                              <span className="text-xs text-slate-700">
                                ({formatDuration(lesson.durationSeconds)})
                              </span>
                              {(lesson.questionCount ?? 0) > 0 && (
                                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  {lesson.questionCount} câu hỏi
                                </span>
                              )}
                              {lesson.isPreview && !course.isEnrolled && (
                                <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                  Xem trước
                                </span>
                              )}
                              {course.isEnrolled && lesson.progressStatus && (
                                <span
                                  className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    lesson.progressStatus === "Completed"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : lesson.progressStatus === "InProgress"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {getProgressStatusLabel(lesson.progressStatus)}
                                </span>
                              )}
                            </div>
                            {lesson.objectives && (
                              <p className="line-clamp-2 text-xs text-slate-700">
                                <span className="font-medium text-slate-900">Mục tiêu:</span>{" "}
                                {lesson.objectives.replace(/\r?\n+/g, " · ")}
                              </p>
                            )}
                          </div>
                          <div>
                            {lesson.canAccess ? (
                              <Link
                                href={`/learn/${course.courseId}/${lesson.lessonId}`}
                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                  course.isEnrolled
                                    ? "bg-indigo-700 text-white hover:bg-indigo-800"
                                    : "border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                                }`}
                              >
                                {course.isEnrolled ? "Học ngay" : "Xem trước"}
                              </Link>
                            ) : (
                              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                                Khóa sau đăng ký
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Course Quizzes for Enrolled Students */}
          {course.isEnrolled && courseQuizzes.length > 0 && (
            <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-2xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Bài kiểm tra đánh giá ({courseQuizzes.length})
                </h2>
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                  ✨ Tích hợp giải thích lỗi sai bằng English Lab AI
                </span>
              </div>
              <div className="space-y-3">
                {courseQuizzes.map((quiz) => (
                  <div
                    key={quiz.quizId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{quiz.title}</h3>
                        {quiz.hasPassed && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            ✓ Đã đạt
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">
                        {quiz.questionCount} câu hỏi ·{" "}
                        {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"} ·
                        Điểm đạt ≥ {quiz.passScore}%
                        {quiz.bestScorePercent !== null && (
                          <>
                            {" "}
                            · Điểm cao nhất:{" "}
                            <strong className="text-indigo-700">{quiz.bestScorePercent}%</strong> (
                            {quiz.attemptCount} lượt)
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/learn/${course.courseId}/quiz/${quiz.quizId}`}
                        className="rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
                      >
                        {quiz.attemptCount > 0 ? "Làm lại bài" : "Làm bài kiểm tra"}
                      </Link>
                      {quiz.latestAttemptId && (
                        <Link
                          href={`/learn/${course.courseId}/quiz/${quiz.quizId}?attemptId=${quiz.latestAttemptId}`}
                          className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Xem kết quả gần nhất
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Sticky Purchase / Progress Card */}
        <div>
          <div className="sticky top-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {course.thumbnailUrl ? (
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                className="h-48 w-full object-cover"
              />
            ) : (
              <div className="flex h-48 items-center justify-center bg-gradient-to-br from-indigo-900 to-indigo-600 text-sm font-bold text-white">
                English Lab AI · {course.level}
              </div>
            )}
            <div className="space-y-4 p-5">
              <div className="text-2xl font-bold text-indigo-900">
                {formatCurrencyVnd(course.price)}
              </div>

              {course.isEnrolled ? (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-slate-600">
                      <span>Tiến độ khóa học</span>
                      <span className="font-bold text-emerald-700">
                        {course.courseProgressPercent}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${Math.min(100, course.courseProgressPercent)}%` }}
                      />
                    </div>
                  </div>

                  {course.continueLessonId ? (
                    <Link
                      href={`/learn/${course.courseId}/${course.continueLessonId}`}
                      className="block w-full rounded-xl bg-emerald-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-700"
                    >
                      Vào học ngay
                    </Link>
                  ) : (
                    <Link
                      href={`/learn/${course.courseId}`}
                      className="block w-full rounded-xl bg-emerald-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-700"
                    >
                      Mở phòng học
                    </Link>
                  )}

                  <button
                    type="button"
                    disabled={claimingCert}
                    onClick={() => void handleClaimCertificate()}
                    className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-center text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50"
                  >
                    {claimingCert ? "Đang kiểm tra điều kiện..." : "🎓 Nhận / Xem chứng chỉ khóa học"}
                  </button>

                  {certStatusMsg && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                      {certStatusMsg}
                    </p>
                  )}
                  {actionError && <AlertMessage variant="error" message={actionError} />}
                </div>
              ) : isAuthenticated ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={creatingOrder}
                    onClick={() => void handleBuyOrEnroll()}
                    className="w-full rounded-xl bg-indigo-700 px-4 py-3 text-center text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-800 disabled:opacity-50"
                  >
                    {creatingOrder
                      ? "Đang khởi tạo đơn hàng..."
                      : course.price <= 0
                        ? "Đăng ký học miễn phí ngay"
                        : "Mua khóa học ngay"}
                  </button>
                  <p className="text-center text-[11px] text-slate-500">
                    Hỗ trợ thanh toán QR trực tuyến (Sandbox) kích hoạt khóa học tức thì.
                  </p>
                  {actionError && <AlertMessage variant="error" message={actionError} />}
                </div>
              ) : (
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/courses/${course.slug}`)}`}
                  className="block w-full rounded-xl bg-indigo-700 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-indigo-800"
                >
                  Đăng nhập để đăng ký / mua khóa học
                </Link>
              )}

              <ul className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <li>✓ Học trực tuyến mọi lúc với video chất lượng cao</li>
                <li>✓ Tự động lưu vị trí xem và tiến độ hoàn thành</li>
                <li>✓ Tải xuống tài liệu đính kèm từng bài học</li>
                <li>✓ Kiểm tra trắc nghiệm &amp; giải thích lỗi sai bằng AI</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
