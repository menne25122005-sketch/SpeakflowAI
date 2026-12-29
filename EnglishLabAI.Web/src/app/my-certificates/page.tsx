"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useToast } from "@/contexts/ToastContext";
import { formatDateTime, getCertificateVerifyUrl, parseApiError } from "@/lib/format";
import { certificateService } from "@/services";
import type { MyCertificatesDashboardResponse } from "@/types";

function CopyIcon() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="7" y="7" width="9" height="9" rx="1.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M13 7V5.5A1.5 1.5 0 0011.5 4h-6A1.5 1.5 0 004 5.5v6A1.5 1.5 0 005.5 13H7" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 11.5l3-3m-5 4.5l-1 1a2.83 2.83 0 004 4l1.5-1.5a2.83 2.83 0 000-4m3-5l1-1a2.83 2.83 0 10-4-4L9.5 4a2.83 2.83 0 000 4" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function MyCertificatesContent() {
  const router = useRouter();
  const toast = useToast();
  const [dashboard, setDashboard] = useState<MyCertificatesDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimingCourseId, setClaimingCourseId] = useState<number | null>(null);

  const showToast = useCallback(
    (message: string, variant: "success" | "error" = "success", certificateCode?: string) => {
      if (variant === "error") {
        toast.error(message);
        return;
      }
      toast.success(message, {
        duration: certificateCode ? 6000 : 4000,
        actionLabel: certificateCode ? "Mở xem & in PDF" : undefined,
        onAction: certificateCode
          ? () => router.push(`/certificates/${encodeURIComponent(certificateCode)}`)
          : undefined,
      });
    },
    [router, toast],
  );

  const reloadDashboard = useCallback(async () => {
    try {
      const data = await certificateService.getMyCertificates();
      setDashboard(data);
      setError(null);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void certificateService
      .getMyCertificates()
      .then((data) => {
        if (!cancelled) {
          setDashboard(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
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
  }, []);

  async function handleCopy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã sao chép ${label}.`, "success");
    } catch {
      showToast("Trình duyệt không cho phép sao chép tự động.", "error");
    }
  }

  async function handleClaim(courseId: number) {
    if (claimingCourseId !== null) return;
    setClaimingCourseId(courseId);
    setError(null);
    try {
      const res = await certificateService.claimCertificate(courseId);
      if (res.issued && res.certificate) {
        showToast(
          res.message || "Chúc mừng! Chứng chỉ English Lab AI của bạn đã được cấp.",
          "success",
          res.certificate.certificateCode,
        );
        await reloadDashboard();
      } else {
        showToast(res.message || "Khóa học chưa đủ điều kiện cấp chứng chỉ.", "error");
      }
    } catch (err) {
      showToast(parseApiError(err, "Không thể yêu cầu cấp chứng chỉ.").message, "error");
    } finally {
      setClaimingCourseId(null);
    }
  }

  const certificates = dashboard?.certificates ?? [];
  const enrolledProgress = dashboard?.enrolledProgress ?? [];
  const validCount = dashboard?.validCertificateCount ?? 0;
  const eligibleCount = dashboard?.eligibleCourseCount ?? 0;
  const inProgressCount = dashboard?.inProgressCourseCount ?? 0;
  const isCompletelyEmpty = !loading && certificates.length === 0 && enrolledProgress.length === 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-bold text-slate-900 sm:text-[28px]">
            Chứng chỉ của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Quản lý, xác thực QR công khai và in PDF A4 các chứng chỉ hoàn thành khóa học từ English Lab AI.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Link
            href="/my-courses"
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/80 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Khóa học của tôi
          </Link>
          <Link
            href="/courses"
            className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            Khám phá khóa học
          </Link>
        </div>
      </div>

      {/* Summary Metric Strip (Flat 1-panel, 0 nested cards) */}
      <section className="liquid-glass grid grid-cols-1 divide-y divide-slate-200/80 overflow-hidden rounded-lg sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Chứng chỉ hợp lệ</p>
          <p className="mt-1 font-heading text-[26px] font-bold text-emerald-600 tabular-nums">
            {loading ? "—" : validCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Đủ điều kiện chờ nhận bằng</p>
          <p className="mt-1 font-heading text-[26px] font-bold text-blue-700 tabular-nums">
            {loading ? "—" : eligibleCount}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs font-medium text-slate-600">Khóa đang theo học</p>
          <p className="mt-1 font-heading text-[26px] font-bold text-slate-900 tabular-nums">
            {loading ? "—" : inProgressCount}
          </p>
        </div>
      </section>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="liquid-glass h-52 animate-pulse rounded-lg" />
            ))}
          </div>
          <div className="liquid-glass h-40 animate-pulse rounded-lg" />
        </div>
      ) : isCompletelyEmpty ? (
        <section className="liquid-glass rounded-lg px-6 py-12 text-center">
          <h2 className="font-heading text-lg font-semibold text-slate-900">
            Bạn chưa có chứng chỉ hoặc khóa học nào đang theo học
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Đăng ký khóa học tiếng Anh trên English Lab AI, hoàn thành bài giảng và bài kiểm tra để nhận chứng chỉ có mã QR xác thực.
          </p>
          <div className="mt-5">
            <Link
              href="/courses"
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Khám phá danh mục khóa học
            </Link>
          </div>
        </section>
      ) : (
        <>
          {/* KHU VỰC 1: CHỨNG CHỈ ĐÃ NHẬN */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Chứng chỉ đã nhận ({certificates.length})
              </h2>
            </div>

            {certificates.length === 0 ? (
              <div className="liquid-glass rounded-lg px-6 py-10 text-center">
                <p className="font-heading text-base font-semibold text-slate-900">
                  Bạn chưa nhận chứng chỉ nào
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Hoàn thành đủ bài học và vượt qua bài kiểm tra bắt buộc ở danh sách bên dưới để yêu cầu cấp chứng chỉ ngay.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {certificates.map((cert) => {
                  const isValid = cert.status === "Valid";
                  const verifyLink = getCertificateVerifyUrl(cert.certificateCode);

                  return (
                    <article
                      key={cert.certificateId}
                      className="liquid-glass flex flex-col justify-between rounded-lg p-5"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                                isValid
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isValid ? "bg-emerald-500" : "bg-red-600"
                                }`}
                              />
                              {isValid ? "Hợp lệ" : "Đã thu hồi"}
                            </span>
                            <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-blue-700">
                              {cert.courseLevel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {cert.certificateNumber && (
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                                Số {cert.certificateNumber}
                              </span>
                            )}
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800">
                              {cert.certificateCode}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h3 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                            {cert.certificateTitle || cert.courseTitle}
                          </h3>
                          {cert.certificateTitle &&
                            cert.certificateTitle.trim() !== cert.courseTitle.trim() && (
                              <p className="text-xs text-slate-600">Khóa học: {cert.courseTitle}</p>
                            )}
                          <p className="text-xs text-slate-600">
                            Ngày cấp:{" "}
                            <strong className="font-medium text-slate-800">
                              {formatDateTime(cert.issuedAt)}
                            </strong>
                          </p>
                          {cert.showGradeOnCertificate !== false && cert.gradeDisplay && (
                            <p className="text-xs text-slate-600 tabular-nums">
                              Xếp loại tốt nghiệp:{" "}
                              <strong className="font-semibold text-amber-800">
                                {cert.gradingScale === "PassFail"
                                  ? cert.gradeDisplay
                                  : cert.gradingScale === "IeltsBand" || cert.gradingScale === "Toeic990"
                                    ? `${cert.formattedFinalScore || ""}${cert.gradeLabel ? ` · ${cert.gradeLabel}` : ""}`
                                    : `${cert.gradeDisplay}${cert.formattedFinalScore ? ` (${cert.formattedFinalScore})` : ""}`}
                              </strong>
                            </p>
                          )}
                          {!isValid && cert.revokeReason && (
                            <p className="text-xs font-medium text-red-600">
                              Lý do thu hồi: {cert.revokeReason}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 3 nút thao tác: Secondary trái -> Primary phải */}
                      <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-200/75 pt-4 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                        <button
                          type="button"
                          onClick={() => void handleCopy(cert.certificateCode, "mã chứng chỉ")}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          <CopyIcon />
                          <span>Sao chép mã</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(verifyLink, "link xác thực")}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          <LinkIcon />
                          <span>Sao chép link</span>
                        </button>
                        <Link
                          href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                          className="col-span-2 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:col-span-1"
                        >
                          Xem &amp; In PDF
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* KHU VỰC 2: KHÓA HỌC ĐANG HỌC & ĐIỀU KIỆN NHẬN CHỨNG CHỈ */}
          {enrolledProgress.length > 0 && (
            <section className="space-y-3.5">
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Khóa học đang học &amp; Điều kiện nhận chứng chỉ ({enrolledProgress.length})
              </h2>

              <div className="liquid-glass divide-y divide-slate-200/80 overflow-hidden rounded-lg">
                {enrolledProgress.map((course) => {
                  const isClaiming = claimingCourseId === course.courseId;

                  return (
                    <div
                      key={course.courseId}
                      className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-blue-700">
                            {course.courseLevel}
                          </span>
                          {course.isEligible ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-emerald-800">
                              <CheckIcon />
                              <span>Đã đủ điều kiện</span>
                            </span>
                          ) : !course.isCertificateEnabled ? (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                              Không cấp chứng chỉ
                            </span>
                          ) : null}
                        </div>

                        <Link
                          href={`/courses/${course.courseSlug}`}
                          className="font-heading block text-base font-semibold text-slate-900 transition-colors hover:text-blue-700"
                        >
                          {course.courseTitle}
                        </Link>

                        {/* Progress Bar + Quiz Count */}
                        <div className="max-w-xl space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 tabular-nums">
                            <span>
                              Bài học:{" "}
                              <strong className="text-slate-900">
                                {course.completedLessons}/{course.totalLessons} bài
                              </strong>{" "}
                              ({course.lessonProgressPercent}%)
                            </span>
                            {course.totalRequiredQuizzes > 0 && (
                              <span>
                                Bài kiểm tra:{" "}
                                <strong
                                  className={
                                    course.passedQuizzes >= course.totalRequiredQuizzes
                                      ? "text-emerald-700"
                                      : "text-amber-800"
                                  }
                                >
                                  {course.passedQuizzes}/{course.totalRequiredQuizzes} bài đạt
                                </strong>
                              </span>
                            )}
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/85">
                            <div
                              className={`h-full rounded-full transition-all ${
                                course.isEligible ? "bg-emerald-500" : "bg-blue-700"
                              }`}
                              style={{ width: `${Math.min(100, course.lessonProgressPercent)}%` }}
                            />
                          </div>
                        </div>

                        {/* Missing Requirements */}
                        {!course.isEligible && course.missingRequirements.length > 0 && (
                          <ul className="space-y-1 text-xs text-slate-600">
                            {course.missingRequirements.map((req, idx) => (
                              <li key={idx} className="flex items-start gap-1.5">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" />
                                <span>{req}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Actions: Secondary left -> Primary right */}
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
                        <Link
                          href={`/learn/${course.courseId}`}
                          className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          Học tiếp
                        </Link>
                        {course.isEligible && (
                          <button
                            type="button"
                            disabled={isClaiming || claimingCourseId !== null}
                            onClick={() => void handleClaim(course.courseId)}
                            className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                          >
                            {isClaiming ? "Đang cấp chứng chỉ..." : "Yêu cầu cấp chứng chỉ ngay"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function MyCertificatesPage() {
  return (
    <ProtectedRoute>
      <MyCertificatesContent />
    </ProtectedRoute>
  );
}
