"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminInput,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  IconPlus,
  useAdminToast,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { categoryService } from "@/services";
import type {
  AdminCategoryListResponse,
  CategoryDetailItemResponse,
  CategoryItemResponse,
} from "@/types";

const CATEGORY_PAGE_SIZE = 8;
const DETAIL_PAGE_SIZE = 8;

type StatusFilter = "" | "active" | "inactive";

interface CategoryFormState {
  code: string;
  name: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

interface DetailFormState {
  code: string;
  name: string;
  value: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

type ConfirmDeleteTarget =
  | { type: "category"; item: CategoryItemResponse }
  | { type: "detail"; item: CategoryDetailItemResponse };

function normalizeCodePreview(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, "_")
    .toUpperCase();
}

function parseStatusFilter(value: StatusFilter): boolean | undefined {
  if (value === "active") return true;
  if (value === "inactive") return false;
  return undefined;
}

export default function AdminCategoriesPage() {
  const toast = useAdminToast();

  // Master (Categories) state
  const [catSearch, setCatSearch] = useState("");
  const [catStatus, setCatStatus] = useState<StatusFilter>("");
  const [catPage, setCatPage] = useState(1);
  const [summary, setSummary] = useState<AdminCategoryListResponse | null>(null);
  const [categories, setCategories] = useState<CategoryItemResponse[]>([]);
  const [catLoading, setCatLoading] = useState(true);
  const [catError, setCatError] = useState<{ message: string; details?: string[] } | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);

