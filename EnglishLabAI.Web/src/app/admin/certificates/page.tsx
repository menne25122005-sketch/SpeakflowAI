"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminMetricStrip,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
  useAdminToast,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { certificateService } from "@/services";
import type { AdminCertificateListResponse, CertificateItemResponse } from "@/types";

const PAGE_SIZE = 10;

export default function AdminCertificatesPage() {
  const toast = useAdminToast();

  const [data, setData] = useState<AdminCertificateListResponse | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<CertificateItemResponse | null>(null);

  const loadCertificates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await certificateService.getAdminCertificates({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      });
      setData(res);
      setPage(1);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách chứng chỉ.").message);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCertificates();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCertificates]);

  const certList = useMemo(() => data?.certificates ?? [], [data]);
  const totalPages = Math.max(1, Math.ceil(certList.length / PAGE_SIZE));
  const pagedCerts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return certList.slice(start, start + PAGE_SIZE);
  }, [certList, page]);

  async function handleConfirmToggle() {
    if (!statusTarget) return;
    const nextStatus: "Valid" | "Revoked" = statusTarget.status === "Valid" ? "Revoked" : "Valid";
    const actionLabel = nextStatus === "Revoked" ? "thu hồi hiệu lực" : "khôi phục hiệu lực";

    setBusyId(statusTarget.certificateId);
    setError(null);
    try {
      await certificateService.changeCertificateStatus(statusTarget.certificateId, nextStatus);
      toast.success(`Đã ${actionLabel} cho chứng chỉ ${statusTarget.certificateCode}.`);
      setStatusTarget(null);
      await loadCertificates();
    } catch (err) {
      const msg = parseApiError(err, "Không thể cập nhật trạng thái chứng chỉ.").message;
      setError(msg);
      toast.error(msg);
      setStatusTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  const totalCount = data?.totalCertificates ?? 0;
  const validCount = data?.validCertificates ?? 0;
  const revokedCount = Math.max(0, totalCount - validCount);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Quản lý chứng chỉ"
        description="Tra cứu chứng chỉ hoàn thành khóa học đã cấp, xem bản in PDF và quản lý hiệu lực chứng chỉ."
        actions={
          <Link
            href="/admin/orders"
            className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Xem đơn hàng →
          </Link>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* KPI Metric Strip */}
      <AdminMetricStrip
        ariaLabel="Thống kê chứng chỉ"
        items={[
          {
            label: "Tổng chứng chỉ đã cấp",
            value: totalCount,
            subtext: "Toàn bộ chứng chỉ trên hệ thống",
            tone: "blue",
          },
          {
            label: "Đang có hiệu lực (Valid)",
            value: validCount,
            subtext: "Chứng chỉ hợp lệ có thể xác thực",
            tone: "emerald",
          },
          {
            label: "Đã thu hồi (Revoked)",
            value: revokedCount,
            subtext: "Chứng chỉ đã bị vô hiệu hóa",
            tone: "red",
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất */}
      <section aria-label="Danh sách chứng chỉ" className="liquid-glass overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Danh sách chứng chỉ đã cấp
            </h2>
            <p className="mt-0.5 text-xs text-slate-700">
              Tra cứu theo mã chứng chỉ, học viên, khóa học hoặc trạng thái hiệu lực.
            </p>
          </div>
          <AdminBadge variant="indigo">{certList.length} chứng chỉ</AdminBadge>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <AdminSearchInput
            className="w-full sm:flex-1"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
            placeholder="Tìm mã chứng chỉ, tên/email học viên, tên khóa học..."
            aria-label="Tìm kiếm chứng chỉ"
          />
          <AdminSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Lọc trạng thái chứng chỉ"
            className="w-full sm:w-48"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Valid">Hợp lệ (Valid)</option>
            <option value="Revoked">Đã thu hồi (Revoked)</option>
          </AdminSelect>
          {(search.trim() || statusFilter) && (
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setSearch("");
                setStatusFilter("");
              }}
              className="w-full shrink-0 sm:w-auto"
            >
              Đặt lại
            </AdminButton>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
            <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
              <tr>
                <th className="px-5 py-3">Mã chứng chỉ</th>
                <th className="px-4 py-3">Học viên</th>
                <th className="px-4 py-3">Khóa học</th>
                <th className="px-4 py-3">Ngày cấp</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="px-4 py-4">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                    </td>
                  </tr>
                ))
              ) : pagedCerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-900">
                      Chưa có chứng chỉ nào phù hợp
                    </p>
                    <p className="mt-1 text-xs text-slate-700">
                      Chứng chỉ sẽ tự động được cấp khi học viên hoàn thành 100% bài học và vượt qua
                      bài kiểm tra bắt buộc.
                    </p>
                  </td>
                </tr>
              ) : (
                pagedCerts.map((cert) => {
                  const isValid = cert.status === "Valid";
                  return (
                    <tr key={cert.certificateId} className="transition-colors hover:bg-slate-50/80">
                      <td className="px-5 py-3.5 font-mono font-bold text-blue-700">
                        {cert.certificateCode}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{cert.studentName}</p>
                        {cert.studentEmail && (
                          <p className="text-[11px] text-slate-500">{cert.studentEmail}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-800">{cert.courseTitle}</p>
                        <p className="text-[11px] text-slate-500">{cert.courseLevel}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 tabular-nums">
                        {formatDateTime(cert.issuedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <AdminBadge variant={isValid ? "emerald" : "rose"} dot>
                          {isValid ? "Hợp lệ" : "Đã thu hồi"}
                        </AdminBadge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Link
                            href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                            target="_blank"
                            className="inline-flex h-7 items-center rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                          >
                            Xem / In PDF ↗
                          </Link>
                          <AdminButton
                            type="button"
                            variant={isValid ? "dangerSoft" : "success"}
                            size="xs"
                            disabled={busyId === cert.certificateId}
                            onClick={() => setStatusTarget(cert)}
                          >
                            {isValid ? "Thu hồi" : "Khôi phục"}
                          </AdminButton>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          page={page}
          totalPages={totalPages}
          totalItems={certList.length}
          itemLabel="chứng chỉ"
          onPageChange={setPage}
        />
      </section>

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={statusTarget !== null}
        title={
          statusTarget?.status === "Valid"
            ? "Thu hồi hiệu lực chứng chỉ?"
            : "Khôi phục hiệu lực chứng chỉ?"
        }
        description={
          statusTarget
            ? `Chứng chỉ ${statusTarget.certificateCode} của học viên "${statusTarget.studentName}" sẽ chuyển sang trạng thái ${statusTarget.status === "Valid" ? "Revoked (Đã thu hồi)" : "Valid (Hợp lệ)"}. Thao tác sẽ được ghi vào Nhật ký hệ thống.`
            : ""
        }
        confirmLabel={statusTarget?.status === "Valid" ? "Thu hồi chứng chỉ" : "Khôi phục hiệu lực"}
        variant={statusTarget?.status === "Valid" ? "danger" : "success"}
        loading={statusTarget !== null && busyId === statusTarget.certificateId}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
