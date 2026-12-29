"use client";

import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { getCertificateVerifyUrl } from "@/lib/format";

export const DEFAULT_CERTIFICATE_TEXT = {
  headingEn: "CERTIFICATE OF COMPLETION",
  headingVi: "CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC",
  introText: "Trân trọng chứng nhận học viên",
  completionText: "Đã hoàn thành xuất sắc chương trình đào tạo trực tuyến của khóa học",
  signerName: "TS. Lê Quang Huy",
  signerTitle: "GIÁM ĐỐC ĐÀO TẠO · ENGLISH LAB AI",
} as const;

export interface CertificateSheetProps {
  certificateNumber?: string | null;
  certificateCode: string;
  studentName: string;
  certificateTitle: string;
  courseTitle?: string;
  courseLevel: string;
  totalDurationSeconds?: number;
  issuedAt: string;
  status?: "Valid" | "Revoked" | string;
  revokeReason?: string | null;
  certificateTemplateUrl?: string | null;
  certificateSignerName?: string | null;
  platformName?: string;
  headingEn?: string | null;
  headingVi?: string | null;
  introText?: string | null;
  completionText?: string | null;
  signerName?: string | null;
  signerTitle?: string | null;
  verifyUrl?: string | null;
  showQrCode?: boolean;
  compact?: boolean;
  gradingScale?: string | null;
  finalScore?: number | null;
  formattedFinalScore?: string | null;
  gradeLetter?: string | null;
  gradeLabel?: string | null;
  gradeDisplay?: string | null;
  showGradeOnCertificate?: boolean;
}

function formatVietnameseDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

function replaceCertificatePlaceholders(
  template: string,
  values: Record<string, string>,
): string {
  if (!template) return "";
  return template.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, rawKey: string) => {
    const normalized = rawKey.toLowerCase();
    return normalized in values ? values[normalized] : match;
  });
}

