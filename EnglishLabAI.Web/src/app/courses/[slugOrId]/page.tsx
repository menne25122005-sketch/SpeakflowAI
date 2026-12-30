"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseCertificateStatusBox } from "@/components/CourseCertificateStatusBox";
import { CourseReviewsSection } from "@/components/CourseReviewsSection";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import { USER_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import {
  formatAttemptsSummary,
  getAssessmentTypeMeta,
  getSessionStateMeta,
} from "@/lib/examSession";
import {
  formatCurrencyVnd,
  formatDateTime,
  formatDuration,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { courseService, orderService, quizService, voucherService } from "@/services";
import type {
  OrderListItemResponse,
  PublicCourseDetailResponse,
  PublicCourseVoucherItem,
  RealtimeNotificationPayload,
  StudentCourseQuizItemResponse,
  ValidateVoucherResponse,
} from "@/types";

export default function CourseDetailPage() {
  const params = useParams<{ slugOrId: string }>();
  const router = useRouter();
  const slugOrId = params?.slugOrId;
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const [course, setCourse] = useState<PublicCourseDetailResponse | null>(null);
  const [courseQuizzes, setCourseQuizzes] = useState<StudentCourseQuizItemResponse[]>([]);
  const [pendingOrder, setPendingOrder] = useState<OrderListItemResponse | null>(null);
  const [publicVouchers, setPublicVouchers] = useState<PublicCourseVoucherItem[]>([]);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState<ValidateVoucherResponse | null>(null);
  const [voucherMessage, setVoucherMessage] = useState<string | null>(null);
  const [validatingVoucher, setValidatingVoucher] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const reloadDetail = useCallback(async () => {
    if (!slugOrId) return;
    try {
      const data = await courseService.getPublicCourseDetail(slugOrId);
      setCourse(data);
      setError(null);
      if (data.isEnrolled) {
        setPendingOrder(null);
        quizService
          .getCourseQuizzes(data.courseId)
          .then((qList) => setCourseQuizzes(qList))
          .catch(() => setCourseQuizzes([]));
      } else {
        setCourseQuizzes([]);
        if (isAuthenticated) {
          orderService
            .getMyOrders({ status: "Pending" })
            .then((res) => {
              const found = res.orders.find(
                (o) => o.courseId === data.courseId && o.status === "Pending",
              );
              setPendingOrder(found ?? null);
            })
            .catch(() => setPendingOrder(null));
        } else {
          setPendingOrder(null);
        }
      }
    } catch (err) {
      setError(parseApiError(err, "Không tìm thấy khóa học hoặc khóa học không khả dụng.").message);
    } finally {
      setLoading(false);
    }
  }, [slugOrId, isAuthenticated]);

  useEffect(() => {
    if (!slugOrId) return;
    let cancelled = false;
    void courseService
      .getPublicCourseDetail(slugOrId)
      .then((data) => {
        if (cancelled) return;
        setCourse(data);
        setError(null);
        if (data.isEnrolled) {
          setPendingOrder(null);
          setPublicVouchers([]);
          void quizService
            .getCourseQuizzes(data.courseId)
            .then((qList) => {
              if (!cancelled) setCourseQuizzes(qList);
            })
            .catch(() => {
              if (!cancelled) setCourseQuizzes([]);
            });
        } else {
          setCourseQuizzes([]);
          if (data.price > 0) {
            void voucherService
              .getPublicCourseVouchers(data.courseId)
              .then((vList) => {
                if (!cancelled) setPublicVouchers(vList);
              })
              .catch(() => {
                if (!cancelled) setPublicVouchers([]);
              });
          } else {
            setPublicVouchers([]);
          }
          if (isAuthenticated) {
            void orderService
              .getMyOrders({ status: "Pending" })
              .then((res) => {
                if (cancelled) return;
                const found = res.orders.find(
                  (o) => o.courseId === data.courseId && o.status === "Pending",
                );
                setPendingOrder(found ?? null);
              })
              .catch(() => {
                if (!cancelled) setPendingOrder(null);
              });
          } else {
            setPendingOrder(null);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            parseApiError(err, "Không tìm thấy khóa học hoặc khóa học không khả dụng.").message,
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slugOrId, isAuthenticated]);

  // Đồng bộ trạng thái ngay lập tức nếu khóa học vừa được mở khóa real-time qua SignalR
  useEffect(() => {
    if (!course) return;
    const handleRealtime = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (
        detail &&
        detail.courseId === course.courseId &&
        (detail.type === "ENROLLMENT_ACTIVATED" || detail.type === "ORDER_PAID")
      ) {
        void reloadDetail();
      }
    };
    window.addEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => window.removeEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
  }, [course, reloadDetail]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-64 animate-pulse rounded-md bg-slate-200/70" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="liquid-glass h-96 animate-pulse rounded-lg lg:col-span-2" />
          <div className="liquid-glass h-80 animate-pulse rounded-lg" />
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
          className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          ← Quay lại danh mục khóa học
        </Link>
      </div>
    );
  }

  async function handleValidateVoucher(codeOverride?: string) {
    if (!course || validatingVoucher) return;
    const rawCode = (codeOverride ?? voucherInput).trim().toUpperCase();
    if (!rawCode) {
      setVoucherMessage("Vui lòng nhập mã giảm giá.");
      return;
    }

    if (!isAuthenticated) {
      const publicMatch = publicVouchers.find((v) => v.code.toUpperCase() === rawCode);
      if (publicMatch) {
        setVoucherInput(publicMatch.code);
        setAppliedVoucher({
          isValid: true,
          message: `Dự kiến giảm ${formatCurrencyVnd(publicMatch.estimatedDiscountAmount)} khi đăng nhập thanh toán.`,
          voucherId: publicMatch.voucherId,
          code: publicMatch.code,
          name: publicMatch.name,
          discountType: publicMatch.discountType,
          discountValue: publicMatch.discountValue,
          maxDiscountAmount: publicMatch.maxDiscountAmount,
          originalAmount: course.price,
          discountAmount: publicMatch.estimatedDiscountAmount,
          finalAmount: publicMatch.estimatedFinalAmount,
        });
        setVoucherMessage(null);
        return;
      }
      router.push(`/login?redirect=${encodeURIComponent(`/courses/${course.slug}`)}`);
      return;
    }

    setValidatingVoucher(true);
    setVoucherMessage(null);
    try {
      const res = await voucherService.validateVoucher({
        courseId: course.courseId,
        code: rawCode,
      });
      if (res.isValid) {
        setVoucherInput(res.code);
        setAppliedVoucher(res);
        setVoucherMessage(null);
        toast.success(res.message);
      } else {
        setAppliedVoucher(null);
        setVoucherMessage(res.message);
      }
    } catch (err) {
      setAppliedVoucher(null);
      setVoucherMessage(parseApiError(err, "Không thể kiểm tra mã voucher.").message);
    } finally {
      setValidatingVoucher(false);
    }
  }

  function handleClearVoucher() {
    setAppliedVoucher(null);
    setVoucherInput("");
    setVoucherMessage(null);
  }

  async function handleBuyOrEnroll() {
    if (!course || creatingOrder) return;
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
        voucherCode: appliedVoucher?.isValid ? appliedVoucher.code : null,
      });

      if (order.status === "Paid" && order.isEnrolled) {
        toast.success("Khóa học đã được mở khóa thành công!");
        router.push(`/learn/${course.courseId}`);
      } else {
        router.push(`/orders/${order.orderId}`);
      }
    } catch (err) {
      setActionError(parseApiError(err, "Không thể tạo đơn đăng ký khóa học.").message);
    } finally {
      setCreatingOrder(false);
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
      <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <Link href="/" className="transition-colors hover:text-blue-700">
          Trang chủ
        </Link>
        <span className="text-slate-400">/</span>
        <Link href="/courses" className="transition-colors hover:text-blue-700">
          Khóa học
        </Link>
        <span className="text-slate-400">/</span>
        <span className="truncate font-medium text-slate-900">{course.title}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Main Content */}
        <div className="space-y-6 lg:col-span-2">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {course.programName && (
                <span className="rounded border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
                  {course.programName}
                </span>
              )}
              <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                {course.level}
              </span>
              {course.isEnrolled && (
                <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Bạn đã sở hữu khóa học này
                </span>
              )}
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {course.title}
            </h1>
          </div>

          {/* Preview Video */}
          {course.previewVideoUrl && (
            <div className="liquid-glass overflow-hidden rounded-lg">
              <div className="border-b border-slate-200/75 bg-white/50 px-4 py-2.5 text-xs font-semibold text-slate-700">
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

          {(course.description || objectiveLines.length > 0) && (
            <section className="liquid-glass divide-y divide-slate-200/75 overflow-hidden rounded-lg">
              {course.description && (
                <div className="p-5 sm:p-6">
                  <h2 className="font-heading text-lg font-semibold text-slate-900">
                    Giới thiệu khóa học
                  </h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                    {course.description}
                  </p>
                </div>
              )}

              {objectiveLines.length > 0 && (
                <div className="p-5 sm:p-6">
                  <h2 className="font-heading text-lg font-semibold text-slate-900">
                    Mục tiêu đạt được
                  </h2>
                  <ul className="mt-3 space-y-2 text-sm text-slate-700">
                    {objectiveLines.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="mt-0.5 font-bold text-emerald-500">✓</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Curriculum */}
          <section className="liquid-glass overflow-hidden rounded-lg">
            <div className="border-b border-slate-200/75 px-5 py-4 sm:px-6">
              <h2 className="font-heading text-lg font-semibold text-slate-900">Chương trình học</h2>
            </div>
            {course.sections.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-600 sm:px-6">
                Nội dung khóa học đang được cập nhật.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/75">
                {course.sections.map((section) => (
                  <div key={section.sectionId}>
                    <div className="flex items-center justify-between gap-2 bg-slate-50/75 px-5 py-3 sm:px-6">
                      <h3 className="font-heading text-sm font-semibold text-slate-900">
                        {section.title}
                      </h3>
                      <span className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                        {section.lessons.length} bài
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-200/60">
                      {section.lessons.map((lesson) => (
                        <li
                          key={lesson.lessonId}
                          className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm sm:px-6"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900">{lesson.title}</span>
                              <span className="text-xs text-slate-600 tabular-nums">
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
                              <p className="line-clamp-2 text-xs text-slate-600">
                                <span className="font-medium text-slate-900">Mục tiêu:</span>{" "}
                                {lesson.objectives.replace(/\r?\n+/g, " · ")}
                              </p>
                            )}
                          </div>
                          <div>
                            {lesson.canAccess ? (
                              <Link
                                href={`/learn/${course.courseId}/${lesson.lessonId}`}
                                className={`inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                  course.isEnrolled
                                    ? "bg-blue-700 text-white hover:bg-blue-800"
                                    : "border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                                }`}
                              >
                                {course.isEnrolled ? "Học ngay" : "Xem trước"}
                              </Link>
                            ) : (
                              <span className="inline-flex h-8 items-center rounded-md bg-slate-100 px-2.5 text-xs font-medium text-slate-500">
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
            <section className="liquid-glass overflow-hidden rounded-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-5 py-4 sm:px-6">
                <h2 className="font-heading text-lg font-semibold text-slate-900">
                  Bài kiểm tra đánh giá ({courseQuizzes.length})
                </h2>
                <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                  Tích hợp AI giải thích lỗi sai
                </span>
              </div>
              <div className="divide-y divide-slate-200/75">
                {courseQuizzes.map((quiz) => {
                  const typeMeta = getAssessmentTypeMeta(quiz.assessmentType);
                  const stateMeta = getSessionStateMeta(quiz.sessionState);
                  const isLocked = quiz.canStart === false;
                  return (
                    <div
                      key={quiz.quizId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${typeMeta.studentClassName}`}
                          >
                            {typeMeta.label}
                          </span>
                          {quiz.sessionState && quiz.sessionState !== "Open" && (
                            <span
                              className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${stateMeta.studentClassName}`}
                            >
                              {stateMeta.label}
                            </span>
                          )}
                          <h3 className="text-sm font-semibold text-slate-900">{quiz.title}</h3>
                          {quiz.hasPassed && (
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Đã đạt
                            </span>
                          )}
                          {quiz.isRequiredForCertificate && !quiz.hasPassed && (
                            <span className="rounded border border-amber-200 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Bắt buộc xét chứng chỉ
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {quiz.questionCount} câu ·{" "}
                          {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"} ·
                          Đạt ≥ {quiz.passScore}% ·{" "}
                          {formatAttemptsSummary(quiz.attemptsUsed ?? quiz.attemptCount, quiz.maxAttempts ?? 0)}
                          {quiz.bestScorePercent !== null && (
                            <>
                              {" · "}Cao nhất:{" "}
                              <strong className="text-blue-700">{quiz.bestScorePercent}%</strong>
                            </>
                          )}
                        </p>
                        {(quiz.openAt || quiz.closeAt) && (
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Lịch thi: {quiz.openAt ? formatDateTime(quiz.openAt) : "Mở ngay"} →{" "}
                            {quiz.closeAt ? formatDateTime(quiz.closeAt) : "Không giới hạn"}
                          </p>
                        )}
                        {isLocked && quiz.blockReason && (
                          <p className="text-xs font-medium text-amber-800">{quiz.blockReason}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {quiz.latestAttemptId && (
                          <Link
                            href={`/learn/${course.courseId}/quiz/${quiz.quizId}?attemptId=${quiz.latestAttemptId}`}
                            className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            Xem kết quả gần nhất
                          </Link>
                        )}
                        <Link
                          href={`/learn/${course.courseId}/quiz/${quiz.quizId}`}
                          className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                            isLocked
                              ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                              : "bg-blue-700 text-white hover:bg-blue-800"
                          }`}
                        >
                          {isLocked
                            ? "Xem chi tiết đợt thi"
                            : quiz.attemptCount > 0
                              ? "Làm lại bài"
                              : "Làm bài kiểm tra"}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Đánh giá công khai từ học viên của khóa học */}
          <CourseReviewsSection
            courseId={course.courseId}
            courseSlug={course.slug}
            courseTitle={course.title}
            isEnrolled={course.isEnrolled}
            isAuthenticated={isAuthenticated}
          />
        </div>

        {/* Right Purchase / Progress Panel */}
        <div>
          <div className="liquid-glass overflow-hidden rounded-lg lg:sticky lg:top-4">
            {course.thumbnailUrl ? (
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                className="h-48 w-full object-cover"
              />
            ) : (
              <div className="flex h-44 items-center justify-center border-b border-slate-200/75 bg-blue-50/90 px-4 text-center">
                <div>
                  <p className="font-heading text-base font-bold text-blue-700">English Lab AI</p>
                  <p className="mt-1 text-xs font-semibold tracking-[0.06em] text-slate-700 uppercase">
                    Trình độ {course.level}
                  </p>
                </div>
              </div>
            )}
            <div className="space-y-4 p-5">
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">Học phí trọn khóa</span>
                  <div className="text-right tabular-nums">
                    {appliedVoucher?.isValid && appliedVoucher.discountAmount > 0 ? (
                      <div className="space-y-0.5">
                        <span className="block text-xs text-slate-500 line-through">
                          {formatCurrencyVnd(appliedVoucher.originalAmount)}
                        </span>
                        <span className="font-heading text-2xl font-bold text-blue-700">
                          {formatCurrencyVnd(appliedVoucher.finalAmount)}
                        </span>
                      </div>
                    ) : (
                      <span className="font-heading text-2xl font-bold text-slate-900">
                        {formatCurrencyVnd(course.price)}
                      </span>
                    )}
                  </div>
                </div>
                {appliedVoucher?.isValid && appliedVoucher.discountAmount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-700">
                      Mã {appliedVoucher.code} (−{formatCurrencyVnd(appliedVoucher.discountAmount)})
                    </span>
                    <button
                      type="button"
                      onClick={handleClearVoucher}
                      className="font-semibold text-slate-600 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      Gỡ mã
                    </button>
                  </div>
                )}
              </div>

              {/* Voucher Selector & Input (chỉ hiện khi chưa mua, chưa có đơn pending và khóa trả phí) */}
              {!course.isEnrolled && !pendingOrder && course.price > 0 && (
                <div className="space-y-2.5 border-t border-slate-200/75 pt-3.5">
                  {publicVouchers.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-amber-800">
                        Ưu đãi khả dụng cho khóa học
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {publicVouchers.slice(0, 3).map((v) => {
                          const isSelected = appliedVoucher?.code === v.code;
                          return (
                            <button
                              key={v.voucherId}
                              type="button"
                              disabled={validatingVoucher}
                              onClick={() => void handleValidateVoucher(v.code)}
                              title={v.description ?? v.name}
                              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 ${
                                isSelected
                                  ? "border-amber-700 bg-amber-100 font-semibold text-amber-900"
                                  : "border-amber-200 bg-amber-50/85 font-medium text-amber-900 hover:bg-amber-100/90"
                              }`}
                            >
                              <span className="font-mono font-bold">{v.code}</span>
                              <span className="text-[11px] text-amber-800 tabular-nums">
                                (−{formatCurrencyVnd(v.estimatedDiscountAmount)})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isAuthenticated && (
                    <div className="space-y-1.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={voucherInput}
                          onChange={(e) =>
                            setVoucherInput(e.target.value.toUpperCase().replace(/\s+/g, ""))
                          }
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleValidateVoucher();
                            }
                          }}
                          placeholder="Nhập mã voucher..."
                          aria-label="Nhập mã giảm giá"
                          className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white/95 px-3 font-mono text-xs font-semibold text-slate-900 uppercase placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                        <button
                          type="button"
                          disabled={validatingVoucher || !voucherInput.trim()}
                          onClick={() => void handleValidateVoucher()}
                          className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-blue-700 bg-white px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          {validatingVoucher ? "Đang kiểm tra..." : "Áp dụng"}
                        </button>
                      </div>
                      {voucherMessage && (
                        <p className="text-xs font-medium text-red-600">{voucherMessage}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {course.isEnrolled ? (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs font-medium text-slate-600">
                      <span>Tiến độ khóa học</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {course.courseProgressPercent}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${Math.min(100, course.courseProgressPercent)}%` }}
                      />
                    </div>
                  </div>

                  <Link
                    href={
                      course.continueLessonId
                        ? `/learn/${course.courseId}/${course.continueLessonId}`
                        : `/learn/${course.courseId}`
                    }
                    className="flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                  >
                    Vào học ngay
                  </Link>

                  <CourseCertificateStatusBox
                    courseId={course.courseId}
                    refreshKey={course.courseProgressPercent}
                    variant="sidebar"
                  />
                  {actionError && <AlertMessage variant="error" message={actionError} />}
                </div>
              ) : isAuthenticated ? (
                pendingOrder ? (
                  <div className="space-y-3">
                    <div className="rounded-md border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900">
                      Bạn đang có đơn hàng chờ thanh toán{" "}
                      <strong className="font-mono font-semibold">{pendingOrder.orderCode}</strong>{" "}
                      cho khóa học này.
                    </div>
                    <Link
                      href={`/orders/${pendingOrder.orderId}`}
                      className="flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                    >
                      Tiếp tục thanh toán đơn hàng
                    </Link>
                    <Link
                      href="/my-orders"
                      className="flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-white/85 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      Xem đơn hàng của tôi
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={creatingOrder}
                      onClick={() => void handleBuyOrEnroll()}
                      className="flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {creatingOrder
                        ? "Đang khởi tạo đơn hàng..."
                        : course.price <= 0
                          ? "Đăng ký học miễn phí ngay"
                          : "Mua khóa học ngay"}
                    </button>
                    <p className="text-center text-xs text-slate-600">
                      {course.price <= 0
                        ? "Kích hoạt ngay vào tài khoản, không cần thanh toán."
                        : "Hỗ trợ chuyển khoản QR 24/7 (Sandbox) kích hoạt khóa học tức thì."}
                    </p>
                    {actionError && <AlertMessage variant="error" message={actionError} />}
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  <Link
                    href={`/login?redirect=${encodeURIComponent(`/courses/${course.slug}`)}`}
                    className="flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                  >
                    {course.price <= 0
                      ? "Đăng nhập để đăng ký miễn phí"
                      : "Đăng nhập để mua khóa học"}
                  </Link>
                  <p className="text-center text-xs text-slate-600">
                    Mở khóa học ngay sau khi xác nhận thanh toán.
                  </p>
                </div>
              )}

              <ul className="space-y-2 border-t border-slate-200/75 pt-4 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">✓</span>
                  <span>Học trực tuyến mọi lúc với video bài giảng chất lượng cao</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">✓</span>
                  <span>Tự động lưu vị trí xem và tiến độ hoàn thành từng bài</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">✓</span>
                  <span>Tải xuống tài liệu đính kèm và làm bài kiểm tra trắc nghiệm AI</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-bold text-emerald-500">✓</span>
                  <span>Cấp chứng chỉ hoàn thành English Lab AI có mã QR xác thực</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
