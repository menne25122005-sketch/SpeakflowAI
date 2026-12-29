"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  IconBookOpen,
  IconCopy,
  IconExternalLink,
  IconPlus,
  useAdminToast,
} from "@/components/admin";
import {
  DEFAULT_COURSE_LEVEL_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { formatCurrencyVnd, formatDateTime, parseApiError } from "@/lib/format";
import { categoryService, courseService } from "@/services";
import type {
  AdminCourseDetailResponse,
  AdminCourseListItemResponse,
  CategoryDetailItemResponse,
  CourseStatus,
} from "@/types";

const PAGE_SIZE = 10;

type ConfirmAction =
  | { type: "clone"; course: AdminCourseListItemResponse }
  | { type: "delete"; course: AdminCourseListItemResponse };

function getStatusBadge(status: CourseStatus): {
  label: string;
  variant: "emerald" | "amber" | "neutral";
} {
  switch (status) {
    case "Published":
      return { label: "Hiển thị", variant: "emerald" };
    case "Hidden":
      return { label: "Đã ẩn", variant: "neutral" };
    default:
      return { label: "Bản nháp", variant: "amber" };
  }
}

export default function AdminCoursesPage() {
  const router = useRouter();
  const toast = useAdminToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CourseStatus | "">("");
  const [levelFilter, setLevelFilter] = useState("");
  const { options: levelOptions } = useCategoryOptions(
    "COURSE_LEVEL",
    DEFAULT_COURSE_LEVEL_OPTIONS,
  );
  const [programFilter, setProgramFilter] = useState("");
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [page, setPage] = useState(1);

  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  // Course Detail Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailCourse, setDetailCourse] = useState<AdminCourseDetailResponse | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  async function openDetailModal(courseId: number) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailCourse(null);
    setDetailError(null);
    try {
      const detail = await courseService.getAdminCourseDetail(courseId);
      setDetailCourse(detail);
    } catch (err) {
      setDetailError(parseApiError(err, "Không thể tải thông tin chi tiết khóa học.").message);
    } finally {
      setDetailLoading(false);
    }
  }

  const loadCourses = useCallback(
    async (
      qSearch: string,
      qStatus: CourseStatus | "",
      qLevel: string,
      qProgramId: string,
    ) => {
      setLoading(true);
      setError(null);
      try {
        const items = await courseService.getAdminCourses({
          search: qSearch.trim() || undefined,
          statusFilter: qStatus || undefined,
          levelFilter: qLevel || undefined,
          programDetailId: qProgramId ? Number(qProgramId) : undefined,
        });
        setCourses(items);
        setPage(1);
      } catch (err) {
        const parsed = parseApiError(err, "Không thể tải danh sách khóa học.");
        setError({ message: parsed.message, details: parsed.details });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    categoryService
      .getPublicDetailsByCode("COURSE_PROGRAM")
      .then((items) => {
        if (active) setPrograms(items);
      })
      .catch(() => {
        // Không ảnh hưởng trang nếu chưa có chương trình học
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCourses(search, statusFilter, levelFilter, programFilter);
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [search, statusFilter, levelFilter, programFilter, loadCourses]);

  const totalPages = Math.max(1, Math.ceil(courses.length / PAGE_SIZE));
  const pagedCourses = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return courses.slice(start, start + PAGE_SIZE);
  }, [courses, page]);

  const courseStats = useMemo(() => {
    const total = courses.length;
    const published = courses.filter((c) => c.status === "Published").length;
    const draft = courses.filter((c) => c.status === "Draft").length;
    const hidden = courses.filter((c) => c.status === "Hidden").length;
    return { total, published, draft, hidden };
  }, [courses]);

  const hasFilters = Boolean(search.trim() || statusFilter || levelFilter || programFilter);

  function handleReset() {
    setSearch("");
    setStatusFilter("");
    setLevelFilter("");
    setProgramFilter("");
  }

  async function handleChangeStatus(courseId: number, newStatus: CourseStatus) {
    setBusyId(courseId);
    setError(null);
    try {
      await courseService.changeCourseStatus(courseId, { status: newStatus });
      toast.success(
        newStatus === "Published"
          ? "Đã xuất bản khóa học công khai."
          : "Đã ẩn khóa học khỏi danh mục công khai (học viên cũ vẫn giữ quyền học).",
      );
      await loadCourses(search, statusFilter, levelFilter, programFilter);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể đổi trạng thái khóa học.");
      setError({ message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmExecute() {
    if (!confirmAction) return;
    const { type, course } = confirmAction;
    setBusyId(course.courseId);
    setError(null);

    try {
      if (type === "clone") {
        const cloned = await courseService.cloneCourse(course.courseId);
        toast.success(`Đã nhân bản sang phiên bản nháp "${cloned.title}".`);
        setConfirmAction(null);
        router.push(`/admin/courses/${cloned.courseId}/content`);
      } else {
        await courseService.deleteCourse(course.courseId);
        toast.success(`Đã xóa khóa học "${course.title}".`);
        setConfirmAction(null);
        await loadCourses(search, statusFilter, levelFilter, programFilter);
      }
    } catch (err) {
      const parsed = parseApiError(
        err,
        type === "clone" ? "Không thể nhân bản khóa học." : "Không thể xóa khóa học.",
      );
      setError({ message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
      setConfirmAction(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý khóa học"
        description="Tạo mới, chỉnh sửa giáo trình, xuất bản/ẩn và nhân bản phiên bản khóa học LMS."
        actions={
          <div className="flex items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadCourses(search, statusFilter, levelFilter, programFilter)}
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
            >
              Làm mới
            </AdminButton>
            <Link
              href="/admin/courses/new"
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:h-9 sm:min-h-9"
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Tạo khóa học mới</span>
            </Link>
          </div>
        }
      />

      {/* Dải KPI 1 khối phẳng đồng nhất */}
      <AdminMetricStrip
        ariaLabel="Thống kê khóa học"
        items={[
          {
            label: "Tổng khóa học",
            value: loading ? "—" : courseStats.total,
            subtext: "Toàn bộ khóa học theo bộ lọc",
            tone: "blue",
          },
          {
            label: "Đang xuất bản",
            value: loading ? "—" : courseStats.published,
            subtext: "Hiển thị trên danh mục công khai",
            tone: "emerald",
          },
          {
            label: "Bản nháp (Draft)",
            value: loading ? "—" : courseStats.draft,
            subtext: "Đang biên soạn giáo trình",
            tone: "amber",
          },
          {
            label: "Đã ẩn (Hidden)",
            value: loading ? "—" : courseStats.hidden,
            subtext: "Ngừng bán mới, giữ quyền HV cũ",
            tone: "slate",
          },
        ]}
      />

      {error && (
        <AlertMessage
          variant="error"
          message={error.message}
          details={error.details}
          onClose={() => setError(null)}
        />
      )}

      {/* Khối dữ liệu thống nhất: Header + Bộ lọc liền khối + Bảng luôn hiện + Footer phân trang */}
      <section
        aria-label="Danh sách khóa học"
        className="liquid-glass overflow-hidden rounded-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
              Danh sách khóa học
            </h2>
            <p className="mt-0.5 text-xs text-slate-700">
              Tìm kiếm theo tên/slug hoặc lọc nhanh theo chương trình học, trạng thái và trình độ.
            </p>
          </div>
          <AdminBadge variant="indigo">{courses.length} khóa học</AdminBadge>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <AdminSearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
            placeholder="Tìm tên hoặc slug khóa học..."
            aria-label="Tìm tên hoặc slug khóa học"
            className="w-full sm:min-w-[220px] sm:flex-1"
          />
          <AdminSelect
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            aria-label="Lọc theo chương trình học"
            className="w-full sm:w-48"
          >
            <option value="">Tất cả chương trình</option>
            {programs.map((prog) => (
              <option key={prog.categoryDetailId} value={prog.categoryDetailId}>
                {prog.name}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CourseStatus | "")}
            aria-label="Lọc theo trạng thái"
            className="w-full sm:w-44"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Draft">Draft (Nháp)</option>
            <option value="Published">Published (Xuất bản)</option>
            <option value="Hidden">Hidden (Đã ẩn)</option>
          </AdminSelect>
          <AdminSelect
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Lọc theo trình độ"
            className="w-full sm:w-44"
          >
            <option value="">Tất cả trình độ</option>
            {levelOptions.map((lv) => (
              <option key={lv.value} value={lv.value}>
                {lv.label}
              </option>
            ))}
          </AdminSelect>
          {hasFilters && (
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              onClick={handleReset}
              className="w-full shrink-0 sm:w-auto"
            >
              Đặt lại
            </AdminButton>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full divide-y divide-slate-200/80 text-left text-sm">
            <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
              <tr>
                <th className="w-10 px-2.5 py-3 text-center">STT</th>
                <th className="min-w-[210px] px-2.5 py-3">Khóa học</th>
                <th className="whitespace-nowrap px-2.5 py-3">Chương trình</th>
                <th className="whitespace-nowrap px-2.5 py-3 text-right">Học phí</th>
                <th className="whitespace-nowrap px-2.5 py-3 text-center">Cấu trúc</th>
                <th className="whitespace-nowrap px-2.5 py-3 text-center">Học viên</th>
                <th className="whitespace-nowrap px-2.5 py-3 text-center">Trạng thái</th>
                <th className="whitespace-nowrap px-2.5 py-3">Ngày tạo</th>
                <th className="w-16 whitespace-nowrap px-2.5 py-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-xs">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={9} className="px-3 py-4">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-200/60" />
                    </td>
                  </tr>
                ))
              ) : pagedCourses.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-900">
                      {hasFilters ? "Không tìm thấy khóa học phù hợp" : "Chưa có khóa học nào"}
                    </p>
                    <p className="mt-1 text-xs text-slate-700">
                      {hasFilters
                        ? "Thử đổi từ khóa tìm kiếm hoặc bấm Đặt lại bộ lọc."
                        : "Nhấn \"Tạo khóa học mới\" ở góc trên bên phải để bắt đầu xây dựng giáo trình."}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedCourses.map((course, idx) => {
                  const stt = (page - 1) * PAGE_SIZE + idx + 1;
                  const enrolled = course.enrolledCount ?? course.enrollmentCount;
                  const completed = course.completedCount ?? 0;
                  const inProgress = course.inProgressCount ?? Math.max(0, enrolled - completed);
                  const statusBadge = getStatusBadge(course.status);
                  const shortDescription = course.description?.trim();
                  const formattedCreatedAt = formatDateTime(course.createdAt);
                  const [createdTime, createdDate] = formattedCreatedAt.split(" ");

                  return (
                    <tr
                      key={course.courseId}
                      tabIndex={0}
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (target?.closest("a, button, [role='menu'], [role='menuitem']")) {
                          return;
                        }
                        if (window.getSelection()?.toString().trim()) {
                          return;
                        }
                        router.push(`/admin/courses/${course.courseId}/content`);
                      }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget || e.nativeEvent.isComposing) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          router.push(`/admin/courses/${course.courseId}/content`);
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-blue-50/35 focus-visible:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
                    >
                      <td className="px-2.5 py-3.5 text-center font-semibold text-slate-500 tabular-nums">
                        {stt}
                      </td>

                      <td className="max-w-[290px] px-2.5 py-3.5">
                        <div className="flex items-start gap-2.5">
                          {course.thumbnailUrl ? (
                            <img
                              src={course.thumbnailUrl}
                              alt={course.title}
                              className="h-10 w-14 shrink-0 rounded-md border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md border border-blue-200 bg-blue-50 px-1 text-center text-[10px] font-bold leading-tight text-blue-700">
                              <span className="truncate">{course.level}</span>
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/admin/courses/${course.courseId}/content`}
                              className="line-clamp-1 text-sm font-semibold text-slate-900 transition hover:text-blue-700"
                              title={course.title}
                            >
                              {course.title}
                            </Link>
                            <p
                              className={`mt-0.5 line-clamp-2 text-xs leading-snug ${shortDescription ? "text-slate-500" : "italic text-slate-400"
                                }`}
                              title={shortDescription || undefined}
                            >
                              {shortDescription || "Chưa có mô tả ngắn"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          {course.programName && (
                            <AdminBadge variant="amber" className="max-w-[130px] truncate">
                              {course.programName}
                            </AdminBadge>
                          )}
                          <AdminBadge variant="indigo">{course.level}</AdminBadge>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatCurrencyVnd(course.price)}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-center text-slate-600 tabular-nums">
                        <div className="flex flex-col items-center leading-tight">
                          <span>
                            <strong className="font-semibold text-slate-800">{course.sectionCount}</strong> chương
                          </span>
                          <span className="mt-0.5">
                            <strong className="font-semibold text-slate-800">{course.lessonCount}</strong> bài
                          </span>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-center">
                        <Link
                          href={`/admin/courses/${course.courseId}/content?tab=students`}
                          title="Mở quản lý học viên & thông báo của khóa học này"
                          className="inline-flex flex-col items-center gap-1 rounded-md px-1.5 py-1 transition hover:bg-blue-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          {enrolled > 0 ? (
                            <>
                              <AdminBadge variant="amber">{inProgress} đang học</AdminBadge>
                              <AdminBadge variant="emerald">{completed} hoàn thành</AdminBadge>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-blue-700 hover:underline">
                              0 học viên
                            </span>
                          )}
                        </Link>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-center">
                        <AdminBadge variant={statusBadge.variant} dot className="whitespace-nowrap">
                          {statusBadge.label}
                        </AdminBadge>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-slate-700 tabular-nums">
                        {createdDate ? (
                          <div className="leading-tight">
                            <p className="font-medium text-slate-800">{createdDate}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{createdTime}</p>
                          </div>
                        ) : (
                          formattedCreatedAt
                        )}
                      </td>

                      <td
                        className="px-2.5 py-3.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <AdminRowActionMenu
                          ariaLabel={`Thao tác với khóa học ${course.title}`}
                          disabled={busyId === course.courseId}
                          widthClass="w-56"
                        >
                          {(close) => (
                            <div className="space-y-0.5 text-left text-xs">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void openDetailModal(course.courseId);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <span>Xem chi tiết khóa học</span>
                              </button>

                              <Link
                                href={`/admin/courses/${course.courseId}/edit`}
                                role="menuitem"
                                onClick={close}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <span>Chỉnh sửa thông tin</span>
                              </Link>

                              <Link
                                href={`/admin/courses/${course.courseId}/content`}
                                role="menuitem"
                                onClick={close}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                              >
                                <IconBookOpen className="h-3.5 w-3.5 shrink-0" />
                                <span>Quản lý chương và bài học</span>
                              </Link>

                              <Link
                                href={`/admin/courses/${course.courseId}/content?tab=students`}
                                role="menuitem"
                                onClick={close}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                              >
                                <span>Học viên &amp; Thông báo ({enrolled})</span>
                              </Link>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  setConfirmAction({ type: "clone", course });
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <IconCopy className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                                <span>Nhân bản phiên bản mới</span>
                              </button>

                              <div className="my-1 border-t border-slate-100" />

                              {course.status !== "Published" ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleChangeStatus(course.courseId, "Published");
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-emerald-700 transition hover:bg-emerald-50"
                                >
                                  <span>Hiện khóa học</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleChangeStatus(course.courseId, "Hidden");
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-amber-700 transition hover:bg-amber-50"
                                >
                                  <span>Ẩn khóa học</span>
                                </button>
                              )}

                              <button
                                type="button"
                                role="menuitem"
                                disabled={enrolled > 0}
                                title={
                                  enrolled > 0
                                    ? "Khóa học đã có học viên đăng ký, không thể xóa để bảo toàn tiến độ."
                                    : undefined
                                }
                                onClick={() => {
                                  close();
                                  setConfirmAction({ type: "delete", course });
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
                              >
                                <span>Xóa khóa học</span>
                                {enrolled > 0 && (
                                  <span className="text-[10px] font-normal text-slate-400">
                                    Đã có HV
                                  </span>
                                )}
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
          page={page}
          totalPages={totalPages}
          totalItems={courses.length}
          itemLabel="khóa học"
          onPageChange={setPage}
        />
      </section>

      {/* Course Detail Modal */}
      <AdminModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailCourse ? detailCourse.title : "Chi tiết khóa học"}
        subtitle={detailCourse ? `Mã #${detailCourse.courseId} · /${detailCourse.slug}` : undefined}
        maxWidthClass="max-w-2xl"
        footer={
          detailCourse ? (
            <>
              {detailCourse.status === "Published" && (
                <Link
                  href={`/courses/${detailCourse.slug}`}
                  target="_blank"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <IconExternalLink className="h-3.5 w-3.5" />
                  <span>Trang công khai</span>
                </Link>
              )}
              <Link
                href={`/admin/courses/${detailCourse.courseId}/edit`}
                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Chỉnh sửa thông tin
              </Link>
              <Link
                href={`/admin/courses/${detailCourse.courseId}/content`}
                className="inline-flex h-9 items-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Quản lý chương &amp; bài học
              </Link>
            </>
          ) : (
            <AdminButton type="button" variant="secondary" onClick={() => setDetailOpen(false)}>
              Đóng
            </AdminButton>
          )
        }
      >
        {detailLoading ? (
          <div className="space-y-3 py-4">
            <div className="h-40 animate-pulse rounded-md bg-slate-100" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
          </div>
        ) : detailError ? (
          <AlertMessage variant="error" message={detailError} />
        ) : detailCourse ? (
          <div className="space-y-5 text-sm">
            <div className="flex flex-col gap-4 sm:flex-row">
              {detailCourse.thumbnailUrl ? (
                <img
                  src={detailCourse.thumbnailUrl}
                  alt={detailCourse.title}
                  className="h-32 w-full shrink-0 rounded-md border border-slate-200 object-cover sm:w-52"
                />
              ) : (
                <div className="flex h-32 w-full shrink-0 items-center justify-center rounded-md border border-blue-100 bg-blue-50 text-xs font-bold text-blue-700 sm:w-52">
                  {detailCourse.level}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <AdminBadge variant="indigo">{detailCourse.level}</AdminBadge>
                  <AdminBadge variant={getStatusBadge(detailCourse.status).variant} dot>
                    {getStatusBadge(detailCourse.status).label}
                  </AdminBadge>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-slate-500">Học phí</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {formatCurrencyVnd(detailCourse.price)}
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-slate-500">Học viên đăng ký</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {detailCourse.enrolledCount ?? 0} học viên
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-500">
                  <p>Ngày tạo: {formatDateTime(detailCourse.createdAt)}</p>
                  {detailCourse.updatedAt && (
                    <p>Cập nhật gần nhất: {formatDateTime(detailCourse.updatedAt)}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Mô tả khóa học
              </h3>
              <p className="whitespace-pre-line rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700">
                {detailCourse.description?.trim() || "Chưa có mô tả cho khóa học này."}
              </p>
            </div>

            {detailCourse.objectives?.trim() && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Mục tiêu &amp; Chuẩn đầu ra
                </h3>
                <p className="whitespace-pre-line rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700">
                  {detailCourse.objectives}
                </p>
              </div>
            )}
          </div>
        ) : null}
      </AdminModal>

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction?.type === "clone"
            ? "Nhân bản khóa học sang phiên bản mới?"
            : "Xác nhận xóa khóa học?"
        }
        description={
          confirmAction?.type === "clone"
            ? `Hệ thống sẽ sao chép toàn bộ khung chương/bài học của "${confirmAction.course.title}" sang một bản nháp (Draft) mới mà không ảnh hưởng học viên hiện tại.`
            : confirmAction
              ? `Xóa vĩnh viễn khóa học "${confirmAction.course.title}" cùng toàn bộ chương và bài học bên trong? Thao tác này không thể hoàn tác.`
              : ""
        }
        confirmLabel={confirmAction?.type === "clone" ? "Nhân bản ngay" : "Xóa khóa học"}
        variant={confirmAction?.type === "clone" ? "primary" : "danger"}
        loading={confirmAction !== null && busyId === confirmAction.course.courseId}
        onConfirm={() => void handleConfirmExecute()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
