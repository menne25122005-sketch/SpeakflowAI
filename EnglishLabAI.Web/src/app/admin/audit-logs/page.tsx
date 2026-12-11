"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
  AdminTableContainer,
  AdminTableSkeleton,
  IconShield,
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

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Nhật ký hệ thống"
        description="Tra cứu toàn bộ lịch sử thao tác quản trị quan trọng (AuditLog): quản lý khóa học, duyệt câu hỏi AI, đơn hàng, chứng chỉ và tài khoản."
        actions={
          data ? (
            <AdminBadge variant="neutral" className="px-3 py-1 text-xs">
              {data.totalCount.toLocaleString("vi-VN")} bản ghi
            </AdminBadge>
          ) : null
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Filter Bar */}
      <AdminCard className="p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <AdminSearchInput
            className="sm:col-span-2"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo hành động, đối tượng, Admin hoặc nội dung chi tiết..."
          />

          <AdminSelect
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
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
          >
            <option value="">Tất cả đối tượng</option>
            {(data?.availableObjectTypes ?? []).map((obj) => (
              <option key={obj} value={obj}>
                {obj}
              </option>
            ))}
          </AdminSelect>
        </div>
      </AdminCard>

      {/* Table */}
      {loading ? (
        <AdminTableSkeleton rows={8} columns={6} />
      ) : !data || data.items.length === 0 ? (
        <AdminEmptyState
          icon={<IconShield className="h-6 w-6" />}
          title="Chưa có bản ghi nhật ký phù hợp"
          description="Thử xóa bộ lọc hoặc tìm kiếm với từ khóa khác."
        />
      ) : (
        <AdminTableContainer
          footer={
            <AdminPagination
              page={data.page}
              totalPages={data.totalPages}
              totalItems={data.totalCount}
              itemLabel="thao tác"
              onPageChange={setPage}
            />
          }
        >
          <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">ID</th>
                <th className="px-4 py-3.5">Người thực hiện</th>
                <th className="px-4 py-3.5">Hành động</th>
                <th className="px-4 py-3.5">Đối tượng tác động</th>
                <th className="px-4 py-3.5">Chi tiết</th>
                <th className="px-5 py-3.5 text-right">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((log) => (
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
              ))}
            </tbody>
          </table>
        </AdminTableContainer>
      )}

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
          <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300">
            {formatPrettyJson(selectedLog.detailJson)}
          </pre>
        )}
      </AdminModal>
    </div>
  );
}
