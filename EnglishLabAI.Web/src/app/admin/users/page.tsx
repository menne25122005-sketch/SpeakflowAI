"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { formatDateTime, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type {
  AdminUserDetailResponse,
  AdminUserListResponse,
  UserStatus,
} from "@/types";

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminUserListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    message: string;
    details?: string[];
  } | null>(null);

  const [detailUser, setDetailUser] = useState<AdminUserDetailResponse | null>(null);
  const [editModal, setEditModal] = useState<{
    userId: number;
    email: string;
    fullName: string;
    phoneNumber: string;
    status: UserStatus;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadUsers = useCallback(
    async (qSearch: string, qStatus: UserStatus | "", qPage: number) => {
      setLoading(true);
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
        setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadUsers(search, statusFilter, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    void loadUsers(search, statusFilter, 1);
  }

  function handleReset() {
    setSearch("");
    setStatusFilter("");
    setPage(1);
    void loadUsers("", "", 1);
  }

  async function handleViewDetail(userId: number) {
    setFeedback(null);
    try {
      const detail = await adminService.getUserDetail(userId);
      setDetailUser(detail);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải chi tiết học viên.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    }
  }

  async function handleOpenEdit(userId: number) {
    setFeedback(null);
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
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editModal) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      await adminService.updateUser(editModal.userId, {
        fullName: editModal.fullName.trim(),
        phoneNumber: editModal.phoneNumber.trim() || null,
        status: editModal.status,
      });
      setFeedback({ variant: "success", message: "Đã cập nhật thông tin tài khoản học viên." });
      setEditModal(null);
      await loadUsers(search, statusFilter, page);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể cập nhật tài khoản học viên.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleStatus(userId: number, currentStatus: UserStatus, fullName: string) {
    const actionLabel = currentStatus === "Active" ? "khóa" : "mở khóa";
    if (!window.confirm(`Xác nhận ${actionLabel} tài khoản học viên "${fullName}"?`)) {
      return;
    }

    setBusyId(userId);
    setFeedback(null);
    try {
      const updated = await adminService.toggleUserStatus(userId);
      setFeedback({
        variant: "success",
        message:
          updated.status === "Locked"
            ? `Đã khóa tài khoản "${fullName}" (phiên đăng nhập hiện tại bị thu hồi ngay lập tức).`
            : `Đã mở khóa tài khoản "${fullName}".`,
      });
      await loadUsers(search, statusFilter, page);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể đổi trạng thái tài khoản.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quản lý tài khoản học viên</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tìm kiếm, xem chi tiết, chỉnh sửa thông tin và khóa/mở khóa tài khoản học viên.
        </p>
      </div>

      {feedback && (
        <AlertMessage
          variant={feedback.variant}
          message={feedback.message}
          details={feedback.details}
          onClose={() => setFeedback(null)}
        />
      )}

      {/* Filter Bar */}
      <form
        onSubmit={handleFilterSubmit}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs md:grid-cols-12"
      >
        <div className="md:col-span-6">
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Tìm theo họ tên, email hoặc số điện thoại
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập từ khóa..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <div className="md:col-span-3">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Trạng thái</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as UserStatus | "")}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">Tất cả</option>
            <option value="Active">Đang hoạt động (Active)</option>
            <option value="Locked">Đang bị khóa (Locked)</option>
          </select>
        </div>
        <div className="flex items-end gap-2 md:col-span-3">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
          >
            Lọc
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Đặt lại
          </button>
        </div>
      </form>

      {/* Users Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Học viên</th>
                <th className="px-4 py-3">Số điện thoại</th>
                <th className="px-4 py-3 text-center">Khóa học</th>
                <th className="px-4 py-3 text-center">Đơn hàng</th>
                <th className="px-4 py-3 text-center">Trạng thái</th>
                <th className="px-4 py-3">Ngày tạo</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Đang tải danh sách học viên...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Không tìm thấy tài khoản học viên nào phù hợp.
                  </td>
                </tr>
              ) : (
                data.items.map((u) => (
                  <tr key={u.userId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500">#{u.userId}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{u.phoneNumber || "—"}</td>
                    <td className="px-4 py-3 text-center font-medium text-slate-800">
                      {u.enrollmentCount}
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-slate-800">
                      {u.orderCount}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.status === "Active"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {u.status === "Active" ? "Hoạt động" : "Bị khóa"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDetail(u.userId)}
                          className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(u.userId)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.userId}
                          onClick={() => handleToggleStatus(u.userId, u.status, u.fullName)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                            u.status === "Active"
                              ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {u.status === "Active" ? "Khóa" : "Mở khóa"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Trang {data.page} / {data.totalPages} (Tổng {data.totalCount} học viên)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
              >
                ← Trước
              </button>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
              >
                Sau →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {detailUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{detailUser.fullName}</h2>
                <p className="text-xs text-slate-500">{detailUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                className="text-sm text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Số điện thoại</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {detailUser.phoneNumber || "—"}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Trạng thái</dt>
                <dd className="mt-1 font-semibold text-slate-900">{detailUser.status}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Khóa học đang hoạt động</dt>
                <dd className="mt-1 text-base font-bold text-indigo-700">
                  {detailUser.activeEnrollmentsCount}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Tổng đơn hàng</dt>
                <dd className="mt-1 text-base font-bold text-slate-900">
                  {detailUser.totalOrdersCount}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Lượt thi đã nộp</dt>
                <dd className="mt-1 text-base font-bold text-slate-900">
                  {detailUser.completedAttemptsCount}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-slate-500">Chứng chỉ hợp lệ</dt>
                <dd className="mt-1 text-base font-bold text-emerald-700">
                  {detailUser.certificatesCount}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-1 text-xs text-slate-500">
              <p>Ngày tạo: {formatDateTime(detailUser.createdAt)}</p>
              <p>Cập nhật gần nhất: {formatDateTime(detailUser.updatedAt)}</p>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Chỉnh sửa học viên #{editModal.userId}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{editModal.email}</p>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={editModal.fullName}
                  onChange={(e) => setEditModal({ ...editModal, fullName: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  maxLength={20}
                  value={editModal.phoneNumber}
                  onChange={(e) => setEditModal({ ...editModal, phoneNumber: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Trạng thái *
                </label>
                <select
                  value={editModal.status}
                  onChange={(e) =>
                    setEditModal({ ...editModal, status: e.target.value as UserStatus })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="Active">Hoạt động (Active)</option>
                  <option value="Locked">Bị khóa (Locked)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
