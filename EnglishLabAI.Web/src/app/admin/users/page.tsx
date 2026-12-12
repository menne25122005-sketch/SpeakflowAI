"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminInput,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  useAdminToast,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type {
  AdminUserListResponse,
  UserStatus,
} from "@/types";

const AVATAR_TONES = [
  "bg-blue-100 text-blue-700",
  "bg-blue-100 text-blue-700",
  "bg-emerald-100 text-emerald-700",
  "bg-blue-100 text-blue-700",
  "bg-amber-100 text-amber-800",
];

function getInitials(name: string): string {
  return (name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

export default function AdminUsersPage() {
  const toast = useAdminToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminUserListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);

  const [editModal, setEditModal] = useState<{
    userId: number;
    email: string;
    fullName: string;
    phoneNumber: string;
    status: UserStatus;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<{
    userId: number;
    status: UserStatus;
    fullName: string;
  } | null>(null);

  const loadUsers = useCallback(
    async (qSearch: string, qStatus: UserStatus | "", qPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminService.getUsers({
          search: qSearch.trim() || undefined,
          statusFilter: qStatus || undefined,
          page: qPage,
          pageSize: 10,
        });
        setData(res);
      } catch (err) {
        const parsed = parseApiError(err, "Không thể tải danh sách học viên.");
        setError({ message: parsed.message, details: parsed.details });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadUsers(search, statusFilter, page);
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [search, statusFilter, page, loadUsers]);

  function handleReset() {
    setSearch("");
    setStatusFilter("");
    setPage(1);
  }

  const hasFilters = Boolean(search.trim() || statusFilter);

  const metrics = useMemo(() => {
    const items = data?.items ?? [];
    const activeOnPage = items.filter((u) => u.status === "Active").length;
    const lockedOnPage = items.filter((u) => u.status === "Locked").length;
    const enrollmentsOnPage = items.reduce((sum, u) => sum + u.enrollmentCount, 0);
    return { activeOnPage, lockedOnPage, enrollmentsOnPage };
  }, [data]);

  async function handleOpenEdit(userId: number) {
    setError(null);
    try {
      const detail = await adminService.getUserDetail(userId);
      setEditModal({
        userId: detail.userId,
        email: detail.email,
        fullName: detail.fullName,
        phoneNumber: detail.phoneNumber ?? "",
        status: detail.status,
      });
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải thông tin chỉnh sửa.");
      setError({ message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editModal) return;
    setSavingEdit(true);
    setError(null);
    try {
      await adminService.updateUser(editModal.userId, {
        fullName: editModal.fullName.trim(),
        phoneNumber: editModal.phoneNumber.trim() || null,
        status: editModal.status,
      });
      toast.success(`Đã cập nhật hồ sơ học viên "${editModal.fullName.trim()}".`);
      setEditModal(null);
      await loadUsers(search, statusFilter, page);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể cập nhật tài khoản học viên.");
      setError({ message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmToggleStatus() {
    if (!toggleTarget) return;
    const { userId, fullName } = toggleTarget;

    setBusyId(userId);
    setError(null);
    try {
      const updated = await adminService.toggleUserStatus(userId);
      toast.success(
        updated.status === "Locked"
          ? `Đã khóa tài khoản "${fullName}" (thu hồi phiên đăng nhập tức thì).`
          : `Đã mở khóa tài khoản "${fullName}".`,
      );
      setToggleTarget(null);
      await loadUsers(search, statusFilter, page);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể đổi trạng thái tài khoản.");
      setError({ message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
      setToggleTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý học viên"
        description="Tìm kiếm, theo dõi hồ sơ học tập, chỉnh sửa thông tin và khóa/mở khóa tài khoản học viên."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="md"
            loading={loading}
            onClick={() => void loadUsers(search, statusFilter, page)}
          >
            Làm mới
          </AdminButton>
        }
      />

      {error && (
        <AlertMessage
          variant="error"
          message={error.message}
          details={error.details}
          onClose={() => setError(null)}
        />
      )}

      <AdminMetricStrip
        ariaLabel="Thống kê học viên"
        items={[
          {
            label: "Tổng học viên",
            value: data?.totalCount ?? 0,
            subtext: hasFilters ? "Khớp điều kiện lọc hiện tại" : "Tài khoản học viên toàn hệ thống",
            tone: "blue",
          },
          {
            label: "Đang hoạt động",
            value: metrics.activeOnPage,
            subtext: `Trên trang ${data?.page ?? 1} hiện tại`,
            tone: "emerald",
          },
          {
            label: "Đang bị khóa",
            value: metrics.lockedOnPage,
            subtext: `Trên trang ${data?.page ?? 1} hiện tại`,
            tone: "red",
          },
          {
            label: "Lượt ghi danh",
            value: metrics.enrollmentsOnPage,
            subtext: "Tổng khóa học đã kích hoạt (trang này)",
            tone: "amber",
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="font-heading text-[18px] font-semibold leading-snug text-slate-900">
              Danh sách học viên
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Theo dõi hồ sơ, số khóa học đã kích hoạt và thao tác quản lý tài khoản.
            </p>
          </div>
          <AdminBadge variant="indigo">
            {(data?.totalCount ?? 0).toLocaleString("vi-VN")} học viên
          </AdminBadge>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <AdminSearchInput
            className="flex-1"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo họ tên, email hoặc số điện thoại..."
          />
          <AdminSelect
            aria-label="Lọc theo trạng thái học viên"
            className="sm:w-48"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as UserStatus | "");
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Active">Đang hoạt động</option>
            <option value="Locked">Đang bị khóa</option>
          </AdminSelect>
          {hasFilters && (
            <AdminButton type="button" variant="secondary" size="md" onClick={handleReset}>
              Đặt lại
            </AdminButton>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
            <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
              <tr>
                <th className="w-14 px-4 py-3 text-center">STT</th>
                <th className="px-4 py-3">Học viên</th>
                <th className="whitespace-nowrap px-4 py-3">Số điện thoại</th>
                <th className="whitespace-nowrap px-4 py-3 text-center">Khóa học</th>
                <th className="whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                <th className="whitespace-nowrap px-4 py-3">Ngày đăng ký</th>
                <th className="w-20 whitespace-nowrap px-4 py-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 bg-white/35 text-xs">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-4 w-6 rounded bg-slate-200/80" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-md bg-slate-200/80" />
                        <div className="space-y-1.5">
                          <div className="h-4 w-36 rounded bg-slate-200/80" />
                          <div className="h-3 w-44 rounded bg-slate-200/60" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-24 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-4 w-16 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-5 w-20 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-24 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-8 w-8 rounded bg-slate-200/70" />
                    </td>
                  </tr>
                ))
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-800">
                      Không tìm thấy tài khoản học viên
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {hasFilters
                        ? "Thử nhập từ khóa khác hoặc đặt lại bộ lọc trạng thái."
                        : "Chưa có học viên nào đăng ký tài khoản trên hệ thống."}
                    </p>
                    {hasFilters && (
                      <div className="mt-4 flex justify-center">
                        <AdminButton type="button" variant="secondary" size="sm" onClick={handleReset}>
                          Đặt lại bộ lọc
                        </AdminButton>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                data.items.map((u, idx) => {
                  const stt = (data.page - 1) * data.pageSize + idx + 1;
                  const avatarTone = AVATAR_TONES[u.userId % AVATAR_TONES.length];
                  const isActive = u.status === "Active";
                  return (
                    <tr key={u.userId} className="transition-colors hover:bg-blue-50/40">
                      <td className="px-4 py-3.5 text-center font-semibold text-slate-500 tabular-nums">
                        {stt}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-xs font-bold ${avatarTone}`}
                          >
                            {getInitials(u.fullName)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Link
                                href={`/admin/users/${u.userId}`}
                                className="truncate text-sm font-semibold text-slate-900 transition hover:text-blue-700"
                              >
                                {u.fullName}
                              </Link>
                              <span className="font-mono text-[10px] text-slate-400">#{u.userId}</span>
                            </div>
                            <p className="truncate text-xs text-slate-500">{u.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 tabular-nums">
                        {u.phoneNumber || "—"}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center font-semibold text-slate-800 tabular-nums">
                        {u.enrollmentCount} khóa học
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <AdminBadge variant={isActive ? "emerald" : "rose"} dot>
                          {isActive ? "Hoạt động" : "Bị khóa"}
                        </AdminBadge>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-500 tabular-nums">
                        {formatDateTime(u.createdAt)}
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <AdminRowActionMenu
                          ariaLabel={`Thao tác với học viên ${u.fullName}`}
                          disabled={busyId === u.userId}
                          widthClass="w-48"
                        >
                          {(close) => (
                            <div className="space-y-0.5 text-left text-xs">
                              <Link
                                href={`/admin/users/${u.userId}`}
                                role="menuitem"
                                onClick={close}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                              >
                                <span>Xem chi tiết</span>
                              </Link>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void handleOpenEdit(u.userId);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <span>Chỉnh sửa thông tin</span>
                              </button>

                              <div className="my-1 border-t border-slate-100" />

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  setToggleTarget({
                                    userId: u.userId,
                                    status: u.status,
                                    fullName: u.fullName,
                                  });
                                }}
                                className={`flex w-full items-center gap-2 rounded-md px-3 py-2 font-semibold transition ${
                                  isActive
                                    ? "text-red-600 hover:bg-red-50"
                                    : "text-emerald-700 hover:bg-emerald-50"
                                }`}
                              >
                                <span>{isActive ? "Khóa tài khoản" : "Mở khóa tài khoản"}</span>
                              </button>
                            </div>
                          )}
                        </AdminRowActionMenu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          page={data?.page ?? page}
          totalPages={Math.max(1, data?.totalPages ?? 1)}
          totalItems={data?.totalCount ?? 0}
          itemLabel="học viên"
          onPageChange={setPage}
        />
      </section>

      {/* Edit Modal */}
      <AdminModal
        open={editModal !== null}
        onClose={() => setEditModal(null)}
        title={editModal ? `Chỉnh sửa học viên #${editModal.userId}` : ""}
        subtitle={editModal?.email}
        maxWidthClass="max-w-md"
      >
        {editModal && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Họ và tên *
              </label>
              <AdminInput
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={editModal.fullName}
                onChange={(e) => setEditModal({ ...editModal, fullName: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Số điện thoại
              </label>
              <AdminInput
                type="tel"
                maxLength={20}
                value={editModal.phoneNumber}
                onChange={(e) => setEditModal({ ...editModal, phoneNumber: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Trạng thái *
              </label>
              <AdminSelect
                value={editModal.status}
                onChange={(e) =>
                  setEditModal({ ...editModal, status: e.target.value as UserStatus })
                }
              >
                <option value="Active">Hoạt động (Active)</option>
                <option value="Locked">Bị khóa (Locked)</option>
              </AdminSelect>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton type="button" variant="secondary" onClick={() => setEditModal(null)}>
                Hủy
              </AdminButton>
              <AdminButton type="submit" loading={savingEdit}>
                Lưu thay đổi
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* Lock / Unlock Confirmation Dialog */}
      <AdminConfirmDialog
        open={toggleTarget !== null}
        title={
          toggleTarget?.status === "Active"
            ? "Khóa tài khoản học viên?"
            : "Mở khóa tài khoản học viên?"
        }
        description={
          toggleTarget?.status === "Active"
            ? `Tài khoản "${toggleTarget.fullName}" sẽ bị khóa và thu hồi phiên đăng nhập ngay lập tức.`
            : toggleTarget
              ? `Khôi phục quyền đăng nhập và học tập cho tài khoản "${toggleTarget.fullName}"?`
              : ""
        }
        confirmLabel={toggleTarget?.status === "Active" ? "Khóa tài khoản" : "Mở khóa"}
        variant={toggleTarget?.status === "Active" ? "danger" : "success"}
        loading={toggleTarget !== null && busyId === toggleTarget.userId}
        onConfirm={() => void handleConfirmToggleStatus()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
