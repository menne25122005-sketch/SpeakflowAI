"use client";

import Link from "next/link";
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
import { formatCurrencyVnd, parseApiError } from "@/lib/format";
import { categoryService, courseService } from "@/services";
import type {
  AdminCourseListItemResponse,
  CategoryDetailItemResponse,
  CategoryItemResponse,
  CourseStatus,
} from "@/types";

const PROGRAM_CATEGORY_CODE = "COURSE_PROGRAM";
const PROGRAM_PAGE_SIZE = 8;
const COURSE_PAGE_SIZE = 8;

type StatusFilter = "" | "active" | "inactive";

interface ProgramFormState {
  name: string;
  code: string;
  value: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
}

function toProgramCode(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
}

function getCourseStatusBadge(status: CourseStatus): {
  label: string;
  variant: "emerald" | "amber" | "neutral";
} {
  if (status === "Published") return { label: "Xuất bản", variant: "emerald" };
  if (status === "Hidden") return { label: "Đã ẩn", variant: "neutral" };
  return { label: "Bản nháp", variant: "amber" };
}

export default function AdminProgramsPage() {
  const toast = useAdminToast();

  // Master: Chương trình học (CategoryDetails thuộc COURSE_PROGRAM)
  const [programCategory, setProgramCategory] = useState<CategoryItemResponse | null>(null);
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [allCourses, setAllCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);

  // Filters & selection
  const [progSearch, setProgSearch] = useState("");
  const [progStatus, setProgStatus] = useState<StatusFilter>("");
  const [progPage, setProgPage] = useState(1);
  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(null);

  const [courseSearch, setCourseSearch] = useState("");
  const [coursePage, setCoursePage] = useState(1);

  // Busy & Modal state
  const [busyProgramId, setBusyProgramId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<CategoryDetailItemResponse | null>(null);
  const [codeTouched, setCodeTouched] = useState(false);
  const [form, setForm] = useState<ProgramFormState>({
    name: "",
    code: "",
    value: "",
    description: "",
    sortOrder: "1",
    isActive: true,
  });
  const [formErrors, setFormErrors] = useState<{ name?: string; code?: string }>({});
  const [modalError, setModalError] = useState<{ message: string; details?: string[] } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  // Delete confirm
  const [confirmDelete, setConfirmDelete] = useState<CategoryDetailItemResponse | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Focus refs
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const coursesSectionRef = useRef<HTMLElement>(null);
  const programRowButtonsRef = useRef<Record<number, HTMLButtonElement | null>>({});

  // Load COURSE_PROGRAM category, its details, and all admin courses
  const loadData = useCallback(async (preferredProgramId?: number | null) => {
    setLoading(true);
    setError(null);
    try {
      const [catRes, coursesRes] = await Promise.all([
        categoryService.getCategories({ search: PROGRAM_CATEGORY_CODE }),
        courseService.getAdminCourses(),
      ]);

      setAllCourses(coursesRes);

      let master = catRes.items.find(
        (c) => c.code.toUpperCase() === PROGRAM_CATEGORY_CODE,
      );

      // Tự động tạo nhóm danh mục gốc COURSE_PROGRAM nếu chưa có trong DB
      if (!master) {
        master = await categoryService.createCategory({
          code: PROGRAM_CATEGORY_CODE,
          name: "Chương trình học",
          description:
            "Các chương trình đào tạo chính (Ôn TOEIC, IELTS 5.5 – 7.5, Giao tiếp thực chiến...) chứa các khóa học liên quan.",
          sortOrder: 1,
          isActive: true,
        });
      }

      setProgramCategory(master);

      const detailRes = await categoryService.getCategoryDetails(master.categoryId);
      setPrograms(detailRes.items);

      setSelectedProgramId((prev) => {
        const target = preferredProgramId !== undefined ? preferredProgramId : prev;
        if (target && detailRes.items.some((p) => p.categoryDetailId === target)) {
          return target;
        }
        return detailRes.items[0]?.categoryDetailId ?? null;
      });
    } catch (err) {
      setError(parseApiError(err, "Không thể tải dữ liệu chương trình học."));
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

  // Derived metrics & course groupings
  const coursesByProgramId = useMemo(() => {
    const map = new Map<number, AdminCourseListItemResponse[]>();
    for (const c of allCourses) {
      if (c.programDetailId) {
        const list = map.get(c.programDetailId) ?? [];
        list.push(c);
        map.set(c.programDetailId, list);
      }
    }
    return map;
  }, [allCourses]);

  const metrics = useMemo(() => {
    const totalPrograms = programs.length;
    const activePrograms = programs.filter((p) => p.isActive).length;
    const assignedCourses = allCourses.filter((c) => Boolean(c.programDetailId)).length;
    const unassignedCourses = allCourses.length - assignedCourses;
    return { totalPrograms, activePrograms, assignedCourses, unassignedCourses };
  }, [programs, allCourses]);

  // Filtered programs
  const filteredPrograms = useMemo(() => {
    const q = progSearch.trim().toLowerCase();
    return programs.filter((p) => {
      if (progStatus === "active" && !p.isActive) return false;
      if (progStatus === "inactive" && p.isActive) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [programs, progSearch, progStatus]);

  const progTotalPages = Math.max(1, Math.ceil(filteredPrograms.length / PROGRAM_PAGE_SIZE));
  const safeProgPage = Math.min(progPage, progTotalPages);
  const paginatedPrograms = useMemo(() => {
    const start = (safeProgPage - 1) * PROGRAM_PAGE_SIZE;
    return filteredPrograms.slice(start, start + PROGRAM_PAGE_SIZE);
  }, [filteredPrograms, safeProgPage]);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.categoryDetailId === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  // Courses of selected program
  const selectedProgramCourses = useMemo(() => {
    if (!selectedProgram) return [];
    const list = coursesByProgramId.get(selectedProgram.categoryDetailId) ?? [];
    const q = courseSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.level.toLowerCase().includes(q) ||
        (c.description ?? "").toLowerCase().includes(q),
    );
  }, [selectedProgram, coursesByProgramId, courseSearch]);

  const courseTotalPages = Math.max(1, Math.ceil(selectedProgramCourses.length / COURSE_PAGE_SIZE));
  const safeCoursePage = Math.min(coursePage, courseTotalPages);
  const paginatedCourses = useMemo(() => {
    const start = (safeCoursePage - 1) * COURSE_PAGE_SIZE;
    return selectedProgramCourses.slice(start, start + COURSE_PAGE_SIZE);
  }, [selectedProgramCourses, safeCoursePage]);

  // Modal helpers
  const openCreateModal = useCallback(() => {
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    const nextOrder =
      programs.length > 0 ? Math.max(...programs.map((p) => p.sortOrder)) + 1 : 1;
    setEditingProgram(null);
    setCodeTouched(false);
    setForm({
      name: "",
      code: "",
      value: "",
      description: "",
      sortOrder: String(nextOrder),
      isActive: true,
    });
    setFormErrors({});
    setModalError(null);
    setModalOpen(true);
  }, [programs]);

  const openEditModal = useCallback((item: CategoryDetailItemResponse) => {
    lastTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingProgram(item);
    setCodeTouched(true);
    setForm({
      name: item.name,
      code: item.code,
      value: item.value ?? "",
      description: item.description ?? "",
      sortOrder: String(item.sortOrder),
      isActive: item.isActive,
    });
    setFormErrors({});
    setModalError(null);
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    window.setTimeout(() => lastTriggerRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const timer = window.setTimeout(() => nameInputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [modalOpen]);

  // Alt+N shortcut (IME-safe)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (modalOpen || confirmDelete) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        openCreateModal();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, confirmDelete, openCreateModal]);

  function handleSelectProgram(programId: number, scrollOnMobile = false) {
    setSelectedProgramId(programId);
    setCoursePage(1);
    if (scrollOnMobile && typeof window !== "undefined" && window.innerWidth < 1280) {
      window.setTimeout(() => {
        coursesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }

  function handleProgramRowKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = paginatedPrograms[idx + 1];
      if (next) {
        handleSelectProgram(next.categoryDetailId, false);
        programRowButtonsRef.current[next.categoryDetailId]?.focus();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = paginatedPrograms[idx - 1];
      if (prev) {
        handleSelectProgram(prev.categoryDetailId, false);
        programRowButtonsRef.current[prev.categoryDetailId]?.focus();
      }
    }
  }

  async function handleSubmitProgram(e?: FormEvent) {
    e?.preventDefault();
    if (!programCategory) return;

    const nameVal = form.name.trim();
    const codeVal = toProgramCode(form.code || form.name);
    const errors: { name?: string; code?: string } = {};

    if (!nameVal) {
      errors.name = "Vui lòng nhập tên chương trình học (VD: Ôn TOEIC, IELTS 5.5 – 7.5).";
    }
    if (!codeVal || codeVal.length < 2) {
      errors.code = "Mã chương trình cần ít nhất 2 ký tự không dấu (VD: ON_TOEIC).";
    }

    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const sortOrder = Math.max(0, Number.parseInt(form.sortOrder || "0", 10) || 0);
    const payload = {
      code: codeVal,
      name: nameVal,
      value: form.value.trim() || nameVal,
      description: form.description.trim() || null,
      sortOrder,
      isActive: form.isActive,
    };

    setSubmitting(true);
    setModalError(null);
    try {
      if (editingProgram) {
        const updated = await categoryService.updateCategoryDetail(
          programCategory.categoryId,
          editingProgram.categoryDetailId,
          payload,
        );
        toast.success(`Đã cập nhật chương trình học "${updated.name}".`);
        closeModal();
        await loadData(updated.categoryDetailId);
      } else {
        const created = await categoryService.createCategoryDetail(
          programCategory.categoryId,
          payload,
        );
        toast.success(`Đã tạo chương trình học "${created.name}".`);
        closeModal();
        await loadData(created.categoryDetailId);
      }
    } catch (err) {
      setModalError(parseApiError(err, "Không thể lưu chương trình học."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStatus(item: CategoryDetailItemResponse) {
    if (!programCategory) return;
    setBusyProgramId(item.categoryDetailId);
    try {
      const updated = await categoryService.toggleCategoryDetailStatus(
        programCategory.categoryId,
        item.categoryDetailId,
        !item.isActive,
      );
      toast.success(
        updated.isActive
          ? `Đã kích hoạt chương trình "${updated.name}".`
          : `Đã tạm ẩn chương trình "${updated.name}".`,
      );
      await loadData(selectedProgramId);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đổi trạng thái chương trình học.").message);
    } finally {
      setBusyProgramId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete || !programCategory) return;
    setDeleting(true);
    try {
      await categoryService.deleteCategoryDetail(
        programCategory.categoryId,
        confirmDelete.categoryDetailId,
      );
      toast.success(`Đã xóa chương trình học "${confirmDelete.name}".`);
      const nextPreferred =
        selectedProgramId === confirmDelete.categoryDetailId ? null : selectedProgramId;
      setConfirmDelete(null);
      await loadData(nextPreferred);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa chương trình học.").message);
    } finally {
      setDeleting(false);
    }
  }

  const hasProgFilters = Boolean(progSearch.trim() || progStatus);
  const deleteProgramCourseCount = confirmDelete
    ? (coursesByProgramId.get(confirmDelete.categoryDetailId)?.length ?? 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* Page Header — Button Order: [Secondary: Làm mới] -> [Primary: Thêm chương trình học] */}
      <AdminPageHeader
        title="Quản lý chương trình học"
        description="Tổ chức các chương trình đào tạo (Ôn TOEIC, IELTS 5.5 – 7.5...) và quản lý trực tiếp các khóa học liên quan trong từng chương trình."
        actions={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              disabled={loading}
              onClick={() => void loadData(selectedProgramId)}
              className="w-full sm:w-auto"
            >
              Làm mới
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              size="md"
              onClick={openCreateModal}
              title="Thêm chương trình học (Alt+N)"
              className="w-full sm:w-auto"
            >
              <IconPlus className="h-4 w-4" />
              <span>Thêm chương trình học</span>
            </AdminButton>
          </>
        }
      />

      {/* KPI Metric Strip — 1 khối Liquid Glass phẳng, vạch chia 1px đều mọi breakpoint */}
      <section
        aria-label="Thống kê chương trình học"
        className="liquid-glass grid grid-cols-2 overflow-hidden rounded-lg lg:grid-cols-4"
      >
        <div className="border-r border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:border-b-0">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
            <p className="truncate text-xs font-medium text-slate-700">Tổng chương trình</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {metrics.totalPrograms.toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Lộ trình đào tạo toàn hệ thống</p>
        </div>

        <div className="border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
            <p className="truncate text-xs font-medium text-slate-700">Đang hoạt động</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {metrics.activePrograms.toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Hiển thị trên danh mục công khai</p>
        </div>

        <div className="border-r border-slate-200/75 px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
            <p className="truncate text-xs font-medium text-slate-700">Khóa học đã gắn</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {metrics.assignedCourses.toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Thuộc các chương trình học</p>
        </div>

        <div className="px-4 py-4 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-700" />
            <p className="truncate text-xs font-medium text-slate-700">Khóa chưa phân loại</p>
          </div>
          <p className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
            {metrics.unassignedCourses.toLocaleString("vi-VN")}
          </p>
          <p className="mt-1 text-xs text-slate-700">Chưa gắn vào chương trình nào</p>
        </div>
      </section>

      {error && (
        <AlertMessage
          variant="error"
          message={error.message}
          details={error.details}
          onClose={() => setError(null)}
        />
      )}

      {/* Master–Detail Layout (Mobile 1 cột -> Desktop xl: 5/12 + 7/12) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        {/* LEFT PANE: Danh sách Chương trình học */}
        <section
          aria-label="Danh sách chương trình học"
          className="liquid-glass overflow-hidden rounded-lg xl:col-span-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
            <div>
              <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                Danh sách chương trình học
              </h2>
              <p className="mt-0.5 text-xs text-slate-700">
                Chọn 1 chương trình để xem và quản lý các khóa học liên quan.
              </p>
            </div>
            <AdminBadge variant="indigo">{filteredPrograms.length} chương trình</AdminBadge>
          </div>

          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              value={progSearch}
              onChange={(e) => {
                setProgSearch(e.target.value);
                setProgPage(1);
              }}
              onClear={() => {
                setProgSearch("");
                setProgPage(1);
              }}
              placeholder="Tìm tên hoặc mã chương trình..."
              aria-label="Tìm kiếm chương trình học"
              className="w-full sm:flex-1"
              enableShortcut
            />
            <AdminSelect
              value={progStatus}
              onChange={(e) => {
                setProgStatus(e.target.value as StatusFilter);
                setProgPage(1);
              }}
              aria-label="Lọc trạng thái chương trình học"
              className="w-full sm:w-36"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Tạm ẩn</option>
            </AdminSelect>
            {hasProgFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setProgSearch("");
                  setProgStatus("");
                  setProgPage(1);
                }}
                className="w-full shrink-0 sm:w-auto"
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-semibold tracking-[0.06em] text-slate-700 uppercase">
                  <th className="w-12 px-3.5 py-3 text-center">STT</th>
                  <th className="px-3.5 py-3">Chương trình học</th>
                  <th className="w-20 px-3 py-3 text-center">Khóa học</th>
                  <th className="w-28 px-3 py-3">Trạng thái</th>
                  <th className="w-14 px-3 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={5} className="px-4 py-3.5">
                        <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                      </td>
                    </tr>
                  ))
                ) : paginatedPrograms.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        {hasProgFilters
                          ? "Không tìm thấy chương trình học phù hợp"
                          : "Chưa có chương trình học nào"}
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        {hasProgFilters
                          ? "Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm."
                          : "Nhấn \"Thêm chương trình học\" để tạo lộ trình đầu tiên (VD: Ôn TOEIC, IELTS 5.5 – 7.5)."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedPrograms.map((item, idx) => {
                    const stt = (safeProgPage - 1) * PROGRAM_PAGE_SIZE + idx + 1;
                    const isSelected = item.categoryDetailId === selectedProgramId;
                    const isBusy = busyProgramId === item.categoryDetailId;
                    const courseCount = coursesByProgramId.get(item.categoryDetailId)?.length ?? 0;

                    return (
                      <tr
                        key={item.categoryDetailId}
                        className={`transition-colors duration-150 ${
                          isSelected ? "bg-blue-50/85" : "hover:bg-white/60"
                        }`}
                      >
                        <td
                          className={`px-3.5 py-3 text-center text-xs font-medium text-slate-700 tabular-nums ${
                            isSelected ? "border-l-2 border-l-blue-700" : ""
                          }`}
                        >
                          {stt}
                        </td>
                        <td className="px-3.5 py-3">
                          <button
                            ref={(el) => {
                              programRowButtonsRef.current[item.categoryDetailId] = el;
                            }}
                            type="button"
                            onClick={() => handleSelectProgram(item.categoryDetailId, true)}
                            onKeyDown={(e) => handleProgramRowKeyDown(e, idx)}
                            aria-current={isSelected ? "true" : undefined}
                            className="group block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            <p
                              className={`font-semibold ${
                                isSelected
                                  ? "text-blue-700"
                                  : "text-slate-900 group-hover:text-blue-700"
                              }`}
                            >
                              {item.name}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-700">
                              <span className="font-mono text-[11px]">{item.code}</span>
                              <span>·</span>
                              <span className="tabular-nums">TT: {item.sortOrder}</span>
                            </p>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-center text-xs font-semibold text-slate-900 tabular-nums">
                          {courseCount}
                        </td>
                        <td className="px-3 py-3">
                          <AdminBadge variant={item.isActive ? "emerald" : "neutral"} dot>
                            {item.isActive ? "Hoạt động" : "Tạm ẩn"}
                          </AdminBadge>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <AdminRowActionMenu
                            ariaLabel={`Thao tác chương trình ${item.name}`}
                            disabled={isBusy}
                            widthClass="w-48"
                          >
                            {(close) => (
                              <div className="space-y-0.5">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    handleSelectProgram(item.categoryDetailId, true);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  Xem khóa học liên quan
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    openEditModal(item);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  Chỉnh sửa chương trình
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleToggleStatus(item);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:bg-blue-50 focus-visible:text-blue-700 focus-visible:outline-none"
                                >
                                  {item.isActive ? "Tạm ẩn chương trình" : "Kích hoạt lại"}
                                </button>
                                <div className="my-1 border-t border-slate-200/80" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setConfirmDelete(item);
                                  }}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none"
                                >
                                  Xóa chương trình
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
            page={safeProgPage}
            totalPages={progTotalPages}
            totalItems={filteredPrograms.length}
            itemLabel="chương trình"
            onPageChange={setProgPage}
          />
        </section>

        {/* RIGHT PANE: Các khóa học thuộc chương trình đang chọn */}
        <section
          ref={coursesSectionRef}
          aria-label="Khóa học thuộc chương trình"
          className="liquid-glass overflow-hidden rounded-lg xl:col-span-7"
        >
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200/75 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
                  Khóa học thuộc chương trình
                </h2>
                {selectedProgram && (
                  <AdminBadge variant="amber">{selectedProgram.name}</AdminBadge>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-700">
                {selectedProgram
                  ? selectedProgram.description ||
                    "Mỗi khóa học chứa nhiều chương học, bài học (tên, nội dung, mục tiêu, câu hỏi)."
                  : "Chọn 1 chương trình học bên trái để xem danh sách khóa học liên quan."}
              </p>
            </div>

            {selectedProgram && (
              <Link
                href={`/admin/courses/new?programDetailId=${selectedProgram.categoryDetailId}`}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:h-9"
              >
                <IconPlus className="h-3.5 w-3.5" />
                <span>Tạo khóa học</span>
              </Link>
            )}
          </div>

          <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <AdminSearchInput
              value={courseSearch}
              onChange={(e) => {
                setCourseSearch(e.target.value);
                setCoursePage(1);
              }}
              onClear={() => {
                setCourseSearch("");
                setCoursePage(1);
              }}
              disabled={!selectedProgram}
              placeholder="Tìm khóa học trong chương trình này..."
              aria-label="Tìm kiếm khóa học thuộc chương trình"
              className="w-full sm:flex-1"
              enableShortcut={false}
            />
            {courseSearch.trim() && (
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setCourseSearch("");
                  setCoursePage(1);
                }}
                className="w-full shrink-0 sm:w-auto"
              >
                Đặt lại
              </AdminButton>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/75 text-[11px] font-semibold tracking-[0.06em] text-slate-700 uppercase">
                  <th className="w-12 px-3.5 py-3 text-center">STT</th>
                  <th className="px-3.5 py-3">Khóa học</th>
                  <th className="w-28 px-3 py-3 text-center">Cấu trúc</th>
                  <th className="w-28 px-3 py-3 text-right">Học phí</th>
                  <th className="w-28 px-3 py-3">Trạng thái</th>
                  <th className="w-14 px-3 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {!selectedProgram ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        Chưa chọn chương trình học
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        Chọn 1 chương trình học ở bảng bên trái để xem các khóa học bên trong.
                      </p>
                    </td>
                  </tr>
                ) : loading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={6} className="px-4 py-3.5">
                        <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                      </td>
                    </tr>
                  ))
                ) : paginatedCourses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <p className="font-heading text-sm font-semibold text-slate-900">
                        {courseSearch.trim()
                          ? "Không có khóa học khớp từ khóa"
                          : `Chưa có khóa học nào thuộc "${selectedProgram.name}"`}
                      </p>
                      <p className="mt-1 text-xs text-slate-700">
                        {courseSearch.trim()
                          ? "Thử xóa từ khóa tìm kiếm."
                          : "Nhấn \"Tạo khóa học\" ở góc trên hoặc chỉnh sửa khóa học có sẵn để gắn vào chương trình này."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedCourses.map((course, idx) => {
                    const stt = (safeCoursePage - 1) * COURSE_PAGE_SIZE + idx + 1;
                    const badge = getCourseStatusBadge(course.status);

                    return (
                      <tr
                        key={course.courseId}
                        className="transition-colors duration-150 hover:bg-white/60"
                      >
                        <td className="px-3.5 py-3 text-center text-xs font-medium text-slate-700 tabular-nums">
                          {stt}
                        </td>
                        <td className="px-3.5 py-3">
                          <Link
                            href={`/admin/courses/${course.courseId}/content`}
                            className="font-semibold text-slate-900 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            {course.title}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                            <AdminBadge variant="indigo">{course.level}</AdminBadge>
                            {course.description && (
                              <span className="line-clamp-1 max-w-xs">{course.description}</span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center text-xs text-slate-700 tabular-nums">
                          <strong className="text-slate-900">{course.sectionCount}</strong> chương ·{" "}
                          <strong className="text-slate-900">{course.lessonCount}</strong> bài
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyVnd(course.price)}
                        </td>
                        <td className="px-3 py-3">
                          <AdminBadge variant={badge.variant} dot>
                            {badge.label}
                          </AdminBadge>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <AdminRowActionMenu
                            ariaLabel={`Thao tác khóa học ${course.title}`}
                            widthClass="w-52"
                          >
                            {(close) => (
                              <div className="space-y-0.5">
                                <Link
                                  href={`/admin/courses/${course.courseId}/content`}
                                  role="menuitem"
                                  onClick={close}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                                >
                                  Quản lý chương &amp; bài học
                                </Link>
                                <Link
                                  href={`/admin/courses/${course.courseId}/edit`}
                                  role="menuitem"
                                  onClick={close}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                                >
                                  Chỉnh sửa thông tin khóa học
                                </Link>
                                <Link
                                  href={`/courses/${course.slug}`}
                                  target="_blank"
                                  role="menuitem"
                                  onClick={close}
                                  className="flex w-full items-center rounded px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                                >
                                  Xem trang khóa học
                                </Link>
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
            page={safeCoursePage}
            totalPages={courseTotalPages}
            totalItems={selectedProgramCourses.length}
            itemLabel="khóa học"
            onPageChange={setCoursePage}
          />
        </section>
      </div>

      {/* Modal Thêm / Chỉnh sửa Chương trình học */}
      <AdminModal
        open={modalOpen}
        onClose={closeModal}
        title={editingProgram ? "Chỉnh sửa chương trình học" : "Thêm chương trình học mới"}
        subtitle="Chương trình học dùng để gom nhóm các khóa học theo lộ trình mục tiêu (VD: Ôn TOEIC, IELTS 5.5 – 7.5)."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              disabled={submitting}
              onClick={closeModal}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="submit"
              form="program-form"
              variant="primary"
              size="md"
              loading={submitting}
            >
              {editingProgram ? "Lưu thay đổi" : "Tạo chương trình"}
            </AdminButton>
          </>
        }
      >
        <form
          id="program-form"
          onSubmit={(e) => void handleSubmitProgram(e)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSubmitProgram();
            }
          }}
          className="space-y-4"
        >
          {modalError && (
            <AlertMessage
              variant="error"
              message={modalError.message}
              details={modalError.details}
              onClose={() => setModalError(null)}
            />
          )}

          <div>
            <label
              htmlFor="prog-name"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Tên chương trình học <span className="text-red-600">*</span>
            </label>
            <input
              ref={nameInputRef}
              id="prog-name"
              type="text"
              maxLength={150}
              value={form.name}
              onChange={(e) => {
                const nextName = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  name: nextName,
                  code: codeTouched ? prev.code : toProgramCode(nextName),
                }));
                if (formErrors.name) {
                  setFormErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              placeholder="VD: Ôn TOEIC, IELTS 5.5 – 7.5, Giao tiếp thực chiến"
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            {formErrors.name && <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prog-code"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Mã chương trình <span className="text-red-600">*</span>
              </label>
              <AdminInput
                id="prog-code"
                type="text"
                maxLength={50}
                value={form.code}
                onChange={(e) => {
                  setCodeTouched(true);
                  setForm((prev) => ({ ...prev, code: e.target.value }));
                  if (formErrors.code) {
                    setFormErrors((prev) => ({ ...prev, code: undefined }));
                  }
                }}
                placeholder="VD: IELTS_55_75"
                className="font-mono"
              />
              {formErrors.code ? (
                <p className="mt-1 text-xs text-red-600">{formErrors.code}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-700">
                  Chuẩn hóa: <span className="font-mono">{toProgramCode(form.code || form.name) || "—"}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="prog-sort"
                className="mb-1.5 block text-sm font-medium text-slate-900"
              >
                Thứ tự hiển thị
              </label>
              <AdminInput
                id="prog-sort"
                type="number"
                min={0}
                max={100000}
                value={form.sortOrder}
                onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="prog-description"
              className="mb-1.5 block text-sm font-medium text-slate-900"
            >
              Mô tả chương trình học
            </label>
            <textarea
              id="prog-description"
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Mô tả đối tượng học viên, mục tiêu đầu ra của chương trình..."
              className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-900 select-none">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-2 focus:ring-blue-700"
            />
            <span>Hiển thị chương trình trên danh mục khóa học</span>
          </label>
        </form>
      </AdminModal>

      {/* Confirm Delete Dialog */}
      <AdminConfirmDialog
        open={Boolean(confirmDelete)}
        title="Xác nhận xóa chương trình học"
        description={
          confirmDelete
            ? deleteProgramCourseCount > 0
              ? `Chương trình "${confirmDelete.name}" đang có ${deleteProgramCourseCount} khóa học liên kết. Nếu xóa, các khóa học này sẽ trở về trạng thái "Chưa gắn chương trình" (khuyến nghị dùng Tạm ẩn nếu chỉ muốn ngừng hiển thị). Bạn vẫn muốn xóa?`
              : `Bạn có chắc muốn xóa chương trình học "${confirmDelete.name}" (${confirmDelete.code})? Thao tác này không thể hoàn tác.`
            : ""
        }
        confirmLabel="Xóa chương trình"
        cancelLabel="Hủy"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