  // Detail (CategoryDetails) state
  const [detailSearch, setDetailSearch] = useState("");
  const [detailStatus, setDetailStatus] = useState<StatusFilter>("");
  const [detailPage, setDetailPage] = useState(1);
  const [details, setDetails] = useState<CategoryDetailItemResponse[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<{ message: string; details?: string[] } | null>(
    null,
  );

  // Action busy state
  const [busyCategoryId, setBusyCategoryId] = useState<number | null>(null);
  const [busyDetailId, setBusyDetailId] = useState<number | null>(null);

  // Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItemResponse | null>(null);
  const [catForm, setCatForm] = useState<CategoryFormState>({
    code: "",
    name: "",
    description: "",
    sortOrder: "1",
    isActive: true,
  });
  const [catFormErrors, setCatFormErrors] = useState<{ code?: string; name?: string }>({});
  const [catModalError, setCatModalError] = useState<{
    message: string;
    details?: string[];
  } | null>(null);
  const [catSubmitting, setCatSubmitting] = useState(false);

  // Detail Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [editingDetail, setEditingDetail] = useState<CategoryDetailItemResponse | null>(null);
  const [detailForm, setDetailForm] = useState<DetailFormState>({
    code: "",
    name: "",
    value: "",
    description: "",
    sortOrder: "1",
    isActive: true,
  });
  const [detailFormErrors, setDetailFormErrors] = useState<{ code?: string; name?: string }>({});
  const [detailModalError, setDetailModalError] = useState<{
    message: string;
    details?: string[];
  } | null>(null);
  const [detailSubmitting, setDetailSubmitting] = useState(false);

  // Delete Confirmation
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Refs for focus restoration & auto-focus
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const catCodeInputRef = useRef<HTMLInputElement>(null);
  const detailCodeInputRef = useRef<HTMLInputElement>(null);
  const detailSectionRef = useRef<HTMLElement>(null);
  const categoryRowButtonsRef = useRef<Record<number, HTMLButtonElement | null>>({});

  const selectedCategory = useMemo(
    () => categories.find((c) => c.categoryId === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  // Pagination slices
  const catTotalPages = Math.max(1, Math.ceil(categories.length / CATEGORY_PAGE_SIZE));
  const safeCatPage = Math.min(catPage, catTotalPages);
  const paginatedCategories = useMemo(() => {
    const start = (safeCatPage - 1) * CATEGORY_PAGE_SIZE;
    return categories.slice(start, start + CATEGORY_PAGE_SIZE);
  }, [categories, safeCatPage]);

  const detailTotalPages = Math.max(1, Math.ceil(details.length / DETAIL_PAGE_SIZE));
  const safeDetailPage = Math.min(detailPage, detailTotalPages);
  const paginatedDetails = useMemo(() => {
    const start = (safeDetailPage - 1) * DETAIL_PAGE_SIZE;
    return details.slice(start, start + DETAIL_PAGE_SIZE);
  }, [details, safeDetailPage]);

  // Fetch categories
  const loadCategories = useCallback(
    async (searchText: string, statusVal: StatusFilter, preferredId?: number | null) => {
      setCatLoading(true);
      setCatError(null);
      try {
        const res = await categoryService.getCategories({
          search: searchText.trim() || undefined,
          isActive: parseStatusFilter(statusVal),
        });
        setSummary(res);
        setCategories(res.items);
        setSelectedCategoryId((prev) => {
          const targetId = preferredId !== undefined ? preferredId : prev;
          if (targetId && res.items.some((item) => item.categoryId === targetId)) {
            return targetId;
          }
          return res.items[0]?.categoryId ?? null;
        });
      } catch (err) {
        setCatError(parseApiError(err, "Không thể tải danh sách danh mục."));
      } finally {
        setCatLoading(false);
      }
    },
    [],
  );

  // Fetch details of selected category
  const loadDetails = useCallback(
    async (categoryId: number, searchText: string, statusVal: StatusFilter) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await categoryService.getCategoryDetails(categoryId, {
          search: searchText.trim() || undefined,
          isActive: parseStatusFilter(statusVal),
        });
        setDetails(res.items);
      } catch (err) {
        setDetailError(parseApiError(err, "Không thể tải danh sách danh mục chi tiết."));
        setDetails([]);
      } finally {
        setDetailLoading(false);
      }
    },
    [],
  );

  // Debounced auto-filter for Categories (300ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCategories(catSearch, catStatus);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [catSearch, catStatus, loadCategories]);

  // Debounced auto-filter for CategoryDetails (280ms)
  useEffect(() => {
    if (!selectedCategoryId) {
      const clearTimer = window.setTimeout(() => {
        setDetails([]);
        setDetailError(null);
        setDetailLoading(false);
      }, 0);
      return () => window.clearTimeout(clearTimer);
    }

    const timer = window.setTimeout(() => {
      void loadDetails(selectedCategoryId, detailSearch, detailStatus);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [selectedCategoryId, detailSearch, detailStatus, loadDetails]);

  // Modal openers with focus capture & smart defaults
  const openCreateCategoryModal = useCallback(() => {
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    const nextOrder =
      categories.length > 0 ? Math.max(...categories.map((c) => c.sortOrder)) + 1 : 1;
    setEditingCategory(null);
    setCatForm({
      code: "",
      name: "",
      description: "",
      sortOrder: String(nextOrder),
      isActive: true,
    });
    setCatFormErrors({});
    setCatModalError(null);
    setCatModalOpen(true);
  }, [categories]);

  const openEditCategoryModal = useCallback((item: CategoryItemResponse) => {
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingCategory(item);
    setCatForm({
      code: item.code,
      name: item.name,
      description: item.description ?? "",
      sortOrder: String(item.sortOrder),
      isActive: item.isActive,
    });
    setCatFormErrors({});
    setCatModalError(null);
    setCatModalOpen(true);
  }, []);

  const closeCategoryModal = useCallback(() => {
    setCatModalOpen(false);
    window.setTimeout(() => lastTriggerRef.current?.focus(), 0);
  }, []);

  const openCreateDetailModal = useCallback(() => {
    if (!selectedCategory) return;
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    const nextOrder =
      details.length > 0 ? Math.max(...details.map((d) => d.sortOrder)) + 1 : 1;
    setEditingDetail(null);
    setDetailForm({
      code: "",
      name: "",
      value: "",
      description: "",
      sortOrder: String(nextOrder),
      isActive: true,
    });
    setDetailFormErrors({});
    setDetailModalError(null);
    setDetailModalOpen(true);
  }, [selectedCategory, details]);

  const openEditDetailModal = useCallback((item: CategoryDetailItemResponse) => {
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingDetail(item);
    setDetailForm({
      code: item.code,
      name: item.name,
      value: item.value ?? "",
      description: item.description ?? "",
      sortOrder: String(item.sortOrder),
      isActive: item.isActive,
    });
    setDetailFormErrors({});
    setDetailModalError(null);
    setDetailModalOpen(true);
  }, []);

  const closeDetailModal = useCallback(() => {
    setDetailModalOpen(false);
    window.setTimeout(() => lastTriggerRef.current?.focus(), 0);
  }, []);

  // Auto-focus first input when modals open
  useEffect(() => {
    if (!catModalOpen) return;
    const timer = window.setTimeout(() => catCodeInputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [catModalOpen]);

  useEffect(() => {
    if (!detailModalOpen) return;
    const timer = window.setTimeout(() => detailCodeInputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [detailModalOpen]);

  // Global keyboard shortcuts (Alt+N: tạo danh mục, Alt+Shift+N: tạo chi tiết) — IME-safe
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (catModalOpen || detailModalOpen || confirmDelete) return;
      if (!e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (e.shiftKey && selectedCategory) {
          openCreateDetailModal();
        } else if (!e.shiftKey) {
          openCreateCategoryModal();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    catModalOpen,
    detailModalOpen,
    confirmDelete,
    selectedCategory,
    openCreateCategoryModal,
    openCreateDetailModal,
  ]);

  function handleSelectCategory(categoryId: number, scrollOnMobile = false) {
    setSelectedCategoryId(categoryId);
    setDetailPage(1);
    if (scrollOnMobile && typeof window !== "undefined" && window.innerWidth < 1280) {
      window.setTimeout(() => {
        detailSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }

  function handleCategoryRowKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = paginatedCategories[index + 1];
      if (next) {
        handleSelectCategory(next.categoryId, false);
        categoryRowButtonsRef.current[next.categoryId]?.focus();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = paginatedCategories[index - 1];
      if (prev) {
        handleSelectCategory(prev.categoryId, false);
        categoryRowButtonsRef.current[prev.categoryId]?.focus();
      }
    }
  }

  // Save Category
  async function handleSubmitCategory(e?: FormEvent) {
    e?.preventDefault();
    const errors: { code?: string; name?: string } = {};
    const codeVal = normalizeCodePreview(catForm.code);
    const nameVal = catForm.name.trim();

    if (!codeVal) {
      errors.code = "Vui lòng nhập mã danh mục.";
    } else if (!/^[A-Z0-9_-]{2,50}$/.test(codeVal)) {
      errors.code = "Mã chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc (-), từ 2–50 ký tự.";
    }

    if (!nameVal) {
      errors.name = "Vui lòng nhập tên danh mục.";
    }

    setCatFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const sortOrder = Math.max(0, Number.parseInt(catForm.sortOrder || "0", 10) || 0);

    setCatSubmitting(true);
    setCatModalError(null);
    try {
      const payload = {
        code: codeVal,
        name: nameVal,
        description: catForm.description.trim() || null,
        sortOrder,
        isActive: catForm.isActive,
      };

      if (editingCategory) {
        const updated = await categoryService.updateCategory(editingCategory.categoryId, payload);
        toast.success(`Đã cập nhật danh mục "${updated.name}".`);
        closeCategoryModal();
        await loadCategories(catSearch, catStatus, updated.categoryId);
      } else {
        const created = await categoryService.createCategory(payload);
        toast.success(`Đã tạo danh mục "${created.name}".`);
        closeCategoryModal();
        await loadCategories(catSearch, catStatus, created.categoryId);
      }
    } catch (err) {
      setCatModalError(parseApiError(err, "Không thể lưu thông tin danh mục."));
    } finally {
      setCatSubmitting(false);
    }
  }

  // Toggle Category status
  async function handleToggleCategoryStatus(item: CategoryItemResponse) {
    setBusyCategoryId(item.categoryId);
    try {
      const updated = await categoryService.toggleCategoryStatus(item.categoryId, !item.isActive);
      toast.success(
        updated.isActive
          ? `Đã kích hoạt danh mục "${updated.name}".`
          : `Đã tạm ẩn danh mục "${updated.name}".`,
      );
      await loadCategories(catSearch, catStatus, selectedCategoryId);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đổi trạng thái danh mục.").message);
    } finally {
      setBusyCategoryId(null);
    }
  }

  // Save Category Detail
  async function handleSubmitDetail(e?: FormEvent) {
    e?.preventDefault();
    if (!selectedCategory) return;

    const errors: { code?: string; name?: string } = {};
    const codeVal = normalizeCodePreview(detailForm.code);
    const nameVal = detailForm.name.trim();

    if (!codeVal) {
      errors.code = "Vui lòng nhập mã danh mục chi tiết.";
    } else if (!/^[A-Z0-9_-]{2,50}$/.test(codeVal)) {
      errors.code = "Mã chỉ gồm chữ không dấu, số, dấu gạch dưới (_) hoặc (-), từ 2–50 ký tự.";
    }

    if (!nameVal) {
      errors.name = "Vui lòng nhập tên danh mục chi tiết.";
    }

    setDetailFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const sortOrder = Math.max(0, Number.parseInt(detailForm.sortOrder || "0", 10) || 0);

    setDetailSubmitting(true);
    setDetailModalError(null);
    try {
      const payload = {
        code: codeVal,
        name: nameVal,
        value: detailForm.value.trim() || null,
        description: detailForm.description.trim() || null,
        sortOrder,
        isActive: detailForm.isActive,
      };

      if (editingDetail) {
        const updated = await categoryService.updateCategoryDetail(
          selectedCategory.categoryId,
          editingDetail.categoryDetailId,
          payload,
        );
        toast.success(`Đã cập nhật mục "${updated.name}".`);
      } else {
        const created = await categoryService.createCategoryDetail(
          selectedCategory.categoryId,
          payload,
        );
        toast.success(`Đã thêm mục chi tiết "${created.name}".`);
      }

      closeDetailModal();
      await Promise.all([
        loadCategories(catSearch, catStatus, selectedCategory.categoryId),
        loadDetails(selectedCategory.categoryId, detailSearch, detailStatus),
      ]);
    } catch (err) {
      setDetailModalError(parseApiError(err, "Không thể lưu danh mục chi tiết."));
    } finally {
      setDetailSubmitting(false);
    }
  }

  // Toggle Detail status
  async function handleToggleDetailStatus(item: CategoryDetailItemResponse) {
    setBusyDetailId(item.categoryDetailId);
    try {
      const updated = await categoryService.toggleCategoryDetailStatus(
        item.categoryId,
        item.categoryDetailId,
        !item.isActive,
      );
      toast.success(
        updated.isActive
          ? `Đã kích hoạt mục "${updated.name}".`
          : `Đã tạm ẩn mục "${updated.name}".`,
      );
      await Promise.all([
        loadCategories(catSearch, catStatus, item.categoryId),
        loadDetails(item.categoryId, detailSearch, detailStatus),
      ]);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đổi trạng thái mục chi tiết.").message);
    } finally {
      setBusyDetailId(null);
    }
  }

  // Delete confirmation handler
  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.type === "category") {
        await categoryService.deleteCategory(confirmDelete.item.categoryId);
        toast.success(`Đã xóa danh mục "${confirmDelete.item.name}".`);
        const nextPreferred =
          selectedCategoryId === confirmDelete.item.categoryId ? null : selectedCategoryId;
        setConfirmDelete(null);
        await loadCategories(catSearch, catStatus, nextPreferred);
      } else {
        await categoryService.deleteCategoryDetail(
          confirmDelete.item.categoryId,
          confirmDelete.item.categoryDetailId,
        );
        toast.success(`Đã xóa mục chi tiết "${confirmDelete.item.name}".`);
        const parentId = confirmDelete.item.categoryId;
        setConfirmDelete(null);
        await Promise.all([
          loadCategories(catSearch, catStatus, parentId),
          loadDetails(parentId, detailSearch, detailStatus),
        ]);
      }
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa dữ liệu.").message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleRefreshAll() {
    await loadCategories(catSearch, catStatus, selectedCategoryId);
    if (selectedCategoryId) {
      await loadDetails(selectedCategoryId, detailSearch, detailStatus);
    }
  }

  const hasCatFilters = Boolean(catSearch.trim() || catStatus);
  const hasDetailFilters = Boolean(detailSearch.trim() || detailStatus);

  return (
    <div className="space-y-5">
      {/* Page Header — Button Order: [Secondary: Làm mới] -> [Primary: Thêm danh mục] */}
      <AdminPageHeader
        title="Quản lý danh mục"
        description="Quản trị tập trung các nhóm danh mục và danh mục chi tiết cho khóa học, câu hỏi và hệ thống LMS."
        actions={
          <div className="flex items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleRefreshAll()}
              disabled={catLoading}
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
            >
              Làm mới
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              onClick={openCreateCategoryModal}
              title="Thêm danh mục mới (Alt+N)"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Thêm danh mục</span>
            </AdminButton>
          </div>
        }
      />

      {/* Metric Strip phẳng 1 khối Liquid Glass — vạch chia 1px đều mọi breakpoint, 0 lồng card */}
      <section
        aria-label="Thống kê danh mục"
        className="liquid-glass grid grid-cols-2 overflow-hidden rounded-lg lg:grid-cols-4"
      >
        <div className="border-r border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:border-b-0">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
            <p className="truncate text-xs font-medium text-slate-700">Tổng danh mục</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {(summary?.totalCategories ?? 0).toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Nhóm danh mục cấp cha</p>
        </div>

        <div className="border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
            <p className="truncate text-xs font-medium text-slate-700">Danh mục hoạt động</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {(summary?.activeCategories ?? 0).toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Đang hiển thị sử dụng</p>
        </div>

        <div className="border-r border-slate-200/75 px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
            <p className="truncate text-xs font-medium text-slate-700">Tổng mục chi tiết</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {(summary?.totalDetails ?? 0).toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Giá trị thuộc mọi danh mục</p>
        </div>

        <div className="px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
            <p className="truncate text-xs font-medium text-slate-700">Chi tiết hoạt động</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {(summary?.activeDetails ?? 0).toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Sẵn sàng áp dụng toàn hệ thống</p>
        </div>
      </section>

      {catError && (
        <AlertMessage
          variant="error"
          message={catError.message}
          details={catError.details}
          onClose={() => setCatError(null)}
        />
      )}

      {/* Master - Detail Workspace (Mobile 1 cột xếp chồng -> Desktop xl: 5/12 + 7/12) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        {/* LEFT PANE: Bảng Danh mục (Categories) */}
        <section
          aria-label="Danh sách danh mục"
          className="liquid-glass overflow-hidden rounded-lg xl:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Danh mục
              </h2>
              <p className="mt-0.5 text-xs text-slate-700">
                Chọn 1 danh mục để quản lý các mục chi tiết tương ứng.
              </p>
            </div>
            <AdminBadge variant="indigo">{categories.length} nhóm</AdminBadge>
          </div>

          {/* Filter Toolbar (Mobile 1 cột -> sm: hàng ngang) */}
          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              value={catSearch}
              onChange={(e) => {
                setCatSearch(e.target.value);
                setCatPage(1);
              }}
              onClear={() => {
                setCatSearch("");
                setCatPage(1);
              }}
              placeholder="Tìm mã hoặc tên danh mục..."
              aria-label="Tìm kiếm danh mục"
              className="w-full sm:flex-1"
              enableShortcut
            />
            <AdminSelect
              value={catStatus}
              onChange={(e) => {
                setCatStatus(e.target.value as StatusFilter);
                setCatPage(1);
              }}
              aria-label="Lọc trạng thái danh mục"
              className="w-full sm:w-44"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Tạm ẩn</option>
            </AdminSelect>
            {hasCatFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setCatSearch("");
                  setCatStatus("");
                  setCatPage(1);
                }}
                className="w-full shrink-0 sm:w-auto"
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          {/* Categories Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-semibold tracking-[0.06em] text-slate-700 uppercase">
                  <th className="w-12 px-3.5 py-3 text-center">STT</th>
                  <th className="px-3.5 py-3">Danh mục</th>
                  <th className="w-20 px-3 py-3 text-center">Mục con</th>
                  <th className="w-28 px-3 py-3">Trạng thái</th>
                  <th className="w-14 px-3 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {catLoading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={5} className="px-4 py-3.5">
                        <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                      </td>
                    </tr>
                  ))
                ) : paginatedCategories.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        {hasCatFilters
                          ? "Không tìm thấy danh mục phù hợp"
                          : "Chưa có danh mục nào"}
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        {hasCatFilters
                          ? "Thử đổi từ khóa hoặc đặt lại bộ lọc."
                          : "Nhấn \"Thêm danh mục\" để khởi tạo nhóm danh mục đầu tiên."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedCategories.map((item, idx) => {
                    const rowNumber = (safeCatPage - 1) * CATEGORY_PAGE_SIZE + idx + 1;
                    const isSelected = item.categoryId === selectedCategoryId;
                    const isBusy = busyCategoryId === item.categoryId;

                    return (
                      <tr
                        key={item.categoryId}
                        onClick={() => handleSelectCategory(item.categoryId, true)}
                        className={`cursor-pointer transition-colors duration-150 ${
                          isSelected
                            ? "bg-blue-50/85"
                            : "hover:bg-white/60"
                        }`}
                      >
                        <td
                          className={`px-3.5 py-3 text-center text-xs font-medium text-slate-700 tabular-nums ${
                            isSelected ? "border-l-2 border-l-blue-700" : ""
                          }`}
                        >
                          {rowNumber}
                        </td>
                        <td className="px-3.5 py-3">
                          <button
                            ref={(el) => {
                              categoryRowButtonsRef.current[item.categoryId] = el;
                            }}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectCategory(item.categoryId, true);
                            }}
                            onKeyDown={(e) => handleCategoryRowKeyDown(e, idx)}
                            aria-current={isSelected ? "true" : undefined}
                            className="group block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-semibold ${
                                  isSelected
                                    ? "text-blue-700"
                                    : "text-slate-900 group-hover:text-blue-700"
                                }`}
                              >
                                {item.name}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] font-medium text-slate-600">
                              {item.code}
                            </p>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-center text-xs font-semibold text-slate-900 tabular-nums">
                          {item.activeDetailCount}/{item.detailCount}
                        </td>
                        <td className="px-3 py-3">
                          <AdminBadge variant={item.isActive ? "emerald" : "neutral"} dot>
                            {item.isActive ? "Hoạt động" : "Tạm ẩn"}
                          </AdminBadge>
                        </td>
                        <td
                          className="px-3 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <AdminRowActionMenu
                            ariaLabel={`Thao tác danh mục ${item.name}`}
                            disabled={isBusy}
                            widthClass="w-44"
                          >
                            {(close) => (
                              <div className="space-y-0.5">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    handleSelectCategory(item.categoryId, true);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  Xem mục chi tiết
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    openEditCategoryModal(item);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  Chỉnh sửa
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleToggleCategoryStatus(item);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  {item.isActive ? "Tạm ẩn danh mục" : "Kích hoạt lại"}
                                </button>
                                <div className="my-1 border-t border-slate-200/80" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setConfirmDelete({ type: "category", item });
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none"
                                >
                                  Xóa danh mục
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
            page={safeCatPage}
            totalPages={catTotalPages}
            totalItems={categories.length}
            itemLabel="danh mục"
            onPageChange={setCatPage}
          />
        </section>

        {/* RIGHT PANE: Bảng Danh mục chi tiết (CategoryDetails) */}
        <section
          ref={detailSectionRef}
          aria-label="Danh sách danh mục chi tiết"
          className="liquid-glass overflow-hidden rounded-lg xl:col-span-7"
        >
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/75 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                  Danh mục chi tiết
                </h2>
                {selectedCategory && (
                  <AdminBadge variant="indigo">{selectedCategory.code}</AdminBadge>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-700">
                {selectedCategory
                  ? `Thuộc danh mục: ${selectedCategory.name}${selectedCategory.description ? ` — ${selectedCategory.description}` : ""}`
                  : "Chọn một danh mục bên trái để xem và cấu hình các mục chi tiết."}
              </p>
            </div>

            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              disabled={!selectedCategory}
              onClick={openCreateDetailModal}
              title="Thêm mục chi tiết (Alt+Shift+N)"
              className="w-full shrink-0 sm:w-auto"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Thêm mục chi tiết</span>
            </AdminButton>
          </div>

          {/* Detail Filter Toolbar */}
          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              value={detailSearch}
              onChange={(e) => {
                setDetailSearch(e.target.value);
                setDetailPage(1);
              }}
              onClear={() => {
                setDetailSearch("");
                setDetailPage(1);
              }}
              disabled={!selectedCategory}
              placeholder="Tìm mã, tên hoặc giá trị chi tiết..."
              aria-label="Tìm kiếm danh mục chi tiết"
              className="w-full sm:flex-1"
              enableShortcut={false}
            />
            <AdminSelect
              value={detailStatus}
              onChange={(e) => {
                setDetailStatus(e.target.value as StatusFilter);
                setDetailPage(1);
              }}
              disabled={!selectedCategory}
              aria-label="Lọc trạng thái danh mục chi tiết"
              className="w-full sm:w-40"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Tạm ẩn</option>
            </AdminSelect>
            {hasDetailFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setDetailSearch("");
                  setDetailStatus("");
                  setDetailPage(1);
                }}
                className="w-full shrink-0 sm:w-auto"
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          {detailError && (
            <div className="border-b border-slate-200/75 px-4 py-3 sm:px-5">
              <AlertMessage
                variant="error"
                message={detailError.message}
                details={detailError.details}
                onClose={() => setDetailError(null)}
              />
            </div>
          )}

          {/* CategoryDetails Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-semibold tracking-[0.06em] text-slate-700 uppercase">
                  <th className="w-12 px-3.5 py-3 text-center">STT</th>
                  <th className="px-3.5 py-3">Mã &amp; Tên mục chi tiết</th>
                  <th className="w-36 px-3 py-3">Giá trị</th>
                  <th className="w-20 px-3 py-3 text-center">Thứ tự</th>
                  <th className="w-28 px-3 py-3">Trạng thái</th>
                  <th className="w-14 px-3 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {!selectedCategory ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        Chưa chọn danh mục cha
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        Hãy chọn một nhóm danh mục ở bảng bên cạnh để quản lý chi tiết.
                      </p>
                    </td>
                  </tr>
                ) : detailLoading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={6} className="px-4 py-3.5">
                        <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                      </td>
                    </tr>
                  ))
                ) : paginatedDetails.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        {hasDetailFilters
                          ? "Không có mục chi tiết khớp bộ lọc"
                          : "Danh mục này chưa có mục chi tiết"}
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        {hasDetailFilters
                          ? "Thử xóa từ khóa tìm kiếm hoặc chọn lại trạng thái."
                          : "Nhấn \"Thêm mục chi tiết\" để bổ sung giá trị cho danh mục này."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedDetails.map((detail, idx) => {
                    const rowNumber = (safeDetailPage - 1) * DETAIL_PAGE_SIZE + idx + 1;
                    const isBusy = busyDetailId === detail.categoryDetailId;

                    return (
                      <tr
                        key={detail.categoryDetailId}
                        className="transition-colors duration-150 hover:bg-white/60"
                      >
                        <td className="px-3.5 py-3 text-center text-xs font-medium text-slate-700 tabular-nums">
                          {rowNumber}
                        </td>
                        <td className="px-3.5 py-3">
                          <p className="font-semibold text-slate-900">{detail.name}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-700">
                            <span className="font-mono text-[11px] font-medium text-slate-700">
                              {detail.code}
                            </span>
                            {detail.description && (
                              <>
                                <span>·</span>
                                <span className="line-clamp-1 max-w-xs">{detail.description}</span>
                              </>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] italic text-slate-700/80">
                            Cập nhật: {formatDateTime(detail.updatedAt ?? detail.createdAt)}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          {detail.value ? (
                            <span className="inline-block max-w-[140px] truncate rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-900">
                              {detail.value}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center text-xs font-semibold text-slate-900 tabular-nums">
                          {detail.sortOrder}
                        </td>
                        <td className="px-3 py-3">
                          <AdminBadge variant={detail.isActive ? "emerald" : "neutral"} dot>
                            {detail.isActive ? "Hoạt động" : "Tạm ẩn"}
                          </AdminBadge>
                        </td>
                        <td
                          className="px-3 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <AdminRowActionMenu
                            ariaLabel={`Thao tác mục chi tiết ${detail.name}`}
                            disabled={isBusy}
                            widthClass="w-44"
                          >
                            {(close) => (
                              <div className="space-y-0.5">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    openEditDetailModal(detail);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  Chỉnh sửa
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleToggleDetailStatus(detail);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  {detail.isActive ? "Tạm ẩn mục này" : "Kích hoạt lại"}
                                </button>
                                <div className="my-1 border-t border-slate-200/80" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setConfirmDelete({ type: "detail", item: detail });
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none"
                                >
                                  Xóa mục chi tiết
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
            page={safeDetailPage}
            totalPages={detailTotalPages}
            totalItems={details.length}
            itemLabel="mục chi tiết"
            onPageChange={setDetailPage}
          />
        </section>
      </div>

      {/* Modal Tạo / Chỉnh sửa Danh mục (Categories) */}
      <AdminModal
        open={catModalOpen}
        onClose={closeCategoryModal}
        title={editingCategory ? "Chỉnh sửa danh mục" : "Thêm danh mục mới"}
        subtitle="Danh mục cấp cha dùng để nhóm các giá trị danh mục chi tiết liên quan."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              disabled={catSubmitting}
              onClick={closeCategoryModal}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="submit"
              form="category-form"
              variant="primary"
              size="md"
              loading={catSubmitting}
            >
              {editingCategory ? "Lưu thay đổi" : "Tạo danh mục"}
            </AdminButton>
          </>
        }
      >
        <form
          id="category-form"
          onSubmit={(e) => void handleSubmitCategory(e)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSubmitCategory();
            }
          }}
          className="space-y-4"
        >
          {catModalError && (
            <AlertMessage
              variant="error"
              message={catModalError.message}
              details={catModalError.details}
              onClose={() => setCatModalError(null)}
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cat-code"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Mã danh mục <span className="text-red-600">*</span>
              </label>
              <input
                ref={catCodeInputRef}
                id="cat-code"
                type="text"
                maxLength={50}
                value={catForm.code}
                onChange={(e) => {
                  setCatForm((prev) => ({ ...prev, code: e.target.value }));
                  if (catFormErrors.code) {
                    setCatFormErrors((prev) => ({ ...prev, code: undefined }));
                  }
                }}
                placeholder="VD: COURSE_LEVEL"
                className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              {catFormErrors.code ? (
                <p className="mt-1 text-xs text-red-600">{catFormErrors.code}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-700">
                  Tự chuẩn hóa IN HOA: <span className="font-mono">{normalizeCodePreview(catForm.code) || "—"}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cat-sort-order"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Thứ tự hiển thị
              </label>
              <AdminInput
                id="cat-sort-order"
                type="number"
                min={0}
                max={100000}
                value={catForm.sortOrder}
                onChange={(e) => setCatForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label htmlFor="cat-name" className="mb-1.5 block text-sm font-medium text-slate-900">
              Tên danh mục <span className="text-red-600">*</span>
            </label>
            <AdminInput
              id="cat-name"
              type="text"
              maxLength={150}
              value={catForm.name}
              onChange={(e) => {
                setCatForm((prev) => ({ ...prev, name: e.target.value }));
                if (catFormErrors.name) {
                  setCatFormErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              placeholder="VD: Trình độ & Lộ trình khóa học"
            />
            {catFormErrors.name && (
              <p className="mt-1 text-xs text-red-600">{catFormErrors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="cat-description"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Mô tả
            </label>
            <textarea
              id="cat-description"
              rows={3}
              maxLength={2000}
              value={catForm.description}
              onChange={(e) => setCatForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Mô tả mục đích sử dụng của danh mục này..."
              className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-900 select-none">
            <input
              type="checkbox"
              checked={catForm.isActive}
              onChange={(e) => setCatForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700"
            />
            <span>Kích hoạt sử dụng ngay</span>
          </label>
        </form>
      </AdminModal>

      {/* Modal Tạo / Chỉnh sửa Danh mục chi tiết (CategoryDetails) */}
      <AdminModal
        open={detailModalOpen}
        onClose={closeDetailModal}
        title={editingDetail ? "Chỉnh sửa mục chi tiết" : "Thêm mục chi tiết mới"}
        subtitle={
          selectedCategory
            ? `Danh mục cha: ${selectedCategory.name} (${selectedCategory.code})`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              disabled={detailSubmitting}
              onClick={closeDetailModal}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="submit"
              form="category-detail-form"
              variant="primary"
              size="md"
              loading={detailSubmitting}
            >
              {editingDetail ? "Lưu thay đổi" : "Thêm mục chi tiết"}
            </AdminButton>
          </>
        }
      >
        <form
          id="category-detail-form"
          onSubmit={(e) => void handleSubmitDetail(e)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSubmitDetail();
            }
          }}
          className="space-y-4"
        >
          {detailModalError && (
            <AlertMessage
              variant="error"
              message={detailModalError.message}
              details={detailModalError.details}
              onClose={() => setDetailModalError(null)}
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="detail-code"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Mã chi tiết <span className="text-red-600">*</span>
              </label>
              <input
                ref={detailCodeInputRef}
                id="detail-code"
                type="text"
                maxLength={50}
                value={detailForm.code}
                onChange={(e) => {
                  setDetailForm((prev) => ({ ...prev, code: e.target.value }));
                  if (detailFormErrors.code) {
                    setDetailFormErrors((prev) => ({ ...prev, code: undefined }));
                  }
                }}
                placeholder="VD: IELTS_ACADEMIC"
                className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              {detailFormErrors.code ? (
                <p className="mt-1 text-xs text-red-600">{detailFormErrors.code}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-700">
                  Chuẩn hóa: <span className="font-mono">{normalizeCodePreview(detailForm.code) || "—"}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="detail-sort-order"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Thứ tự hiển thị
              </label>
              <AdminInput
                id="detail-sort-order"
                type="number"
                min={0}
                max={100000}
                value={detailForm.sortOrder}
                onChange={(e) => setDetailForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="detail-name"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Tên hiển thị <span className="text-red-600">*</span>
            </label>
            <AdminInput
              id="detail-name"
              type="text"
              maxLength={150}
              value={detailForm.name}
              onChange={(e) => {
                setDetailForm((prev) => ({ ...prev, name: e.target.value }));
                if (detailFormErrors.name) {
                  setDetailFormErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              placeholder="VD: Luyện thi IELTS Học thuật"
            />
            {detailFormErrors.name && (
              <p className="mt-1 text-xs text-red-600">{detailFormErrors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="detail-value"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Giá trị cấu hình (tùy chọn)
            </label>
            <AdminInput
              id="detail-value"
              type="text"
              maxLength={200}
              value={detailForm.value}
              onChange={(e) => setDetailForm((prev) => ({ ...prev, value: e.target.value }))}
              placeholder="VD: IELTS, Beginner, Vocabulary..."
            />
          </div>

          <div>
            <label
              htmlFor="detail-description"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Mô tả
            </label>
            <textarea
              id="detail-description"
              rows={3}
              maxLength={2000}
              value={detailForm.description}
              onChange={(e) => setDetailForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Ghi chú hoặc giải thích ngắn cho mục chi tiết này..."
              className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-900 select-none">
            <input
              type="checkbox"
              checked={detailForm.isActive}
              onChange={(e) => setDetailForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700"
            />
            <span>Kích hoạt mục chi tiết này</span>
          </label>
        </form>
      </AdminModal>

      {/* Confirm Delete Dialog */}
      <AdminConfirmDialog
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.type === "category"
            ? "Xác nhận xóa danh mục"
            : "Xác nhận xóa mục chi tiết"
        }
        description={
          confirmDelete?.type === "category"
            ? `Bạn có chắc muốn xóa danh mục "${confirmDelete.item.name}" (${confirmDelete.item.code})? Nếu danh mục vẫn còn mục chi tiết bên trong, hệ thống sẽ chặn thao tác để bảo toàn dữ liệu.`
            : confirmDelete?.type === "detail"
              ? `Bạn có chắc muốn xóa mục chi tiết "${confirmDelete.item.name}" (${confirmDelete.item.code})? Thao tác này không thể hoàn tác.`
              : ""
        }
        confirmLabel={
          confirmDelete?.type === "category" ? "Xóa danh mục" : "Xóa mục chi tiết"
        }
        cancelLabel="Hủy"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
