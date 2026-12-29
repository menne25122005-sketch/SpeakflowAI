"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminAuditLogItemResponse, AdminAuditLogListResponse } from "@/types";

export default function AdminAuditLogsPage() {
  const [data, setData] = useState<AdminAuditLogListResponse | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [objectTypeFilter, setObjectTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogItemResponse | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getAuditLogs({
        action: actionFilter || undefined,
        objectType: objectTypeFilter || undefined,
        search: search.trim() || undefined,
        page,
        pageSize: 20,
      });
      setData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải nhật ký hệ thống.").message);
    } finally {
      setLoading(false);
    }
  }, [actionFilter, objectTypeFilter, search, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  function formatPrettyJson(raw: string | null): string {
    if (!raw) return "Không có dữ liệu chi tiết.";
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }

  const hasFilters = Boolean(search.trim() || actionFilter || objectTypeFilter);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Nhật ký hệ thống"
        description="Tra cứu toàn bộ lịch sử thao tác quản trị quan trọng (AuditLog): quản lý khóa học, duyệt câu hỏi AI, đơn hàng, chứng chỉ và tài khoản."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void loadLogs()}
            className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
          >
            Làm mới
          </AdminButton>
        }
      />

      <AdminMetricStrip
        ariaLabel="Thống kê nhật ký hệ thống"
        items={[
          {
            label: "Tổng bản ghi nhật ký",
            value: loading ? "—" : (data?.totalCount ?? 0),
            subtext: "Toàn bộ thao tác quản trị",
            tone: "blue",
          },
          {
            label: "Loại hành động",
            value: loading ? "—" : (data?.availableActions.length ?? 0),
            subtext: "Nhóm thao tác đã ghi nhận",
            tone: "emerald",
          },
          {
            label: "Đối tượng tác động",
            value: loading ? "—" : (data?.availableObjectTypes.length ?? 0),
            subtext: "Phân hệ dữ liệu liên quan",
            tone: "amber",
          },
          {
            label: "Trang hiện tại",
            value: loading ? "—" : `${data?.page ?? 1} / ${Math.max(1, data?.totalPages ?? 1)}`,
            subtext: `${data?.items.length ?? 0} bản ghi đang hiển thị`,
            tone: "slate",
          },
        ]}
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Khối dữ liệu thống nhất */}
      <section aria-label="Bảng nhật ký hệ thống" className="liquid-glass overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Lịch sử thao tác quản trị
            </h2>
            <p className="mt-0.5 text-xs text-slate-700">
              Lọc nhanh theo hành động, đối tượng tác động hoặc từ khóa tìm kiếm.
            </p>
          </div>
          <AdminBadge variant="indigo">
            {(data?.totalCount ?? 0).toLocaleString("vi-VN")} bản ghi
          </AdminBadge>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <AdminSearchInput
            className="w-full sm:min-w-[220px] sm:flex-1"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setSearch("");
              setPage(1);
            }}
            placeholder="Tìm theo hành động, đối tượng, Admin hoặc nội dung chi tiết..."
            aria-label="Tìm kiếm nhật ký hệ thống"
          />

          <AdminSelect
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo hành động"
            className="w-full sm:w-48"
          >
            <option value="">Tất cả hành động</option>
            {(data?.availableActions ?? []).map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </AdminSelect>

          <AdminSelect
            value={objectTypeFilter}
            onChange={(e) => {
              setObjectTypeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo đối tượng"
            className="w-full sm:w-48"
          >
            <option value="">Tất cả đối tượng</option>
            {(data?.availableObjectTypes ?? []).map((obj) => (
              <option key={obj} value={obj}>
                {obj}
              </option>
            ))}
          </AdminSelect>

          {hasFilters && (
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setSearch("");
                setActionFilter("");
                setObjectTypeFilter("");
                setPage(1);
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
                <th className="px-5 py-3">ID</th>
                <th className="px-4 py-3">Người thực hiện</th>
                <th className="px-4 py-3">Hành động</th>
                <th className="px-4 py-3">Đối tượng tác động</th>
                <th className="px-4 py-3">Chi tiết</th>
                <th className="px-5 py-3 text-right">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="px-4 py-4">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                    </td>
                  </tr>
                ))
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-900">
                      Chưa có bản ghi nhật ký phù hợp
                    </p>
                    <p className="mt-1 text-xs text-slate-700">
                      Thử xóa bộ lọc hoặc tìm kiếm với từ khóa khác.
                    </p>
                  </td>
                </tr>
              ) : (
                data.items.map((log) => (
                <tr key={log.logId} className="transition-colors hover:bg-slate-50/80">
                  <td className="px-5 py-3.5 font-mono text-slate-400">#{log.logId}</td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-slate-900">{log.adminName}</p>
                    <p className="text-[11px] text-slate-500">{log.adminEmail}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <AdminBadge variant="indigo">{log.action}</AdminBadge>
                  </td>
                  <td className="px-4 py-3.5 font-medium text-slate-800">
                    {log.objectType}
                    {log.objectId !== null ? (
                      <span className="ml-1 font-mono text-slate-400">#{log.objectId}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5">
                    {log.detailJson ? (
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => setSelectedLog(log)}
                      >
                        Xem JSON
                      </AdminButton>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right text-slate-500 tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          page={data?.page ?? 1}
          totalPages={data?.totalPages ?? 1}
          totalItems={data?.totalCount ?? 0}
          itemLabel="thao tác"
          onPageChange={setPage}
        />
      </section>

      {/* Detail JSON Modal */}
      <AdminModal
        open={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? `Chi tiết Nhật ký #${selectedLog.logId} · ${selectedLog.action}` : ""}
        subtitle={
          selectedLog
            ? `${selectedLog.adminName} (${selectedLog.adminEmail}) · ${formatDateTime(selectedLog.createdAt)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          <AdminButton type="button" onClick={() => setSelectedLog(null)}>
            Đóng
          </AdminButton>
        }
      >
        {selectedLog && (
          <pre className="max-h-96 overflow-auto rounded-md bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300">
            {formatPrettyJson(selectedLog.detailJson)}
          </pre>
        )}
      </AdminModal>
    </div>
  );
}
