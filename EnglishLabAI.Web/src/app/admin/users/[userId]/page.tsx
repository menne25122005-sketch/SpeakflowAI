"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminInput,
  AdminModal,
  AdminSelect,
  AdminTableContainer,
  AdminTableSkeleton,
  IconAward,
  IconBookOpen,
  IconExternalLink,
  IconOrders,
  IconQuiz,
  IconUser,
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminUserDetailResponse, UserStatus } from "@/types";

type DetailTab = "profile" | "courses" | "orders" | "results";

function getInitials(name: string): string {
  return (name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function getAccessStatusBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Active":
      return { label: "Đang hiệu lực (Active)", variant: "emerald" };
    case "Revoked":
      return { label: "Đã thu hồi (Revoked)", variant: "rose" };
    case "Expired":
      return { label: "Hết hạn (Expired)", variant: "amber" };
    default:
      return { label: status, variant: "neutral" };
  }
}

function getPaymentStatusBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Paid":
      return { label: "Đã thanh toán", variant: "emerald" };
    case "Pending":
      return { label: "Chờ thanh toán", variant: "amber" };
    case "Failed":
      return { label: "Thất bại", variant: "rose" };
    case "Cancelled":
      return { label: "Đã hủy", variant: "neutral" };
    default:
      return { label: status, variant: "neutral" };
  }
}

