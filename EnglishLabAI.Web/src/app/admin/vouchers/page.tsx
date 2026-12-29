"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  AdminTableContainer,
  AdminTableSkeleton,
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { courseService, voucherService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminVoucherDetailResponse,
  AdminVoucherItem,
  AdminVoucherListResponse,
  UpsertVoucherRequest,
  VoucherDiscountType,
  VoucherLifecycleState,
} from "@/types";

const PAGE_SIZE = 10;

const LIFECYCLE_META: Record<
  VoucherLifecycleState,
  { label: string; variant: AdminBadgeVariant }
> = {
  Active: { label: "Đang hoạt động", variant: "emerald" },
  Scheduled: { label: "Sắp diễn ra", variant: "indigo" },
  Expired: { label: "Hết hạn", variant: "neutral" },
  Exhausted: { label: "Hết lượt", variant: "amber" },
  Disabled: { label: "Đang tắt", variant: "rose" },
};

const USAGE_STATUS_META: Record<
  string,
  { label: string; variant: AdminBadgeVariant }
> = {
  Redeemed: { label: "Đã áp dụng", variant: "emerald" },
  Reserved: { label: "Đang giữ chỗ", variant: "amber" },
  Released: { label: "Đã hoàn lượt", variant: "neutral" },
};

interface VoucherFormState {
  code: string;
  name: string;
  description: string;
  discountType: VoucherDiscountType;
  discountValue: string;
  maxDiscountAmount: string;
  minOrderAmount: string;
  applyToAllCourses: boolean;
  applicableCourseIds: number[];
  startAt: string;
  endAt: string;
  maxTotalUses: string;
  maxUsesPerUser: string;
  isActive: boolean;
  isPublic: boolean;
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalToIso(localVal: string): string | null {
  if (!localVal.trim()) return null;
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function generateRandomVoucherCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `EL-${suffix}`;
}

function createEmptyForm(): VoucherFormState {
  return {
    code: "",
    name: "",
    description: "",
    discountType: "Percentage",
    discountValue: "15",
    maxDiscountAmount: "200000",
    minOrderAmount: "0",
    applyToAllCourses: true,
    applicableCourseIds: [],
    startAt: "",
    endAt: "",
    maxTotalUses: "100",
    maxUsesPerUser: "1",
    isActive: true,
    isPublic: true,
  };
}

function toFormState(item: AdminVoucherItem, asClone = false): VoucherFormState {
  return {
    code: asClone ? `${item.code}_NEW` : item.code,
    name: asClone ? `${item.name} (Bản sao)` : item.name,
    description: item.description ?? "",
    discountType: item.discountType,
    discountValue: String(item.discountValue),
    maxDiscountAmount: item.maxDiscountAmount ? String(item.maxDiscountAmount) : "",
    minOrderAmount: String(item.minOrderAmount ?? 0),
    applyToAllCourses: item.applyToAllCourses,
    applicableCourseIds: [...item.applicableCourseIds],
    startAt: toDatetimeLocalValue(item.startAt),
    endAt: toDatetimeLocalValue(item.endAt),
    maxTotalUses: String(item.maxTotalUses ?? 0),
    maxUsesPerUser: String(item.maxUsesPerUser ?? 1),
    isActive: asClone ? true : item.isActive,
    isPublic: item.isPublic,
  };
}

function formatDiscountSummary(item: AdminVoucherItem): { main: string; sub: string } {
  if (item.discountType === "Percentage") {
    return {
      main: `Giảm ${item.discountValue}%`,
      sub: item.maxDiscountAmount
        ? `Tối đa ${formatCurrencyVnd(item.maxDiscountAmount)}`
        : "Không giới hạn mức giảm",
    };
  }
  return {
    main: `Giảm ${formatCurrencyVnd(item.discountValue)}`,
    sub:
      item.minOrderAmount > 0
        ? `Đơn từ ${formatCurrencyVnd(item.minOrderAmount)}`
        : "Mọi mức học phí",
  };
}

export default function AdminVouchersPage() {
  const toast = useAdminToast();

  const [data, setData] = useState<AdminVoucherListResponse | null>(null);
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [page, setPage] = useState(1);

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminVoucherItem | null>(null);
  const [form, setForm] = useState<VoucherFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Detail & Usage Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<AdminVoucherDetailResponse | null>(null);

  // Delete Confirm Dialog
  const [deleteTarget, setDeleteTarget] = useState<AdminVoucherItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    setError(null);
    try {
      const res = await voucherService.getAdminVouchers({
        status: statusFilter || undefined,
        courseId: courseFilter ? Number(courseFilter) : undefined,
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách voucher.").message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, courseFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadVouchers();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadVouchers, search]);

  useEffect(() => {
    let cancelled = false;
    void courseService
      .getAdminCourses()
      .then((res) => {
        if (!cancelled) setCourses(res);
      })
      .catch(() => {
        if (!cancelled) setCourses([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keyboard shortcut: Alt+N opens create voucher modal (IME-safe)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.altKey && (event.key === "n" || event.key === "N")) {
        event.preventDefault();
        setEditingItem(null);
        setForm(createEmptyForm());
        setFormError(null);
        setFormOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const vouchers = useMemo(() => data?.vouchers ?? [], [data?.vouchers]);
  const totalPages = Math.max(1, Math.ceil(vouchers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedVouchers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return vouchers.slice(start, start + PAGE_SIZE);
  }, [vouchers, safePage]);

  const hasActiveUsageOnEditing = Boolean(
    editingItem && editingItem.redeemedCount + editingItem.reservedCount > 0,
  );

  function openCreateModal() {
    setEditingItem(null);
    setForm(createEmptyForm());
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(item: AdminVoucherItem) {
    setEditingItem(item);
    setForm(toFormState(item, false));
    setFormError(null);
    setFormOpen(true);
  }

  function openCloneModal(item: AdminVoucherItem) {
    setEditingItem(null);
    setForm(toFormState(item, true));
    setFormError(null);
    setFormOpen(true);
  }

  async function openDetailModal(item: AdminVoucherItem) {
    setDetailData(null);
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const detail = await voucherService.getAdminVoucherDetail(item.voucherId);
      setDetailData(detail);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải lịch sử sử dụng voucher.").message);
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  function toggleApplicableCourse(courseId: number) {
    setForm((prev) => ({
      ...prev,
      applicableCourseIds: prev.applicableCourseIds.includes(courseId)
        ? prev.applicableCourseIds.filter((id) => id !== courseId)
        : [...prev.applicableCourseIds, courseId],
    }));
  }

  async function handleSaveForm() {
    if (savingForm) return;

    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    const discountValue = Number(form.discountValue);
    const maxDiscountAmount = form.maxDiscountAmount.trim()
      ? Number(form.maxDiscountAmount)
      : null;
    const minOrderAmount = form.minOrderAmount.trim() ? Number(form.minOrderAmount) : 0;
    const maxTotalUses = form.maxTotalUses.trim() ? Number(form.maxTotalUses) : 0;
    const maxUsesPerUser = form.maxUsesPerUser.trim() ? Number(form.maxUsesPerUser) : 1;

    if (code.length < 3 || !/^[A-Z0-9_-]+$/.test(code)) {
      setFormError("Mã voucher chỉ gồm chữ in hoa không dấu, số, '-' hoặc '_' (3–40 ký tự).");
      return;
    }
    if (name.length < 3) {
      setFormError("Vui lòng nhập tên chương trình ưu đãi (tối thiểu 3 ký tự).");
      return;
    }
    if (Number.isNaN(discountValue) || discountValue <= 0) {
      setFormError("Giá trị giảm phải lớn hơn 0.");
      return;
    }
    if (form.discountType === "Percentage" && discountValue > 100) {
      setFormError("Mức giảm theo phần trăm chỉ từ 1% đến 100%.");
      return;
    }
    if (form.discountType === "FixedAmount" && discountValue < 1000) {
      setFormError("Mức giảm số tiền cố định tối thiểu 1.000 ₫.");
      return;
    }
    if (!form.applyToAllCourses && form.applicableCourseIds.length === 0) {
      setFormError("Vui lòng chọn ít nhất 1 khóa học áp dụng hoặc bật 'Toàn bộ khóa học'.");
      return;
    }

    const payload: UpsertVoucherRequest = {
      code,
      name,
      description: form.description.trim() || null,
      discountType: form.discountType,
      discountValue,
      maxDiscountAmount:
        form.discountType === "Percentage" && maxDiscountAmount && maxDiscountAmount > 0
          ? maxDiscountAmount
          : null,
      minOrderAmount: Math.max(0, Number.isNaN(minOrderAmount) ? 0 : minOrderAmount),
      applyToAllCourses: form.applyToAllCourses,
      applicableCourseIds: form.applyToAllCourses ? [] : form.applicableCourseIds,
      startAt: fromDatetimeLocalToIso(form.startAt),
      endAt: fromDatetimeLocalToIso(form.endAt),
      maxTotalUses: Math.max(0, Number.isNaN(maxTotalUses) ? 0 : Math.floor(maxTotalUses)),
      maxUsesPerUser: Math.max(
        1,
        Math.min(100, Number.isNaN(maxUsesPerUser) ? 1 : Math.floor(maxUsesPerUser)),
      ),
      isActive: form.isActive,
      isPublic: form.isPublic,
    };

    setSavingForm(true);
    setFormError(null);
    try {
      if (editingItem) {
        await voucherService.updateAdminVoucher(editingItem.voucherId, payload);
        toast.success(`Đã cập nhật voucher ${code}.`);
      } else {
        await voucherService.createAdminVoucher(payload);
        toast.success(`Đã tạo voucher ${code} thành công.`);
      }
      setFormOpen(false);
      await loadVouchers();
    } catch (err) {
      setFormError(parseApiError(err, "Không thể lưu thông tin voucher.").message);
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleStatus(item: AdminVoucherItem) {
    if (togglingId) return;
    setTogglingId(item.voucherId);
    try {
      await voucherService.toggleAdminVoucherStatus(item.voucherId, !item.isActive);
      toast.success(
        item.isActive
          ? `Đã tạm tắt voucher ${item.code}.`
          : `Đã kích hoạt lại voucher ${item.code}.`,
      );
      await loadVouchers();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể thay đổi trạng thái voucher.").message);
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await voucherService.deleteAdminVoucher(deleteTarget.voucherId);
      toast.success(`Đã xóa voucher ${deleteTarget.code}.`);
      setDeleteTarget(null);
      await loadVouchers();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa voucher.").message);
    } finally {
      setDeleting(false);
    }
  }

  function handleResetFilters() {
    setSearch("");
    setStatusFilter("");
    setCourseFilter("");
    setPage(1);
  }

  function handleFormKeyDown(e: ReactKeyboardEvent<HTMLFormElement>) {
    if (e.nativeEvent.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void handleSaveForm();
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Header: Secondary left -> Primary rightmost */}
      <AdminPageHeader
        title="Quản lý voucher khóa học"
        description="Tạo mã giảm giá theo phần trăm hoặc số tiền cố định, giới hạn khóa học áp dụng và theo dõi lịch sử sử dụng thực tế."
        actions={
          <div className="flex items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              onClick={() => void loadVouchers()}
            >
              Làm mới
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              onClick={openCreateModal}
            >
              + Tạo voucher
            </AdminButton>
          </div>
        }
      />

      {/* 4-Column Flat KPI Strip */}
      <AdminMetricStrip
        ariaLabel="Tổng quan voucher khóa học"
        items={[
          {
            label: "Tổng số voucher",
            value: data?.totalCount ?? 0,
            subtext: "Tất cả chương trình ưu đãi",
            tone: "blue",
          },
          {
            label: "Đang hoạt động",
            value: data?.activeCount ?? 0,
            subtext: "Có thể áp dụng ngay",
            tone: "emerald",
          },
          {
            label: "Tổng lượt đã dùng",
            value: data?.totalRedeemedUses ?? 0,
            subtext: "Đơn đã thanh toán thành công",
            tone: "amber",
          },
          {
            label: "Tổng tiền đã giảm",
            value: formatCurrencyVnd(data?.totalDiscountGiven ?? 0),
            subtext: "Tính trên đơn hàng Paid",
            tone: "slate",
          },
        ]}
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Filter Bar: Search -> Selects -> Reset (left) -> Filter (right) */}
      <section className="liquid-glass rounded-lg p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="sm:col-span-2 lg:col-span-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Tìm mã hoặc tên voucher
            </label>
            <AdminSearchInput
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearch("");
                setPage(1);
              }}
              placeholder="Nhập mã code (VD: WELCOME15) hoặc tên ưu đãi..."
            />
          </div>

          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Trạng thái
            </label>
            <AdminSelect
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Active">Đang hoạt động</option>
              <option value="Scheduled">Sắp diễn ra</option>
              <option value="Exhausted">Hết lượt</option>
              <option value="Expired">Hết hạn</option>
              <option value="Disabled">Đang tắt</option>
            </AdminSelect>
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Khóa học áp dụng
            </label>
            <AdminSelect
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả khóa học</option>
              {courses.map((c) => (
                <option key={c.courseId} value={String(c.courseId)}>
                  {c.title}
                </option>
              ))}
            </AdminSelect>
          </div>

          <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-2">
            <AdminButton type="button" variant="secondary" onClick={handleResetFilters}>
              Đặt lại
            </AdminButton>
            <AdminButton type="button" variant="primary" onClick={() => void loadVouchers()}>
              Lọc
            </AdminButton>
          </div>
        </div>
      </section>

      {/* Voucher Table with Mandatory Persistent Pagination Footer */}
      {loading && !data ? (
        <AdminTableSkeleton rows={6} columns={7} />
      ) : vouchers.length === 0 ? (
        <AdminTableContainer
          footer={
            <AdminPagination
              page={1}
              totalPages={1}
              totalItems={0}
              itemLabel="voucher"
              onPageChange={setPage}
            />
          }
        >
          <AdminEmptyState
            title="Chưa có voucher phù hợp"
            description="Hãy thay đổi bộ lọc tìm kiếm hoặc tạo mã ưu đãi mới cho khóa học."
            action={
              <AdminButton type="button" variant="primary" onClick={openCreateModal}>
                + Tạo voucher đầu tiên
              </AdminButton>
            }
          />
        </AdminTableContainer>
      ) : (
        <AdminTableContainer
          footer={
            <AdminPagination
              page={safePage}
              totalPages={totalPages}
              totalItems={vouchers.length}
              itemLabel="voucher"
              onPageChange={setPage}
            />
          }
        >
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
              <tr>
                <th className="w-12 px-4 py-3 text-center">STT</th>
                <th className="px-4 py-3">Mã &amp; Chương trình</th>
                <th className="px-4 py-3">Mức giảm</th>
                <th className="px-4 py-3">Phạm vi khóa học</th>
                <th className="px-4 py-3">Lượt dùng &amp; Hiệu lực</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="w-20 px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75">
              {pagedVouchers.map((item, idx) => {
                const stt = (safePage - 1) * PAGE_SIZE + idx + 1;
                const lifeMeta = LIFECYCLE_META[item.lifecycleState] ?? LIFECYCLE_META.Active;
                const discount = formatDiscountSummary(item);
                const activeUses = item.redeemedCount + item.reservedCount;
                const canDelete = activeUses === 0;

                return (
                  <tr
                    key={item.voucherId}
                    onClick={() => void openDetailModal(item)}
                    className="cursor-pointer transition-colors hover:bg-white/65"
                  >
                    <td className="px-4 py-3.5 text-center text-xs font-semibold text-slate-600 tabular-nums">
                      {stt}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-amber-200 bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                          {item.code}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.05em] ${
                            item.isPublic
                              ? "border-blue-200 bg-blue-50 text-blue-700"
                              : "border-slate-200 bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.isPublic ? "Công khai" : "Riêng tư"}
                        </span>
                      </div>
                      <p className="mt-1 font-medium text-slate-900">{item.name}</p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                      <p className="font-semibold text-blue-700">{discount.main}</p>
                      <p className="text-xs text-slate-600">{discount.sub}</p>
                    </td>

                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {item.applyToAllCourses ? (
                        <span className="font-medium text-slate-900">Toàn bộ khóa học</span>
                      ) : (
                        <div className="max-w-[220px] space-y-0.5">
                          <p className="font-semibold text-slate-900">
                            {item.applicableCourseIds.length} khóa học chỉ định
                          </p>
                          <p
                            className="truncate text-slate-600"
                            title={item.applicableCourseTitles.join(", ")}
                          >
                            {item.applicableCourseTitles.join(", ")}
                          </p>
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {item.redeemedCount}
                        {item.maxTotalUses > 0 ? ` / ${item.maxTotalUses}` : " / KGH"} lượt
                        {item.reservedCount > 0 && (
                          <span className="ml-1 font-normal text-amber-700">
                            (+{item.reservedCount} giữ chỗ)
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-slate-600">
                        {item.endAt ? `Hạn: ${formatDateTime(item.endAt)}` : "Không giới hạn hạn"}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <AdminBadge variant={lifeMeta.variant} dot>
                        {lifeMeta.label}
                      </AdminBadge>
                    </td>

                    <td
                      className="px-4 py-3.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AdminRowActionMenu
                        ariaLabel={`Thao tác voucher ${item.code}`}
                        widthClass="w-56"
                      >
                        {(close) => (
                          <div className="space-y-0.5 text-xs">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                void openDetailModal(item);
                              }}
                              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              Xem lịch sử sử dụng
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                openEditModal(item);
                              }}
                              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              Chỉnh sửa
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                openCloneModal(item);
                              }}
                              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700"
                            >
                              Nhân bản voucher
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={togglingId === item.voucherId}
                              onClick={() => {
                                close();
                                void handleToggleStatus(item);
                              }}
                              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-medium text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                            >
                              {item.isActive ? "Tạm tắt voucher" : "Kích hoạt lại"}
                            </button>
                            <div className="my-1 border-t border-slate-200/80" />
                            <button
                              type="button"
                              role="menuitem"
                              disabled={!canDelete}
                              onClick={() => {
                                close();
                                setDeleteTarget(item);
                              }}
                              className="flex w-full items-center rounded-md px-2.5 py-2 text-left font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
                            >
                              {canDelete ? "Xóa voucher" : "Không thể xóa (đã dùng)"}
                            </button>
                          </div>
                        )}
                      </AdminRowActionMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </AdminTableContainer>
      )}

      {/* Create / Edit Voucher Modal */}
      <AdminModal
        open={formOpen}
        onClose={() => !savingForm && setFormOpen(false)}
        title={editingItem ? `Chỉnh sửa voucher ${editingItem.code}` : "Tạo mã voucher mới"}
        subtitle={
          hasActiveUsageOnEditing
            ? "Voucher đã có đơn hàng áp dụng nên mã code và mức giảm được khóa để bảo toàn đối soát."
            : "Thiết lập điều kiện giảm giá, phạm vi khóa học và giới hạn lượt dùng. Nhấn Ctrl+Enter để lưu."
        }
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingForm}
              onClick={() => setFormOpen(false)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              loading={savingForm}
              onClick={() => void handleSaveForm()}
            >
              {editingItem ? "Lưu thay đổi" : "Tạo voucher"}
            </AdminButton>
          </div>
        }
      >
        <form onKeyDown={handleFormKeyDown} className="space-y-4">
          {formError && (
            <AlertMessage variant="error" message={formError} onClose={() => setFormError(null)} />
          )}

          {/* Row 1: Code + Name */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mã voucher *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  disabled={hasActiveUsageOnEditing}
                  value={form.code}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                    }))
                  }
                  placeholder="VD: IELTS20"
                  className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 font-mono text-sm font-semibold text-slate-900 uppercase focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-100 disabled:text-slate-500"
                />
                {!hasActiveUsageOnEditing && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, code: generateRandomVoucherCode() }))
                    }
                    className="inline-flex h-10 shrink-0 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Sinh mã
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-7">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tên chương trình ưu đãi *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="VD: Ưu đãi khai giảng tháng 12"
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          {/* Row 2: Discount Type + Value + Max Discount */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Kiểu giảm giá *
              </label>
              <AdminSelect
                disabled={hasActiveUsageOnEditing}
                value={form.discountType}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    discountType: e.target.value as VoucherDiscountType,
                  }))
                }
              >
                <option value="Percentage">Theo phần trăm (%)</option>
                <option value="FixedAmount">Số tiền cố định (₫)</option>
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {form.discountType === "Percentage" ? "Phần trăm giảm (1–100) *" : "Số tiền giảm (₫) *"}
              </label>
              <input
                type="number"
                disabled={hasActiveUsageOnEditing}
                min={form.discountType === "Percentage" ? 1 : 1000}
                max={form.discountType === "Percentage" ? 100 : 100000000}
                value={form.discountValue}
                onChange={(e) => setForm((prev) => ({ ...prev, discountValue: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Giảm tối đa (₫)
              </label>
              <input
                type="number"
                disabled={hasActiveUsageOnEditing || form.discountType !== "Percentage"}
                min={0}
                placeholder={form.discountType === "Percentage" ? "Không giới hạn" : "Chỉ dùng cho %"}
                value={form.discountType === "Percentage" ? form.maxDiscountAmount : ""}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, maxDiscountAmount: e.target.value }))
                }
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          {/* Row 3: Min Order + Max Total Uses + Max Uses Per User */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Học phí tối thiểu (₫)
              </label>
              <input
                type="number"
                min={0}
                value={form.minOrderAmount}
                onChange={(e) => setForm((prev) => ({ ...prev, minOrderAmount: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tổng lượt tối đa (0 = KGH)
              </label>
              <input
                type="number"
                min={0}
                value={form.maxTotalUses}
                onChange={(e) => setForm((prev) => ({ ...prev, maxTotalUses: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tối đa mỗi học viên
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.maxUsesPerUser}
                onChange={(e) => setForm((prev) => ({ ...prev, maxUsesPerUser: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          {/* Row 4: Start / End Dates */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Bắt đầu hiệu lực (để trống = ngay lập tức)
              </label>
              <input
                type="datetime-local"
                value={form.startAt}
                onChange={(e) => setForm((prev) => ({ ...prev, startAt: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Hết hạn vào (để trống = không giới hạn)
              </label>
              <input
                type="datetime-local"
                value={form.endAt}
                onChange={(e) => setForm((prev) => ({ ...prev, endAt: e.target.value }))}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          {/* Row 5: Course Scope */}
          <div className="space-y-2.5 border-t border-slate-200/80 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Phạm vi khóa học áp dụng</span>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={form.applyToAllCourses}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, applyToAllCourses: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Áp dụng toàn bộ khóa học trả phí
              </label>
            </div>

            {!form.applyToAllCourses && (
              <div className="max-h-40 divide-y divide-slate-200/70 overflow-y-auto rounded-md border border-slate-200 bg-slate-50/70">
                {courses.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-slate-500">Chưa có khóa học nào.</p>
                ) : (
                  courses.map((course) => {
                    const checked = form.applicableCourseIds.includes(course.courseId);
                    return (
                      <label
                        key={course.courseId}
                        className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-white"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleApplicableCourse(course.courseId)}
                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                          />
                          <span className="truncate font-medium text-slate-800">{course.title}</span>
                        </span>
                        <span className="shrink-0 font-semibold text-slate-600 tabular-nums">
                          {formatCurrencyVnd(course.price)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Row 6: Description & Visibility/Status Toggles */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Mô tả ngắn (hiển thị cho học viên nếu công khai)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="VD: Áp dụng cho học viên đăng ký khóa IELTS trong tháng này."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={form.isPublic}
                onChange={(e) => setForm((prev) => ({ ...prev, isPublic: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              Hiển thị công khai (gợi ý 1 chạm cho học viên)
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              Kích hoạt ngay
            </label>
          </div>
        </form>
      </AdminModal>

      {/* Voucher Detail & Usage History Modal */}
      <AdminModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          detailData
            ? `Chi tiết & Lịch sử sử dụng — ${detailData.voucher.code}`
            : "Chi tiết voucher"
        }
        subtitle={detailData?.voucher.name ?? "Đang tải dữ liệu sử dụng..."}
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex justify-end gap-2">
            {detailData && (
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => {
                  setDetailOpen(false);
                  openEditModal(detailData.voucher);
                }}
              >
                Chỉnh sửa
              </AdminButton>
            )}
            <AdminButton type="button" variant="primary" onClick={() => setDetailOpen(false)}>
              Đóng
            </AdminButton>
          </div>
        }
      >
        {detailLoading ? (
          <div className="space-y-3 py-6">
            <div className="h-16 animate-pulse rounded-md bg-slate-200/70" />
            <div className="h-32 animate-pulse rounded-md bg-slate-200/60" />
          </div>
        ) : detailData ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 border-b border-slate-200/80 pb-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500">Đã áp dụng (Paid)</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-emerald-600 tabular-nums">
                  {detailData.voucher.redeemedCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Đang giữ chỗ</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-amber-700 tabular-nums">
                  {detailData.voucher.reservedCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Giới hạn tổng</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-slate-900 tabular-nums">
                  {detailData.voucher.maxTotalUses > 0 ? detailData.voucher.maxTotalUses : "KGH"}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tổng tiền đã giảm</p>
                <p className="mt-0.5 font-heading text-lg font-bold text-blue-700 tabular-nums">
                  {formatCurrencyVnd(detailData.voucher.totalDiscountGiven)}
                </p>
              </div>
            </div>

            {detailData.usages.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-600">
                Chưa có đơn hàng nào sử dụng mã voucher này.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                  <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Mã đơn</th>
                      <th className="px-3 py-2.5">Học viên</th>
                      <th className="px-3 py-2.5">Khóa học</th>
                      <th className="px-3 py-2.5 text-right">Giảm giá</th>
                      <th className="px-3 py-2.5 text-right">Thực thu</th>
                      <th className="px-3 py-2.5">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {detailData.usages.map((u) => {
                      const uMeta = USAGE_STATUS_META[u.status] ?? USAGE_STATUS_META.Reserved;
                      return (
                        <tr key={u.usageId}>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-slate-900">
                            {u.orderCode}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-slate-900">{u.studentName}</p>
                            <p className="text-[11px] text-slate-500">{u.studentEmail}</p>
                          </td>
                          <td className="max-w-[180px] truncate px-3 py-2.5 text-slate-700" title={u.courseTitle}>
                            {u.courseTitle}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                            −{formatCurrencyVnd(u.discountAmount)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                            {formatCurrencyVnd(u.finalAmount)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <AdminBadge variant={uMeta.variant}>{uMeta.label}</AdminBadge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </AdminModal>

      {/* Delete Confirm Dialog */}
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Xóa voucher ${deleteTarget?.code ?? ""}?`}
        description="Thao tác này sẽ xóa vĩnh viễn mã voucher chưa sử dụng khỏi hệ thống và không thể hoàn tác."
        confirmLabel="Xóa voucher"
        cancelLabel="Hủy"
        variant="danger"
        loading={deleting}
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
