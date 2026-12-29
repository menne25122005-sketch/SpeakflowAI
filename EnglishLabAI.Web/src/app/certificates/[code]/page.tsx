"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { CertificateSheet } from "@/components/CertificateSheet";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime, getCertificateVerifyUrl, parseApiError } from "@/lib/format";
import { certificateService } from "@/services";
import type { CertificateItemResponse } from "@/types";

export default function CertificateDetailPage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ? decodeURIComponent(params.code) : "";
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const [certificate, setCertificate] = useState<CertificateItemResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    if (!code) {
      Promise.resolve().then(() => {
        if (mounted) {
          setError("Mã chứng chỉ không hợp lệ.");
          setLoading(false);
        }
      });
      return () => {
        mounted = false;
      };
    }

    void certificateService
      .getCertificateByCode(code)
      .then((data) => {
        if (mounted) {
          setCertificate(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(parseApiError(err, "Không tìm thấy chứng chỉ với mã xác thực này.").message);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [code]);

  async function handleCopy(mode: "code" | "link") {
    if (!certificate) return;
    const text =
      mode === "code"
        ? certificate.certificateCode
        : typeof window !== "undefined"
          ? window.location.href
          : certificate.verifyUrl || getCertificateVerifyUrl(certificate.certificateCode);

    try {
      await navigator.clipboard.writeText(text);
      toast.success(mode === "code" ? "Đã sao chép mã chứng chỉ." : "Đã sao chép link xác thực.");
    } catch {
      toast.error("Không thể sao chép tự động trên trình duyệt này.");
    }
  }

  function handlePrintPdf() {
    if (!certificate || certificate.status !== "Valid") return;
    window.print();
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 py-4">
        <div className="liquid-glass h-28 animate-pulse rounded-lg" />
        <div className="liquid-glass aspect-[297/210] w-full animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error || !certificate) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage variant="error" message={error || "Không tìm thấy chứng chỉ."} />
        <div className="flex flex-wrap justify-end gap-2">
          <Link
            href="/courses"
            className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Danh mục khóa học
          </Link>
          {isAuthenticated && (
            <Link
              href="/my-certificates"
              className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Quay lại Chứng chỉ của tôi
            </Link>
          )}
        </div>
      </div>
    );
  }

  const isValid = certificate.status === "Valid";

  return (
    <div className="mx-auto max-w-5xl space-y-4 print:m-0 print:max-w-none print:space-y-0 print:p-0">
      {/* Banner xác thực công khai — Ẩn hoàn toàn khi in PDF */}
      <section
        role="status"
        className={`no-print overflow-hidden rounded-lg border print:hidden ${
          isValid
            ? "border-emerald-200 bg-emerald-50/95 text-emerald-950"
            : "border-red-200 bg-red-50/95 text-red-950"
        }`}
      >
        <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                isValid ? "bg-emerald-500 text-white" : "bg-red-600 text-white"
              }`}
            >
              {isValid ? (
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path
                    fillRule="evenodd"
                    d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.25 7.3a1 1 0 0 1-1.42 0l-3.75-3.78a1 1 0 1 1 1.42-1.408l3.04 3.065 6.54-6.585a1 1 0 0 1 1.414-.006Z"
                    clipRule="evenodd"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM8.28 7.22a.75.75 0 0 0-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L10 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L11.06 10l1.72-1.72a.75.75 0 0 0-1.06-1.06L10 8.94 8.28 7.22Z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
            </span>
            <div>
              <p className="font-heading text-sm font-bold">
                {isValid
                  ? "Chứng chỉ hợp lệ — Được cấp và xác thực bởi English Lab AI"
                  : "Chứng chỉ này đã bị thu hồi hiệu lực bởi quản trị viên"}
              </p>
              {!isValid && (
                <p className="mt-0.5 text-xs text-red-800">
                  {certificate.revokeReason
                    ? `Lý do thu hồi: ${certificate.revokeReason}`
                    : "Chứng chỉ không còn giá trị sử dụng trên hệ thống English Lab AI."}
                </p>
              )}
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center self-start rounded px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em] sm:self-center ${
              isValid ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
            }`}
          >
            {isValid ? "HỢP LỆ" : "ĐÃ THU HỒI"}
          </span>
        </div>

        {/* Bảng đối chiếu nhanh (phẳng 1 dải 4 cột, không lồng card) */}
        <div
          className={`grid grid-cols-1 divide-y border-t text-xs sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0 ${
            isValid
              ? "divide-emerald-200/80 border-emerald-200/80 bg-white/60"
              : "divide-red-200/80 border-red-200/80 bg-white/60"
          }`}
        >
          <div className="px-4 py-2.5 sm:px-5">
            <p className="text-[11px] text-slate-500">Học viên</p>
            <p className="mt-0.5 font-semibold text-slate-900">{certificate.studentName}</p>
          </div>
          <div className="px-4 py-2.5 sm:px-5">
            <p className="text-[11px] text-slate-500">Khóa học</p>
            <p className="mt-0.5 truncate font-semibold text-slate-900" title={certificate.courseTitle}>
              {certificate.courseTitle}
            </p>
          </div>
          <div className="px-4 py-2.5 sm:px-5">
            <p className="text-[11px] text-slate-500">Số &amp; Mã chứng chỉ</p>
            <p className="mt-0.5 font-mono font-bold text-amber-800 tabular-nums">
              Số {certificate.certificateNumber || "000001"}
            </p>
            <p className="font-mono text-[11px] font-semibold text-blue-800 break-all">
              {certificate.certificateCode}
            </p>
          </div>
          <div className="px-4 py-2.5 sm:px-5">
            <p className="text-[11px] text-slate-500">Ngày cấp &amp; Xếp loại</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {formatDateTime(certificate.issuedAt)}
            </p>
            {certificate.showGradeOnCertificate !== false && certificate.gradeDisplay && (
              <p className="mt-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                {certificate.gradingScale === "PassFail"
                  ? certificate.gradeDisplay
                  : certificate.gradingScale === "IeltsBand" || certificate.gradingScale === "Toeic990"
                    ? `${certificate.formattedFinalScore || ""}${certificate.gradeLabel ? ` · ${certificate.gradeLabel}` : ""}`
                    : `${certificate.gradeDisplay}${certificate.formattedFinalScore ? ` · ${certificate.formattedFinalScore}` : ""}`}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Thanh công cụ phía trên phôi — Ẩn hoàn toàn khi in PDF */}
      <div className="no-print liquid-glass flex flex-col gap-3 rounded-lg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 print:hidden">
        <div className="flex flex-wrap items-center gap-2.5">
          {isAuthenticated ? (
            <Link
              href="/my-certificates"
              className="inline-flex h-9 items-center gap-1 text-xs font-semibold text-blue-700 transition hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12.5 15.5L7 10l5.5-5.5" />
              </svg>
              <span>Quay lại Chứng chỉ của tôi</span>
            </Link>
          ) : (
            <span className="text-xs font-medium text-slate-600">
              Trang xác thực chứng chỉ công khai · English Lab AI
            </span>
          )}
        </div>

        {/* Thứ tự nút chuẩn: Secondary trái -> Primary ngoài cùng phải */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => void handleCopy("code")}
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Sao chép mã
          </button>
          <button
            type="button"
            onClick={() => void handleCopy("link")}
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Sao chép link xác thực
          </button>
          <button
            type="button"
            disabled={!isValid}
            title={
              isValid
                ? "Mở hộp thoại in hoặc lưu bản PDF khổ A4 ngang"
                : "Chứng chỉ đã thu hồi không thể in bản hợp lệ"
            }
            onClick={handlePrintPdf}
            className="col-span-2 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:col-span-1"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Z"
              />
            </svg>
            <span>{isValid ? "In / Lưu chứng chỉ PDF" : "Không thể in (Đã thu hồi)"}</span>
          </button>
        </div>
      </div>

      {/* Phôi chứng chỉ A4 ngang + QR xác thực */}
      <CertificateSheet
        certificateNumber={certificate.certificateNumber}
        certificateCode={certificate.certificateCode}
        studentName={certificate.studentName}
        certificateTitle={certificate.certificateTitle}
        courseTitle={certificate.courseTitle}
        courseLevel={certificate.courseLevel}
        totalDurationSeconds={certificate.totalDurationSeconds}
        issuedAt={certificate.issuedAt}
        status={certificate.status}
        revokeReason={certificate.revokeReason}
        certificateTemplateUrl={certificate.certificateTemplateUrl}
        certificateSignerName={certificate.certificateSignerName}
        platformName={certificate.platformName}
        headingEn={certificate.headingEn}
        headingVi={certificate.headingVi}
        introText={certificate.introText}
        completionText={certificate.completionText}
        signerName={certificate.signerName}
        signerTitle={certificate.signerTitle}
        verifyUrl={certificate.verifyUrl}
        showQrCode={certificate.showQrCode ?? true}
        gradingScale={certificate.gradingScale}
        finalScore={certificate.finalScore}
        formattedFinalScore={certificate.formattedFinalScore}
        gradeLetter={certificate.gradeLetter}
        gradeLabel={certificate.gradeLabel}
        gradeDisplay={certificate.gradeDisplay}
        showGradeOnCertificate={certificate.showGradeOnCertificate ?? true}
      />
    </div>
  );
}
