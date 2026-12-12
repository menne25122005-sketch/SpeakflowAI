"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatDateTime, parseApiError } from "@/lib/format";
import { certificateService, learningService } from "@/services";
import type { CertificateItemResponse, MyCourseItemResponse } from "@/types";

function MyCertificatesContent() {
  const router = useRouter();
  const [certificates, setCertificates] = useState<CertificateItemResponse[]>([]);
  const [myCourses, setMyCourses] = useState<MyCourseItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [claimingCourseId, setClaimingCourseId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [certs, courses] = await Promise.all([
        certificateService.getMyCertificates(),
        learningService.getMyCourses(),
      ]);
      setCertificates(certs);
      setMyCourses(courses);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  async function handleClaim(courseId: number) {
    setClaimingCourseId(courseId);
    setError(null);
    setNotice(null);
    try {
      const res = await certificateService.claimCertificate(courseId);
      if (res.issued && res.certificate) {
        setNotice(res.message);
        await loadData();
        router.push(`/certificates/${encodeURIComponent(res.certificate.certificateCode)}`);
      } else {
        setNotice(res.message);
      }
    } catch (err) {
      setError(parseApiError(err, "Không thể kiểm tra điều kiện cấp chứng chỉ.").message);
    } finally {
      setClaimingCourseId(null);
    }
  }

  const certifiedCourseIds = new Set(certificates.map((c) => c.courseId));
  const pendingCourses = myCourses.filter((c) => !certifiedCourseIds.has(c.courseId));

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900 sm:text-[28px]">
            Chứng chỉ của tôi
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Xem, xác thực và in / lưu PDF các chứng chỉ hoàn thành khóa học từ English Lab AI.
          </p>
        </div>
        <Link
          href="/my-courses"
          className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-white/75 px-4 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:w-auto"
        >
          Khóa học của tôi
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && <AlertMessage variant="info" message={notice} onClose={() => setNotice(null)} />}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="liquid-glass h-44 animate-pulse rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          {/* Issued Certificates */}
          <section className="space-y-4">
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Chứng chỉ đã đạt được ({certificates.length})
            </h2>

            {certificates.length === 0 ? (
              <div className="liquid-glass rounded-lg px-6 py-12 text-center">
                <p className="font-heading text-base font-semibold text-slate-900">
                  Bạn chưa có chứng chỉ nào được cấp
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  Hoàn thành 100% các bài học tính tiến độ và vượt qua bài kiểm tra bắt buộc (nếu có)
                  để nhận chứng chỉ English Lab AI.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {certificates.map((cert) => (
                  <article
                    key={cert.certificateId}
                    className="liquid-glass flex flex-col justify-between rounded-lg p-5 sm:p-6"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Chứng chỉ hợp lệ
                        </span>
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.04em] text-amber-800">
                          {cert.certificateCode}
                        </span>
                      </div>

                      <h3 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                        {cert.courseTitle}
                      </h3>
                      <p className="text-sm text-slate-700">
                        Học viên: <strong className="text-slate-900">{cert.studentName}</strong> ·
                        Trình độ: <strong className="text-slate-900">{cert.courseLevel}</strong>
                      </p>
                      <p className="text-xs italic text-slate-700">
                        Ngày cấp: {formatDateTime(cert.issuedAt)}
                      </p>
                    </div>

                    <div className="mt-5 flex justify-end border-t border-slate-200/75 pt-4">
                      <Link
                        href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                        className="inline-flex h-10 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:w-auto"
                      >
                        Xem &amp; In PDF
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Courses In Progress — 1 bề mặt kính phẳng chia hàng bằng divide-y */}
          {pendingCourses.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Kiểm tra điều kiện nhận chứng chỉ ({pendingCourses.length} khóa học đang học)
              </h2>

              <div className="liquid-glass divide-y divide-slate-200/75 overflow-hidden rounded-lg">
                {pendingCourses.map((course) => (
                  <div
                    key={course.courseId}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{course.title}</p>
                      <p className="text-xs text-slate-700">
                        Tiến độ bài học:{" "}
                        <strong className="text-blue-700 tabular-nums">
                          {course.completedLessons}/{course.totalRequiredLessons} ({course.progressPercent}%)
                        </strong>
                      </p>
                    </div>

                    {/* Thứ tự nút chuẩn Rule: [Tiếp tục học (Secondary — trái)] → [Kiểm tra & Nhận (Primary — phải)] */}
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                      <Link
                        href={`/learn/${course.courseId}`}
                        className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white/75 px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Tiếp tục học
                      </Link>
                      <button
                        type="button"
                        disabled={claimingCourseId === course.courseId}
                        onClick={() => void handleClaim(course.courseId)}
                        className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:opacity-50"
                      >
                        {claimingCourseId === course.courseId
                          ? "Đang kiểm tra..."
                          : "Kiểm tra & Nhận chứng chỉ"}
                      </button>
                    </div>
                  </div>
                ))}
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
