"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { getCertificateVerifyUrl } from "@/lib/format";

export interface CertificateSheetProps {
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
  compact?: boolean;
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

export function CertificateSheet({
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
  compact = false,
}: CertificateSheetProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [verifyUrl, setVerifyUrl] = useState<string>("");

  const isRevoked = status === "Revoked";
  const displayTitle = certificateTitle?.trim() || courseTitle?.trim() || "Khóa học tiếng Anh";
  const signer = certificateSignerName?.trim() || "Giám đốc Đào tạo English Lab AI";
  const hasTemplate = Boolean(certificateTemplateUrl && certificateTemplateUrl.trim().length > 0);

  useEffect(() => {
    let active = true;
    const nextVerifyUrl = getCertificateVerifyUrl(certificateCode || "PREVIEW");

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
  }, [certificateCode]);

  return (
    <div
      className={`relative mx-auto w-full overflow-hidden rounded-lg border-2 border-blue-800 bg-white text-slate-900 shadow-sm print:aspect-auto print:h-[188mm] print:w-full print:rounded-none print:border-blue-800 print:shadow-none ${
        compact
          ? "sm:aspect-[297/210]"
          : "sm:aspect-[297/210] max-w-[1040px]"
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
            compact ? "px-4 py-3 sm:px-5 sm:py-4" : "px-6 py-6 sm:px-12 sm:py-9 print:px-12 print:py-8"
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
                  className={`font-heading font-extrabold uppercase tracking-[0.18em] text-red-600 ${
                    compact ? "text-sm sm:text-base" : "text-2xl sm:text-3xl"
                  }`}
                >
                  ĐÃ THU HỒI HIỆU LỰC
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
              Certificate of Completion
            </p>
            <h1
              className={`font-heading mt-0.5 font-bold tracking-tight text-blue-800 ${
                compact
                  ? "text-sm sm:text-base"
                  : "text-xl sm:text-3xl print:text-3xl"
              }`}
            >
              CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC
            </h1>
            <div className={`mx-auto mt-2 h-0.5 bg-amber-700/70 ${compact ? "w-16" : "w-28"}`} />
          </div>

          {/* Thân chứng chỉ: Học viên & Khóa học */}
          <div className="my-auto flex flex-col items-center py-2 text-center">
            <p className={`text-slate-600 ${compact ? "text-[10px]" : "text-xs sm:text-sm"}`}>
              Trân trọng chứng nhận học viên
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
              Đã hoàn thành xuất sắc chương trình đào tạo trực tuyến của khóa học
            </p>
            <h2
              className={`font-heading mt-1 max-w-2xl font-bold leading-snug text-blue-700 ${
                compact
                  ? "line-clamp-2 text-xs sm:text-sm"
                  : "mt-1.5 text-base sm:text-2xl print:text-2xl"
              }`}
            >
              {displayTitle}
            </h2>

            <div
              className={`mt-2 flex flex-wrap items-center justify-center gap-2 ${
                compact ? "text-[9px]" : "mt-3 text-xs"
              }`}
            >
              <span className="rounded border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-800">
                Trình độ: {courseLevel}
              </span>
            </div>
          </div>

          {/* Chân chứng chỉ: Mobile-First (QR nổi ở giữa, Ngày cấp & Người ký 2 cột) -> sm:/print: 3 cột A4 ngang */}
          <div
            className={`mt-4 grid grid-cols-2 items-end gap-3 border-t border-slate-200/90 sm:mt-0 sm:grid-cols-3 print:mt-0 print:grid-cols-3 ${
              compact ? "pt-3 sm:pt-2.5" : "pt-4 sm:pt-5"
            }`}
          >
            {/* Cột trái: Ngày cấp & Mã chứng chỉ */}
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
                {formatVietnameseDate(issuedAt)}
              </p>
              <p
                className={`mt-1 font-mono font-bold break-all text-blue-800 ${
                  compact ? "text-[10px] sm:text-[8px]" : "text-[11px] sm:text-xs"
                }`}
              >
                {certificateCode}
              </p>
            </div>

            {/* Cột giữa: Mã QR xác thực */}
            <div className="order-1 col-span-2 flex flex-col items-center justify-end pb-1 sm:order-2 sm:col-span-1 sm:pb-0 print:order-2 print:col-span-1 print:pb-0">
              <a
                href={verifyUrl || `/certificates/${encodeURIComponent(certificateCode || "PREVIEW")}`}
                target="_blank"
                rel="noopener noreferrer"
                title={verifyUrl ? `Mở liên kết xác thực: ${verifyUrl}` : "Mở liên kết xác thực chứng chỉ"}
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

            {/* Cột phải: Người ký xác nhận */}
            <div className="order-3 text-right">
              <p
                className={`font-heading font-semibold italic text-slate-900 ${
                  compact ? "text-xs sm:text-xs" : "text-xs sm:text-base"
                }`}
              >
                {signer}
              </p>
              <div
                className={`ml-auto mt-1 h-px bg-slate-400 ${
                  compact ? "w-20" : "w-28 sm:w-44"
                }`}
              />
              <p
                className={`mt-1 font-semibold uppercase tracking-[0.06em] text-slate-500 ${
                  compact ? "text-[8px] sm:text-[7px]" : "text-[9px] sm:text-[10px]"
                }`}
              >
                Đại diện đào tạo · {platformName}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
