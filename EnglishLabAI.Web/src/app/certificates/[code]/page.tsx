"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { parseApiError } from "@/lib/format";
import { certificateService } from "@/services";
import type { CertificateItemResponse } from "@/types";

function formatVietnameseDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

export default function CertificateDetailPage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ? decodeURIComponent(params.code) : "";

  const [certificate, setCertificate] = useState<CertificateItemResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!code) {
      setError("Mã chứng chỉ không hợp lệ.");
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);
    setError(null);
    certificateService
      .getCertificateByCode(code)
      .then((data) => {
        if (mounted) setCertificate(data);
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

  async function handleCopyCode() {
    if (!certificate) return;
    try {
      await navigator.clipboard.writeText(certificate.certificateCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  }

  function handlePrintPdf() {
    window.print();
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <div className="h-[520px] animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  if (error || !certificate) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage variant="error" message={error || "Không tìm thấy chứng chỉ."} />
        <Link
          href="/my-certificates"
          className="inline-block rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
        >
          ← Quay lại danh sách chứng chỉ
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Action Toolbar (Hidden when printing to PDF) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-2xs print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/my-certificates"
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            ← Chứng chỉ của tôi
          </Link>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-xs font-semibold text-slate-600">
            {certificate.certificateCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? "✓ Đã sao chép mã" : "Sao chép mã xác thực"}
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="rounded-xl bg-indigo-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-800"
          >
            🖨 In / Lưu chứng chỉ PDF
          </button>
        </div>
      </div>

      {/* Printable English Lab AI Certificate Frame */}
      <div className="rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-slate-900 p-3 shadow-xl print:rounded-none print:shadow-none">
        <div className="rounded-2xl border-4 border-amber-400/90 bg-white p-2">
          <div className="relative overflow-hidden rounded-xl border-2 border-indigo-900/20 bg-gradient-to-b from-amber-50/40 via-white to-indigo-50/40 px-8 py-12 text-center sm:px-14 sm:py-16">
            {/* Corner ornaments */}
            <div className="pointer-events-none absolute top-4 left-4 h-10 w-10 border-t-2 border-l-2 border-amber-500" />
            <div className="pointer-events-none absolute top-4 right-4 h-10 w-10 border-t-2 border-r-2 border-amber-500" />
            <div className="pointer-events-none absolute bottom-4 left-4 h-10 w-10 border-b-2 border-l-2 border-amber-500" />
            <div className="pointer-events-none absolute right-4 bottom-4 h-10 w-10 border-r-2 border-b-2 border-amber-500" />

            {/* Brand Emblem */}
            <div className="flex flex-col items-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-950 to-indigo-600 text-lg font-extrabold tracking-wider text-amber-300 shadow-md">
                SF
              </div>
              <p className="mt-3 text-sm font-extrabold uppercase tracking-[0.28em] text-indigo-900">
                {certificate.platformName}
              </p>
              <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-500">
                Online English Video Learning &amp; AI Assessment Platform
              </p>
            </div>

            {/* Title */}
            <div className="mt-8">
              <h1 className="font-serif text-3xl font-bold tracking-wide text-indigo-950 sm:text-4xl">
                CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC
              </h1>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">
                Certificate of Completion
              </p>
            </div>

            <div className="mx-auto my-6 h-0.5 w-32 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />

            {/* Recipient */}
            <p className="text-sm text-slate-600">Trân trọng chứng nhận học viên</p>
            <p className="mt-2 font-serif text-3xl font-bold text-slate-900 sm:text-4xl">
              {certificate.studentName}
            </p>

            {/* Course */}
            <p className="mt-6 text-sm text-slate-600">
              Đã hoàn thành xuất sắc chương trình đào tạo và vượt qua bài kiểm tra đánh giá của khóa học
            </p>
            <h2 className="mx-auto mt-3 max-w-2xl text-xl font-extrabold text-indigo-900 sm:text-2xl">
              {certificate.courseTitle}
            </h2>
            <p className="mt-2 inline-block rounded-full border border-indigo-200 bg-indigo-50 px-4 py-1 text-xs font-semibold text-indigo-800">
              Trình độ: {certificate.courseLevel}
            </p>

            {/* Footer Metadata & Signature */}
            <div className="mt-12 grid items-end gap-8 border-t border-slate-200 pt-8 sm:grid-cols-3">
              <div className="text-center sm:text-left">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Ngày cấp chứng chỉ
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatVietnameseDate(certificate.issuedAt)}
                </p>
              </div>

              <div className="flex flex-col items-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-500 bg-amber-50 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 shadow-2xs">
                  VERIFIED
                </div>
                <p className="mt-2 font-mono text-xs font-bold text-indigo-900">
                  {certificate.certificateCode}
                </p>
              </div>

              <div className="text-center sm:text-right">
                <p className="font-serif text-lg font-bold italic text-indigo-950">
                  English Lab AI Academic Board
                </p>
                <div className="mx-auto mt-1 h-px w-40 bg-slate-300 sm:mr-0 sm:ml-auto" />
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Hội đồng đào tạo {certificate.platformName}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