export function CertificateSheet({
  certificateNumber,
  certificateCode,
  studentName,
  certificateTitle,
  courseTitle,
  courseLevel,
  issuedAt,
  status = "Valid",
  revokeReason,
  certificateTemplateUrl,
  certificateSignerName,
  platformName = "English Lab AI",
  headingEn,
  headingVi,
  introText,
  completionText,
  signerName,
  signerTitle,
  verifyUrl: verifyUrlProp,
  showQrCode = true,
  compact = false,
  gradingScale,
  finalScore,
  formattedFinalScore,
  gradeLetter,
  gradeLabel,
  gradeDisplay,
  showGradeOnCertificate = true,
}: CertificateSheetProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [verifyUrl, setVerifyUrl] = useState<string>("");

  const isRevoked = status === "Revoked";
  const formattedDate = useMemo(() => formatVietnameseDate(issuedAt), [issuedAt]);
  const rawCourseTitle = courseTitle?.trim() || certificateTitle?.trim() || "Khóa học tiếng Anh";
  const rawCertificateTitle = certificateTitle?.trim() || rawCourseTitle;
  const rawSignerName =
    signerName?.trim() ||
    certificateSignerName?.trim() ||
    DEFAULT_CERTIFICATE_TEXT.signerName;
  const rawSignerTitle = signerTitle?.trim() || DEFAULT_CERTIFICATE_TEXT.signerTitle;
  const hasTemplate = Boolean(certificateTemplateUrl && certificateTemplateUrl.trim().length > 0);

  const resolvedCertificateNumber = certificateNumber?.trim() || "000001";
  const normalizedScale = (gradingScale ?? "Scale100").trim().toLowerCase();
  const resolvedGradeDisplay =
    gradeDisplay?.trim() ||
    (gradeLabel && gradeLetter ? `${gradeLabel} (Loại ${gradeLetter})` : "");
  const resolvedFinalScoreText =
    formattedFinalScore?.trim() ||
    (typeof finalScore === "number" && !Number.isNaN(finalScore)
      ? `${Number.isInteger(finalScore) ? finalScore : finalScore.toFixed(1)}/100`
      : "88.5/100");

  const certificateGradeBadgeText = useMemo(() => {
    if (!resolvedGradeDisplay) return "";
    if (normalizedScale === "passfail") {
      return `Kết quả: ${resolvedGradeDisplay}`;
    }
    if (normalizedScale === "ieltsband" || normalizedScale === "toeic990") {
      return `Kết quả: ${resolvedFinalScoreText}${gradeLabel ? ` · ${gradeLabel}` : ""}`;
    }
    const scoreSuffix =
      formattedFinalScore?.trim() ||
      (typeof finalScore === "number" && !Number.isNaN(finalScore)
        ? `${Number.isInteger(finalScore) ? finalScore : finalScore.toFixed(1)}/100`
        : "");
    return `Xếp loại: ${resolvedGradeDisplay}${scoreSuffix ? ` · ${scoreSuffix}` : ""}`;
  }, [resolvedGradeDisplay, normalizedScale, resolvedFinalScoreText, gradeLabel, formattedFinalScore, finalScore]);

  const placeholderValues = useMemo<Record<string, string>>(
    () => ({
      studentname: studentName || "Nguyễn Minh Anh",
      coursetitle: rawCourseTitle,
      certificatetitle: rawCertificateTitle,
      courselevel: courseLevel || "Intermediate",
      certificatenumber: resolvedCertificateNumber,
      certificatecode: certificateCode || "EL-IELTS-202612-YZCX",
      issuedat: formattedDate,
      signername: rawSignerName.replace(/\{\{\s*signername\s*\}\}/gi, DEFAULT_CERTIFICATE_TEXT.signerName),
      signertitle: rawSignerTitle.replace(/\{\{\s*signertitle\s*\}\}/gi, DEFAULT_CERTIFICATE_TEXT.signerTitle),
      platformname: platformName || "English Lab AI",
      graduationgrade: resolvedGradeDisplay || "Xuất sắc (Loại A)",
      finalscore: resolvedFinalScoreText,
    }),
    [
      studentName,
      rawCourseTitle,
      rawCertificateTitle,
      courseLevel,
      resolvedCertificateNumber,
      certificateCode,
      formattedDate,
      rawSignerName,
      rawSignerTitle,
      platformName,
      resolvedGradeDisplay,
      resolvedFinalScoreText,
    ],
  );

  const resolvedHeadingEn = useMemo(
    () =>
      replaceCertificatePlaceholders(
        headingEn?.trim() || DEFAULT_CERTIFICATE_TEXT.headingEn,
        placeholderValues,
      ),
    [headingEn, placeholderValues],
  );

  const resolvedHeadingVi = useMemo(
    () =>
      replaceCertificatePlaceholders(
        headingVi?.trim() || DEFAULT_CERTIFICATE_TEXT.headingVi,
        placeholderValues,
      ),
    [headingVi, placeholderValues],
  );

  const resolvedIntroText = useMemo(
    () =>
      replaceCertificatePlaceholders(
        introText?.trim() || DEFAULT_CERTIFICATE_TEXT.introText,
        placeholderValues,
      ),
    [introText, placeholderValues],
  );

  const resolvedCompletionText = useMemo(
    () =>
      replaceCertificatePlaceholders(
        completionText?.trim() || DEFAULT_CERTIFICATE_TEXT.completionText,
        placeholderValues,
      ),
    [completionText, placeholderValues],
  );

  const resolvedDisplayTitle = useMemo(
    () => replaceCertificatePlaceholders(rawCertificateTitle, placeholderValues),
    [rawCertificateTitle, placeholderValues],
  );

  const resolvedSignerName = useMemo(
    () => replaceCertificatePlaceholders(rawSignerName, placeholderValues),
    [rawSignerName, placeholderValues],
  );

  const resolvedSignerTitle = useMemo(
    () => replaceCertificatePlaceholders(rawSignerTitle, placeholderValues),
    [rawSignerTitle, placeholderValues],
  );

  useEffect(() => {
    if (!showQrCode) {
      return;
    }

    let active = true;
    const isOnThisCertificatePage =
      typeof window !== "undefined" &&
      Boolean(certificateCode) &&
      window.location.pathname.toLowerCase().includes(`/certificates/${encodeURIComponent(certificateCode).toLowerCase()}`);

    const nextVerifyUrl = isOnThisCertificatePage
      ? window.location.href
      : verifyUrlProp?.trim() || getCertificateVerifyUrl(certificateCode || "PREVIEW");

    QRCode.toString(nextVerifyUrl, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      width: 256,
      color: {
        dark: "#0F172A",
        light: "#FFFFFF",
      },
    })
      .then((svgMarkup) => {
        if (active) {
          setVerifyUrl(nextVerifyUrl);
          setQrDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`);
        }
      })
      .catch(() => {
        if (active) {
          setVerifyUrl(nextVerifyUrl);
          setQrDataUrl(null);
        }
      });

    return () => {
      active = false;
    };
  }, [certificateCode, verifyUrlProp, showQrCode]);

  return (
    <div
      className={`certificate-print-sheet relative mx-auto w-full overflow-hidden rounded-lg border-2 border-blue-800 bg-white text-slate-900 shadow-sm print:aspect-auto print:h-[210mm] print:w-[297mm] print:rounded-none print:border-4 print:border-blue-800 print:shadow-none ${
        compact ? "sm:aspect-[297/210]" : "max-w-[1040px] sm:aspect-[297/210]"
      }`}
    >
      {/* Ảnh nền phôi chứng chỉ tùy chỉnh của khóa học (nếu Admin tải lên) */}
      {hasTemplate && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={certificateTemplateUrl ?? ""}
            alt="Phôi nền chứng chỉ"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-white/80"
          />
        </>
      )}

      {/* Khung viền học thuật chuẩn Royal Academic Blue & Warm Amber */}
      <div
        className={`relative flex h-full w-full flex-col justify-between ${
          compact ? "p-3 sm:p-4" : "p-5 sm:p-8 print:p-8"
        }`}
      >
        <div
          className={`relative flex h-full w-full flex-col justify-between border-2 border-amber-700/75 bg-white/70 ${
            compact
              ? "px-4 py-3 sm:px-5 sm:py-4"
              : "px-6 py-6 sm:px-12 sm:py-9 print:px-12 print:py-8"
          }`}
        >
          {/* Góc trang trí cổ điển */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-2 left-2 border-t-2 border-l-2 border-blue-700 ${
              compact ? "h-4 w-4" : "h-7 w-7"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-2 right-2 border-t-2 border-r-2 border-blue-700 ${
              compact ? "h-4 w-4" : "h-7 w-7"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-2 left-2 border-b-2 border-l-2 border-blue-700 ${
              compact ? "h-4 w-4" : "h-7 w-7"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-2 bottom-2 border-r-2 border-b-2 border-blue-700 ${
              compact ? "h-4 w-4" : "h-7 w-7"
            }`}
          />

          {/* Dấu đóng thu hồi hiệu lực nếu Revoked */}
          {isRevoked && (
            <div
              aria-label="Chứng chỉ đã bị thu hồi"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
            >
              <div className="rotate-[-16deg] rounded-md border-4 border-red-600/80 bg-white/90 px-6 py-2 text-center">
                <p
                  className={`font-heading font-extrabold uppercase tracking-[0.16em] text-red-600 ${
                    compact ? "text-xs sm:text-sm" : "text-xl sm:text-3xl"
                  }`}
                >
                  ĐÃ THU HỒI / REVOKED
                </p>
                {revokeReason && (
                  <p
                    className={`mt-1 font-medium text-red-700 ${
                      compact ? "max-w-[260px] text-[10px] leading-snug" : "max-w-md text-xs"
                    }`}
                  >
                    {revokeReason}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Header thương hiệu */}
          <div className="flex flex-col items-center text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo_text.png?v=2"
              alt={platformName}
              className={`object-contain mix-blend-multiply ${
                compact ? "h-6 sm:h-7" : "h-9 sm:h-11"
              }`}
            />
            <p
              className={`mt-1.5 font-semibold uppercase tracking-[0.2em] text-amber-700 ${
                compact ? "text-[9px]" : "text-[11px] sm:text-xs"
              }`}
            >
              {resolvedHeadingEn}
            </p>
            <h1
              className={`font-heading mt-0.5 font-bold tracking-tight text-blue-800 ${
                compact
                  ? "text-sm sm:text-base"
                  : "text-xl sm:text-3xl print:text-3xl"
              }`}
            >
              {resolvedHeadingVi}
            </h1>
            <div className={`mx-auto mt-2 h-0.5 bg-amber-700/70 ${compact ? "w-16" : "w-28"}`} />
          </div>

          {/* Thân chứng chỉ: Học viên & Khóa học */}
          <div className="my-auto flex flex-col items-center py-2 text-center">
            <p className={`text-slate-600 ${compact ? "text-[10px]" : "text-xs sm:text-sm"}`}>
              {resolvedIntroText}
            </p>
            <p
              className={`font-heading mt-1 font-bold tracking-tight text-slate-900 ${
                compact
                  ? "text-base sm:text-xl"
                  : "text-2xl sm:text-4xl print:text-4xl"
              }`}
            >
              {studentName}
            </p>

            <p
              className={`mt-2 max-w-xl text-slate-600 ${
                compact ? "text-[10px]" : "mt-3 text-xs sm:text-sm"
              }`}
            >
              {resolvedCompletionText}
            </p>
            <h2
              className={`font-heading mt-1 max-w-2xl font-bold leading-snug text-blue-700 ${
                compact
                  ? "line-clamp-2 text-xs sm:text-sm"
                  : "mt-1.5 text-base sm:text-2xl print:text-2xl"
              }`}
            >
              {resolvedDisplayTitle}
            </h2>

            <div
              className={`mt-2 flex flex-wrap items-center justify-center gap-2 ${
                compact ? "text-[9px]" : "mt-3 text-xs"
              }`}
            >
              <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-800">
                Trình độ: {courseLevel}
              </span>
              {showGradeOnCertificate && certificateGradeBadgeText && (
                <span className="rounded border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-900 tabular-nums">
                  {certificateGradeBadgeText}
                </span>
              )}
            </div>
          </div>

          {/* Chân chứng chỉ: Mobile-First (QR nổi ở giữa nếu bật, Ngày cấp & Người ký 2 cột) -> sm:/print: A4 ngang */}
          <div
            className={`mt-4 grid grid-cols-2 items-end gap-3 border-t border-slate-200/90 sm:mt-0 print:mt-0 ${
              showQrCode
                ? "sm:grid-cols-3 print:grid-cols-3"
                : "sm:grid-cols-2 print:grid-cols-2"
            } ${compact ? "pt-3 sm:pt-2.5" : "pt-4 sm:pt-5"}`}
          >
            {/* Cột trái: Ngày cấp, Số chứng chỉ & Mã xác thực */}
            <div className="order-2 text-left sm:order-1 print:order-1">
              <p
                className={`font-semibold uppercase tracking-[0.06em] text-slate-500 ${
                  compact ? "text-[9px] sm:text-[8px]" : "text-[10px]"
                }`}
              >
                Ngày cấp
              </p>
              <p
                className={`mt-0.5 font-semibold text-slate-900 ${
                  compact ? "text-xs sm:text-[10px]" : "text-xs sm:text-sm"
                }`}
              >
                {formattedDate}
              </p>
              <p
                className={`mt-1 whitespace-nowrap font-mono font-bold text-amber-800 tabular-nums ${
                  compact ? "text-[10px] sm:text-[9px]" : "text-[11px] sm:text-xs"
                }`}
              >
                Số: {resolvedCertificateNumber}
              </p>
              <p
                className={`mt-0.5 font-mono font-semibold break-all text-blue-800 ${
                  compact ? "text-[9px] sm:text-[8px]" : "text-[10px] sm:text-[11px]"
                }`}
              >
                {certificateCode}
              </p>
            </div>

            {/* Cột giữa: Mã QR xác thực (tùy chọn theo cấu hình khóa học) */}
            {showQrCode && (
              <div className="order-1 col-span-2 flex flex-col items-center justify-end pb-1 sm:order-2 sm:col-span-1 sm:pb-0 print:order-2 print:col-span-1 print:pb-0">
                <a
                  href={verifyUrl || `/certificates/${encodeURIComponent(certificateCode || "PREVIEW")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    verifyUrl
                      ? `Mở liên kết xác thực: ${verifyUrl}`
                      : "Mở liên kết xác thực chứng chỉ"
                  }
                  aria-label={`Mở liên kết xác thực chứng chỉ ${certificateCode}`}
                  className={`flex items-center justify-center rounded border border-slate-200 bg-white p-1 transition-colors hover:border-blue-700/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    compact ? "h-24 w-24 sm:h-16 sm:w-16" : "h-28 w-28 sm:h-24 sm:w-24"
                  }`}
                >
                  {qrDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={qrDataUrl}
                      alt={`Mã QR xác thực chứng chỉ ${certificateCode}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-medium text-slate-400">QR</span>
                  )}
                </a>
                <p
                  className={`mt-1 font-medium text-slate-600 ${
                    compact ? "text-[10px] sm:text-[7px]" : "text-[11px] sm:text-[10px]"
                  }`}
                >
                  Quét mã để xác thực
                </p>
              </div>
            )}

            {/* Cột phải: Khối chữ ký 2 dòng rõ ràng + đường kẻ ngang căn đều bằng chiều rộng khối */}
            <div className="order-3 flex justify-end">
              <div className="inline-flex max-w-full flex-col items-end text-right">
                <p
                  className={`font-heading font-semibold italic leading-tight text-slate-900 ${
                    compact ? "text-xs sm:text-[13px]" : "text-sm sm:text-base"
                  }`}
                >
                  {resolvedSignerName}
                </p>
                <div className="my-1.5 w-full border-t border-slate-300" />
                <p
                  className={`font-semibold uppercase tracking-[0.06em] text-slate-500 ${
                    compact ? "text-[8px] sm:text-[7px]" : "text-[9px] sm:text-[10px]"
                  }`}
                >
                  {resolvedSignerTitle}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
