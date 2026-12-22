"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { parseApiError } from "@/lib/format";
import { certificateService } from "@/services";
import type { StudentCourseCertificateEligibilityResponse } from "@/types";

interface CourseCertificateStatusBoxProps {
  courseId: number;
  /** Tăng giá trị này để tự tải lại trạng thái điều kiện (vd: sau khi hoàn thành bài học) */
  refreshKey?: number | string;
  /** Kiểu hiển thị gọn cho cột bên phải trang Chi tiết khóa học hoặc dạng banner cho Phòng học */
  variant?: "sidebar" | "classroom";
  /** Callback khi vừa cấp chứng chỉ mới thành công */
  onCertificateIssued?: (certificateCode: string) => void;
}

function CheckSmallIcon() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M5.5 7.5L10 12l4.5-4.5" />
    </svg>
  );
}

export function CourseCertificateStatusBox({
  courseId,
  refreshKey = 0,
  variant = "sidebar",
  onCertificateIssued,
}: CourseCertificateStatusBoxProps) {
  const [eligibility, setEligibility] = useState<StudentCourseCertificateEligibilityResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    void certificateService
      .getMyCourseEligibility(courseId)
      .then((data) => {
        if (!cancelled) {
          setEligibility(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEligibility(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [courseId, refreshKey]);

  async function handleClaim() {
    if (claiming) return;
    setClaiming(true);
    setFeedback(null);
    try {
      const res = await certificateService.claimCertificate(courseId);
      if (res.issued && res.certificate) {
        const code = res.certificate.certificateCode;
        setEligibility((prev) =>
          prev
            ? {
                ...prev,
                existingCertificateCode: code,
                existingCertificateStatus: res.certificate?.status ?? "Valid",
              }
            : prev,
        );
        setFeedback({
          type: "success",
          text: res.message || "Chúc mừng! Chứng chỉ hoàn thành khóa học của bạn đã được cấp.",
        });
        onCertificateIssued?.(code);
      } else {
        setFeedback({
          type: "error",
          text: res.message || "Bạn chưa đủ điều kiện cấp chứng chỉ.",
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: parseApiError(err, "Không thể yêu cầu cấp chứng chỉ lúc này.").message,
      });
    } finally {
      setClaiming(false);
    }
  }

  if (loading) {
    return (
      <div className="h-10 w-full animate-pulse rounded-md bg-slate-200/70" aria-hidden="true" />
    );
  }

  if (!eligibility || !eligibility.isCertificateEnabled) {
    return null;
  }

  const hasValidCert =
    Boolean(eligibility.existingCertificateCode) &&
    eligibility.existingCertificateStatus === "Valid";
  const hasRevokedCert =
    Boolean(eligibility.existingCertificateCode) &&
    eligibility.existingCertificateStatus === "Revoked";

  const isClassroom = variant === "classroom";

  // 1. Đã có chứng chỉ hợp lệ
  if (hasValidCert && eligibility.existingCertificateCode) {
    if (isClassroom) {
      return (
        <section className="liquid-glass rounded-lg border-l-4 border-l-emerald-500 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="font-heading text-sm font-bold text-slate-900">
                Bạn đã đạt chứng chỉ hoàn thành khóa học English Lab AI
              </p>
              <p className="text-xs text-slate-600">
                Mã xác thực:{" "}
                <strong className="font-mono font-semibold text-blue-700">
                  {eligibility.existingCertificateCode}
                </strong>
              </p>
            </div>
            <Link
              href={`/certificates/${encodeURIComponent(eligibility.existingCertificateCode)}`}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Xem &amp; Tải chứng chỉ PDF
            </Link>
          </div>
        </section>
      );
    }

    return (
      <div className="space-y-2 border-t border-slate-200/75 pt-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            <CheckSmallIcon />
            <span>Đã đạt chứng chỉ</span>
          </span>
          <span className="font-mono font-semibold text-slate-700">
            {eligibility.existingCertificateCode}
          </span>
        </div>
        <Link
          href={`/certificates/${encodeURIComponent(eligibility.existingCertificateCode)}`}
          className="flex h-10 w-full items-center justify-center rounded-md border border-emerald-600/40 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          Xem &amp; Tải chứng chỉ PDF
        </Link>
      </div>
    );
  }

  // 2. Chứng chỉ đã bị thu hồi
  if (hasRevokedCert && eligibility.existingCertificateCode) {
    return (
      <div
        className={
          isClassroom
            ? "liquid-glass rounded-lg border-l-4 border-l-red-600 p-4"
            : "border-t border-slate-200/75 pt-3"
        }
      >
        <p className="text-xs font-medium text-red-700">
          Chứng chỉ ({eligibility.existingCertificateCode}) của khóa học này đã bị thu hồi hiệu lực.
        </p>
        <Link
          href={`/certificates/${encodeURIComponent(eligibility.existingCertificateCode)}`}
          className="mt-1.5 inline-flex text-xs font-semibold text-blue-700 hover:underline"
        >
          Xem chi tiết trạng thái chứng chỉ
        </Link>
      </div>
    );
  }

  // 3. Đã đủ điều kiện nhận chứng chỉ
  if (eligibility.isEligible) {
    if (isClassroom) {
      return (
        <section className="liquid-glass rounded-lg border-l-4 border-l-blue-700 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <span className="inline-flex rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-emerald-800">
                ĐÃ ĐỦ ĐIỀU KIỆN
              </span>
              <p className="font-heading text-sm font-bold text-slate-900">
                Bạn đã hoàn thành đầy đủ bài học và bài kiểm tra của khóa học này
              </p>
              <p className="text-xs text-slate-600">
                Nhấn nút bên cạnh để hệ thống cấp mã chứng chỉ English Lab AI ngay lập tức.
              </p>
            </div>
            <button
              type="button"
              disabled={claiming}
              onClick={() => void handleClaim()}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              {claiming ? "Đang cấp chứng chỉ..." : "Yêu cầu cấp chứng chỉ ngay"}
            </button>
          </div>
          {feedback && (
            <p
              className={`mt-2 text-xs font-medium ${
                feedback.type === "success" ? "text-emerald-700" : "text-red-600"
              }`}
            >
              {feedback.text}
            </p>
          )}
        </section>
      );
    }

    return (
      <div className="space-y-2 border-t border-slate-200/75 pt-3">
        <p className="text-xs font-semibold text-emerald-700">
          Bạn đã đủ điều kiện nhận chứng chỉ hoàn thành!
        </p>
        <button
          type="button"
          disabled={claiming}
          onClick={() => void handleClaim()}
          className="flex h-10 w-full items-center justify-center rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
        >
          {claiming ? "Đang cấp chứng chỉ..." : "Yêu cầu cấp chứng chỉ ngay"}
        </button>
        {feedback && (
          <p
            className={`text-xs font-medium ${
              feedback.type === "success" ? "text-emerald-700" : "text-red-600"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  // 4. Chưa đủ điều kiện -> Checklist gọn có thể mở/thu và dẫn thẳng tới bài học/quiz còn thiếu
  const checklistBody = (
    <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 text-xs">
      {/* Mục 1: Tiến độ bài học */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <span
            className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
              eligibility.isLessonsCompleted
                ? "bg-emerald-500 text-white"
                : "border border-slate-300 bg-white text-slate-400"
            }`}
            aria-hidden="true"
          >
            {eligibility.isLessonsCompleted && <CheckSmallIcon />}
          </span>
          <div>
            <p className="font-medium text-slate-900">
              Hoàn thành bài học ({eligibility.completedLessons}/{eligibility.totalLessons} bài ·{" "}
              <span className="tabular-nums">{eligibility.lessonProgressPercent}%</span>
              {eligibility.minCompletionPercent < 100
                ? ` / yêu cầu ${eligibility.minCompletionPercent}%`
                : ""}
              )
            </p>
          </div>
        </div>

        {!eligibility.isLessonsCompleted && eligibility.continueLessonId && (
          <Link
            href={`/learn/${eligibility.courseId}/${eligibility.continueLessonId}`}
            className="shrink-0 font-semibold text-blue-700 hover:underline"
          >
            Học tiếp
          </Link>
        )}
      </div>

      {/* Mục 2: Các bài kiểm tra bắt buộc */}
      {eligibility.requiredQuizzes.length > 0 && (
        <div className="space-y-2">
          {eligibility.requiredQuizzes.map((quiz) => (
            <div key={quiz.quizId} className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <span
                  className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                    quiz.isPassed
                      ? "bg-emerald-500 text-white"
                      : "border border-slate-300 bg-white text-slate-400"
                  }`}
                  aria-hidden="true"
                >
                  {quiz.isPassed && <CheckSmallIcon />}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{quiz.quizTitle}</p>
                  <p className="text-[11px] text-slate-600">
                    Mốc đạt: {quiz.passScore}%
                    {quiz.bestScorePercent !== null
                      ? ` · Cao nhất: ${quiz.bestScorePercent}%`
                      : " · Chưa làm"}
                  </p>
                </div>
              </div>

              {!quiz.isPassed && (
                <Link
                  href={`/learn/${eligibility.courseId}/quiz/${quiz.quizId}`}
                  className="shrink-0 font-semibold text-blue-700 hover:underline"
                >
                  Làm bài
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (isClassroom) {
    return (
      <section className="liquid-glass rounded-lg px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="font-heading text-xs font-semibold text-slate-900">
              Điều kiện nhận chứng chỉ khóa học
            </p>
            <p className="text-xs text-slate-600">
              Bài học: <strong className="tabular-nums text-slate-900">{eligibility.completedLessons}/{eligibility.totalLessons}</strong>
              {eligibility.totalRequiredQuizzes > 0 && (
                <>
                  {" · "}Bài kiểm tra đạt:{" "}
                  <strong className="tabular-nums text-slate-900">
                    {eligibility.passedQuizzes}/{eligibility.totalRequiredQuizzes}
                  </strong>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            aria-expanded={checklistOpen}
            onClick={() => setChecklistOpen((v) => !v)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <span>{checklistOpen ? "Ẩn chi tiết điều kiện" : "Xem điều kiện còn thiếu"}</span>
            <ChevronIcon open={checklistOpen} />
          </button>
        </div>

        {checklistOpen && checklistBody}
      </section>
    );
  }

  return (
    <div className="border-t border-slate-200/75 pt-3">
      <button
        type="button"
        aria-expanded={checklistOpen}
        onClick={() => setChecklistOpen((v) => !v)}
        className="flex h-10 w-full items-center justify-between rounded-md border border-slate-200 bg-white/85 px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
      >
        <span>Điều kiện nhận chứng chỉ ({eligibility.lessonProgressPercent}%)</span>
        <ChevronIcon open={checklistOpen} />
      </button>

      {checklistOpen && checklistBody}
    </div>
  );
}