export default function AdminUserDetailPage() {
  const params = useParams<{ userId: string }>();
  const toast = useAdminToast();
  const userId = Number(params?.userId);
  const invalidId = !userId || Number.isNaN(userId);

  const [activeTab, setActiveTab] = useState<DetailTab>("profile");
  const [detail, setDetail] = useState<AdminUserDetailResponse | null>(null);
  const [loading, setLoading] = useState(!invalidId);
  const [error, setError] = useState<string | null>(
    invalidId ? "Mã tài khoản học viên không hợp lệ." : null,
  );

  // Edit Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editFullName, setEditFullName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editStatus, setEditStatus] = useState<UserStatus>("Active");
  const [savingEdit, setSavingEdit] = useState(false);

  // Toggle status dialog
  const [toggleConfirmOpen, setToggleConfirmOpen] = useState(false);
  const [toggling, setToggling] = useState(false);

  const loadDetail = useCallback(async () => {
    if (invalidId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminService.getUserDetail(userId);
      setDetail(data);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải hồ sơ chi tiết học viên.").message);
    } finally {
      setLoading(false);
    }
  }, [invalidId, userId]);

  useEffect(() => {
    if (invalidId) return;
    const timer = window.setTimeout(() => {
      void loadDetail();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [invalidId, loadDetail]);

  function openEditModal() {
    if (!detail) return;
    setEditFullName(detail.fullName);
    setEditPhone(detail.phoneNumber ?? "");
    setEditStatus(detail.status);
    setEditOpen(true);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSavingEdit(true);
    try {
      const updated = await adminService.updateUser(detail.userId, {
        fullName: editFullName.trim(),
        phoneNumber: editPhone.trim() || null,
        status: editStatus,
      });
      setDetail(updated);
      setEditOpen(false);
      toast.success(`Đã cập nhật thông tin học viên "${updated.fullName}".`);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật tài khoản học viên.").message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmToggle() {
    if (!detail) return;
    setToggling(true);
    try {
      const updated = await adminService.toggleUserStatus(detail.userId);
      setDetail(updated);
      setToggleConfirmOpen(false);
      toast.success(
        updated.status === "Locked"
          ? `Đã khóa tài khoản "${updated.fullName}".`
          : `Đã mở khóa tài khoản "${updated.fullName}".`,
      );
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đổi trạng thái tài khoản.").message);
    } finally {
      setToggling(false);
    }
  }

  if (loading && !detail) {
    return <AdminTableSkeleton rows={5} columns={5} />;
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <AlertMessage variant="error" message={error ?? "Không tìm thấy học viên."} />
        <Link
          href="/admin/users"
          className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Quay lại danh sách học viên
        </Link>
      </div>
    );
  }

  const isActive = detail.status === "Active";
  const enrollments = detail.enrollments ?? [];
  const orders = detail.orders ?? [];
  const quizResults = detail.quizResults ?? [];
  const certificates = detail.certificates ?? [];

  const tabs: { key: DetailTab; label: string; count?: number }[] = [
    { key: "profile", label: "Thông tin cá nhân" },
    { key: "courses", label: "Khóa học", count: enrollments.length },
    { key: "orders", label: "Lịch sử đơn hàng", count: orders.length },
    { key: "results", label: "Kết quả học tập", count: quizResults.length + certificates.length },
  ];

  return (
    <div className="space-y-6">
      {/* Top Profile Header Card */}
      <AdminCard className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {detail.avatarUrl ? (
              <img
                src={detail.avatarUrl}
                alt={detail.fullName}
                className="h-16 w-16 shrink-0 rounded-2xl border border-slate-200 object-cover"
              />
            ) : (
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-indigo-200 bg-indigo-50 text-xl font-bold text-indigo-700">
                {getInitials(detail.fullName)}
              </span>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  {detail.fullName}
                </h1>
                <AdminBadge variant={isActive ? "emerald" : "rose"} dot>
                  {isActive ? "Active · Hoạt động" : "Locked · Bị khóa"}
                </AdminBadge>
              </div>
              <p className="text-sm text-slate-500">{detail.email}</p>
              <p className="text-xs text-slate-400">
                Mã học viên: <span className="font-mono font-semibold text-slate-600">#{detail.userId}</span>
                {detail.phoneNumber ? ` · SĐT: ${detail.phoneNumber}` : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AdminButton type="button" variant="secondary" size="sm" onClick={openEditModal}>
              Chỉnh sửa thông tin
            </AdminButton>
            <AdminButton
              type="button"
              variant={isActive ? "dangerSoft" : "success"}
              size="sm"
              onClick={() => setToggleConfirmOpen(true)}
            >
              {isActive ? "Khóa tài khoản" : "Mở khóa tài khoản"}
            </AdminButton>
            <Link
              href="/admin/users"
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              ← Danh sách
            </Link>
          </div>
        </div>

        {/* 4 Tabs Navigation */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {tabs.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                  selected
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700 shadow-2xs"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      selected
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </AdminCard>

      {/* ==================== TAB 1: THÔNG TIN CÁ NHÂN ==================== */}
      {activeTab === "profile" && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Khóa học đang hiệu lực</p>
              <p className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">
                {detail.activeEnrollmentsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Tổng đơn hàng</p>
              <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                {detail.totalOrdersCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Lượt thi đã nộp</p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
                {detail.completedAttemptsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Chứng chỉ hợp lệ</p>
              <p className="mt-1.5 text-2xl font-bold text-violet-700 tabular-nums">
                {detail.certificatesCount}
              </p>
            </div>
          </div>

          <AdminCard className="overflow-hidden">
            <AdminCardHeader
              title="Thông tin cá nhân"
              subtitle="Thông tin định danh, liên hệ và trạng thái tài khoản học viên."
              action={
                <AdminButton type="button" variant="secondary" size="xs" onClick={openEditModal}>
                  Cập nhật thông tin
                </AdminButton>
              }
            />
            <dl className="grid gap-4 p-6 text-sm sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Họ và tên</dt>
                <dd className="mt-1 font-semibold text-slate-900">{detail.fullName}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="mt-1 font-semibold text-slate-900">{detail.email}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Số điện thoại</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {detail.phoneNumber || "Chưa cập nhật"}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Trạng thái tài khoản</dt>
                <dd className="mt-1.5">
                  <AdminBadge variant={isActive ? "emerald" : "rose"} dot>
                    {isActive ? "Đang hoạt động (Active)" : "Đang bị khóa (Locked)"}
                  </AdminBadge>
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Ngày đăng ký</dt>
                <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                  {formatDateTime(detail.createdAt)}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <dt className="text-xs font-medium text-slate-500">Ngày cập nhật gần nhất</dt>
                <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                  {detail.updatedAt ? formatDateTime(detail.updatedAt) : "Chưa có cập nhật"}
                </dd>
              </div>
            </dl>
          </AdminCard>
        </div>
      )}

      {/* ==================== TAB 2: KHÓA HỌC ==================== */}
      {activeTab === "courses" && (
        <AdminCard className="overflow-hidden">
          <AdminCardHeader
            title="Khóa học đã đăng ký"
            subtitle="Theo dõi ngày kích hoạt, tiến độ hoàn thành bài học và trạng thái quyền truy cập."
          />

          {enrollments.length === 0 ? (
            <div className="p-6">
              <AdminEmptyState
                icon={<IconBookOpen className="h-6 w-6" />}
                title="Học viên chưa đăng ký khóa học nào"
                description="Khi học viên mua hoặc kích hoạt khóa học miễn phí, danh sách sẽ hiển thị tại đây."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-12 px-4 py-3.5 text-center">STT</th>
                    <th className="px-4 py-3.5">Khóa học đã đăng ký</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Ngày kích hoạt</th>
                    <th className="min-w-[220px] px-4 py-3.5">Tiến độ hoàn thành</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-center">
                      Trạng thái quyền truy cập
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((item, idx) => {
                    const access = getAccessStatusBadge(item.accessStatus);
                    return (
                      <tr key={item.enrollmentId} className="hover:bg-slate-50/80">
                        <td className="px-4 py-4 text-center font-semibold text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-4">
                          <Link
                            href={`/admin/courses/${item.courseId}/content`}
                            className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {item.courseTitle}
                          </Link>
                          <div className="mt-1">
                            <AdminBadge variant="indigo">{item.courseLevel}</AdminBadge>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-slate-600 tabular-nums">
                          {formatDateTime(item.activatedAt)}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-900 tabular-nums">
                              {item.progressPercent}%
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              {item.completedLessons}/{item.totalLessons} bài
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${
                                item.progressPercent >= 100 ? "bg-emerald-500" : "bg-indigo-600"
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, item.progressPercent))}%` }}
                            />
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-center">
                          <AdminBadge variant={access.variant} dot>
                            {access.label}
                          </AdminBadge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      {/* ==================== TAB 3: LỊCH SỬ ĐƠN HÀNG ==================== */}
      {activeTab === "orders" && (
        <AdminCard className="overflow-hidden">
          <AdminCardHeader
            title="Lịch sử đơn hàng"
            subtitle="Danh sách đơn đặt mua khóa học, số tiền, trạng thái thanh toán và ngày giao dịch."
          />

          {orders.length === 0 ? (
            <div className="p-6">
              <AdminEmptyState
                icon={<IconOrders className="h-6 w-6" />}
                title="Chưa có đơn hàng nào"
                description="Học viên này chưa phát sinh giao dịch đặt mua khóa học nào trên hệ thống."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-12 px-4 py-3.5 text-center">STT</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Mã đơn hàng</th>
                    <th className="px-4 py-3.5">Khóa học đã mua</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-right">Số tiền</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">
                      Trạng thái thanh toán
                    </th>
                    <th className="whitespace-nowrap px-5 py-3.5">Ngày giao dịch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order, idx) => {
                    const payment = getPaymentStatusBadge(order.paymentStatus);
                    return (
                      <tr key={order.orderId} className="hover:bg-slate-50/80">
                        <td className="px-4 py-4 text-center font-semibold text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 font-mono font-bold text-slate-900">
                          {order.orderCode}
                        </td>
                        <td className="px-4 py-4 font-medium text-slate-800">
                          {order.courseTitle}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-right font-bold text-slate-900 tabular-nums">
                          {formatCurrencyVnd(order.totalAmount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-center">
                          <AdminBadge variant={payment.variant} dot>
                            {payment.label}
                          </AdminBadge>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-slate-600 tabular-nums">
                          {formatDateTime(order.transactionDate)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      {/* ==================== TAB 4: KẾT QUẢ HỌC TẬP ==================== */}
      {activeTab === "results" && (
        <div className="space-y-6">
          {/* 4A. Quiz Attempts Summary */}
          <AdminTableContainer>
            <AdminCardHeader
              title="Bài kiểm tra đã làm"
              subtitle="Tổng hợp điểm số cao nhất, số lần làm bài và trạng thái đạt/không đạt theo từng đề thi."
            />
            {quizResults.length === 0 ? (
              <div className="p-6">
                <AdminEmptyState
                  icon={<IconQuiz className="h-6 w-6" />}
                  title="Chưa có lượt làm bài kiểm tra nào"
                  description="Học viên này chưa nộp bài kiểm tra trắc nghiệm nào trên hệ thống."
                />
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-12 px-4 py-3.5 text-center">STT</th>
                    <th className="px-4 py-3.5">Bài kiểm tra đã làm</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-right">Điểm số</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Số lần làm bài</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-center">
                      Trạng thái đạt / không đạt
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quizResults.map((q, idx) => (
                    <tr key={q.quizId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-4 text-center font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-sm font-semibold text-slate-900">{q.quizTitle}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {q.courseTitle}
                          {q.lastSubmittedAt
                            ? ` · Nộp gần nhất: ${formatDateTime(q.lastSubmittedAt)}`
                            : ""}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">
                        <p className="text-sm font-bold text-slate-900">
                          {q.bestScorePercent}%
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {q.bestScore}/{q.maxScore} điểm (Đạt ≥ {q.passScorePercent}%)
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-center font-semibold text-slate-800 tabular-nums">
                        {q.attemptCount} lần
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-center">
                        <AdminBadge variant={q.isPassed ? "emerald" : "rose"} dot>
                          {q.isPassed ? "Đạt" : "Không đạt"}
                        </AdminBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminTableContainer>

          {/* 4B. Issued Certificates */}
          <AdminTableContainer>
            <AdminCardHeader
              title="Chứng chỉ đã được cấp"
              subtitle="Danh sách chứng chỉ hoàn thành khóa học đã cấp cho học viên này."
            />
            {certificates.length === 0 ? (
              <div className="p-6">
                <AdminEmptyState
                  icon={<IconAward className="h-6 w-6" />}
                  title="Chưa có chứng chỉ nào được cấp"
                  description="Chứng chỉ sẽ xuất hiện khi học viên hoàn thành khóa học và đạt yêu cầu bài kiểm tra."
                />
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="w-12 px-4 py-3.5 text-center">STT</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Mã chứng chỉ</th>
                    <th className="px-4 py-3.5">Khóa học</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Ngày cấp</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Trạng thái</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-right">Bản in</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {certificates.map((cert, idx) => (
                    <tr key={cert.certificateId} className="hover:bg-slate-50/80">
                      <td className="px-4 py-4 text-center font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 font-mono font-bold text-indigo-700">
                        {cert.certificateCode}
                      </td>
                      <td className="px-4 py-4 font-medium text-slate-900">{cert.courseTitle}</td>
                      <td className="whitespace-nowrap px-4 py-4 text-slate-600 tabular-nums">
                        {formatDateTime(cert.issuedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-center">
                        <AdminBadge variant={cert.status === "Valid" ? "emerald" : "rose"} dot>
                          {cert.status === "Valid" ? "Hợp lệ" : "Đã thu hồi"}
                        </AdminBadge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <Link
                          href={`/certificates/${cert.certificateCode}`}
                          target="_blank"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                        >
                          <IconExternalLink className="h-3 w-3" />
                          <span>Xem chứng chỉ</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminTableContainer>
        </div>
      )}

      {/* Edit Student Modal */}
      <AdminModal
        open={editOpen}
        onClose={() => {
          if (!savingEdit) setEditOpen(false);
        }}
        title="Chỉnh sửa tài khoản học viên"
        subtitle={detail.email}
        maxWidthClass="max-w-lg"
      >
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
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Số điện thoại
            </label>
            <AdminInput
              type="tel"
              maxLength={20}
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Trạng thái tài khoản *
            </label>
            <AdminSelect
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as UserStatus)}
            >
              <option value="Active">Hoạt động (Active)</option>
              <option value="Locked">Khóa tài khoản (Locked)</option>
            </AdminSelect>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingEdit}
              onClick={() => setEditOpen(false)}
            >
              Hủy
            </AdminButton>
            <AdminButton type="submit" variant="primary" loading={savingEdit}>
              <IconUser className="h-4 w-4" />
              <span>Lưu thay đổi</span>
            </AdminButton>
          </div>
        </form>
      </AdminModal>

      {/* Lock/Unlock Confirm Dialog */}
      <AdminConfirmDialog
        open={toggleConfirmOpen}
        title={isActive ? "Khóa tài khoản học viên?" : "Mở khóa tài khoản học viên?"}
        description={
          isActive
            ? `Tài khoản "${detail.fullName}" sẽ bị khóa ngay lập tức và mọi phiên đăng nhập hiện tại sẽ bị thu hồi.`
            : `Khôi phục quyền đăng nhập và học tập cho tài khoản "${detail.fullName}".`
        }
        confirmLabel={isActive ? "Khóa tài khoản" : "Mở khóa"}
        variant={isActive ? "danger" : "success"}
        loading={toggling}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => {
          if (!toggling) setToggleConfirmOpen(false);
        }}
      />
    </div>
  );
}
