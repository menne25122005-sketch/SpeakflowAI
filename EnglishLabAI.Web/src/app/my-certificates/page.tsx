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
    void loadData();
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Chứng chỉ của tôi</h1>
          <p className="mt-1 text-sm text-slate-600">
            Xem, xác thực và in / lưu PDF các chứng chỉ hoàn thành khóa học từ SpeakFlow AI.
          </p>
        </div>
        <Link
          href="/my-courses"
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Khóa học của tôi
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && <AlertMessage variant="info" message={notice} onClose={() => setNotice(null)} />}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : (
        <>
          {/* Issued Certificates */}
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Chứng chỉ đã đạt được ({certificates.length})
            </h2>

            {certificates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  Bạn chưa có chứng chỉ nào được cấp.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Hoàn thành 100% các bài học tính tiến độ và vượt qua bài kiểm tra bắt buộc (nếu có) để tự động nhận chứng chỉ SpeakFlow AI.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {certificates.map((cert) => (
                  <article
                    key={cert.certificateId}
                    className="flex flex-col justify-between rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-white via-indigo-50/30 to-amber-50/30 p-6 shadow-2xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          ✓ Chứng chỉ hợp lệ
                        </span>
                        <span className="font-mono text-xs font-semibold text-indigo-700">
                          {cert.certificateCode}
                        </span>
                      </div>

                      <h3 className="text-lg font-bold text-indigo-950">{cert.courseTitle}</h3>
                      <p className="text-xs text-slate-600">
                        Học viên: <strong className="text-slate-900">{cert.studentName}</strong> ·
                        Trình độ: <strong>{cert.courseLevel}</strong>
                      </p>
                      <p className="text-xs text-slate-500">
                        Ngày cấp: {formatDateTime(cert.issuedAt)}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2 border-t border-indigo-100 pt-4">
                      <Link
                        href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                        className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
                      >
                        Xem &amp; In / Xuất PDF →
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Courses In Progress - Claim Check */}
          {pendingCourses.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900">
                Kiểm tra điều kiện nhận chứng chỉ ({pendingCourses.length} khóa học đang học)
              </h2>

              <div className="space-y-3">
                {pendingCourses.map((course) => (
                  <div
                    key={course.courseId}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-sm font-bold text-slate-900">{course.title}</p>
                      <div className="flex items-center gap-3 text-xs text-slate-600">
                        <span>
                          Tiến độ bài học:{" "}
                          <strong className="text-indigo-700">
                            {course.completedLessons}/{course.totalRequiredLessons} (
                            {course.progressPercent}%)
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/learn/${course.courseId}`}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Tiếp tục học
                      </Link>
                      <button
                        type="button"
                        disabled={claimingCourseId === course.courseId}
                        onClick={() => void handleClaim(course.courseId)}
                        className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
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
