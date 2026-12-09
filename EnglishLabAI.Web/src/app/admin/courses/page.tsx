"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  COURSE_LEVELS,
  formatCurrencyVnd,
  parseApiError,
} from "@/lib/format";
import { courseService } from "@/services";
import type { AdminCourseListItemResponse, CourseStatus } from "@/types";

export default function AdminCoursesPage() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CourseStatus | "">("");
  const [levelFilter, setLevelFilter] = useState("");

  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    message: string;
    details?: string[];
  } | null>(null);

  const loadCourses = useCallback(
    async (qSearch: string, qStatus: CourseStatus | "", qLevel: string) => {
      setLoading(true);
      try {
        const items = await courseService.getAdminCourses({
          search: qSearch.trim() || undefined,
          statusFilter: qStatus || undefined,
          levelFilter: qLevel || undefined,
        });
        setCourses(items);
      } catch (err) {
        const parsed = parseApiError(err, "Không thể tải danh sách khóa học.");
        setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadCourses("", "", "");
  }, [loadCourses]);

  function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    void loadCourses(search, statusFilter, levelFilter);
  }

  function handleReset() {
    setSearch("");
    setStatusFilter("");
    setLevelFilter("");
    void loadCourses("", "", "");
  }

  async function handleChangeStatus(courseId: number, newStatus: CourseStatus) {
    setBusyId(courseId);
    setFeedback(null);
    try {
      await courseService.changeCourseStatus(courseId, { status: newStatus });
      setFeedback({
        variant: "success",
        message:
          newStatus === "Published"
            ? "Đã xuất bản khóa học công khai."
            : "Đã ẩn khóa học khỏi danh mục công khai (học viên cũ vẫn giữ quyền học).",
      });
      await loadCourses(search, statusFilter, levelFilter);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể đổi trạng thái khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setBusyId(null);
    }
  }

  async function handleClone(course: AdminCourseListItemResponse) {
    if (
      !window.confirm(
        `Nhân bản khóa học "${course.title}" sang một phiên bản bản nháp (Draft) mới để chỉnh sửa giáo trình mà không ảnh hưởng học viên hiện tại?`,
      )
    ) {
      return;
    }

    setBusyId(course.courseId);
    setFeedback(null);
    try {
      const cloned = await courseService.cloneCourse(course.courseId);
      router.push(`/admin/courses/${cloned.courseId}/content`);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể nhân bản khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(course: AdminCourseListItemResponse) {
    if (
      !window.confirm(
        `Xác nhận xóa khóa học "${course.title}" và toàn bộ chương/bài học bên trong?`,
      )
    ) {
      return;
    }

    setBusyId(course.courseId);
    setFeedback(null);
    try {
      await courseService.deleteCourse(course.courseId);
      setFeedback({ variant: "success", message: `Đã xóa khóa học "${course.title}".` });
      await loadCourses(search, statusFilter, levelFilter);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý khóa học</h1>
          <p className="mt-1 text-sm text-slate-600">
            Tạo mới, chỉnh sửa, xuất bản/ẩn và quản lý nội dung chương trình học.
          </p>
        </div>
        <Link
          href="/admin/courses/new"
          className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-800"
        >
          + Tạo khóa học mới
        </Link>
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
        <div className="md:col-span-5">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Tìm tên hoặc slug</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập tên khóa học..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Trạng thái</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CourseStatus | "")}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">Tất cả</option>
            <option value="Draft">Nháp (Draft)</option>
            <option value="Published">Xuất bản (Published)</option>
            <option value="Hidden">Đã ẩn (Hidden)</option>
          </select>
        </div>
        <div className="md:col-span-3">
          <label className="mb-1 block text-xs font-semibold text-slate-700">Trình độ</label>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="">Tất cả</option>
            {COURSE_LEVELS.map((lv) => (
              <option key={lv} value={lv}>
                {lv}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2 md:col-span-2">
          <button
            type="submit"
            className="flex-1 rounded-xl bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
          >
            Lọc
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Đặt lại
          </button>
        </div>
      </form>

      {/* Courses Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Khóa học</th>
                <th className="px-4 py-3">Trình độ</th>
                <th className="px-4 py-3 text-right">Giá bán</th>
                <th className="px-4 py-3 text-center">Nội dung</th>
                <th className="px-4 py-3 text-center">Học viên</th>
                <th className="px-4 py-3 text-center">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Đang tải danh sách khóa học...
                  </td>
                </tr>
              ) : courses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Chưa có khóa học nào phù hợp điều kiện lọc.
                  </td>
                </tr>
              ) : (
                courses.map((course) => {
                  const enrolled = course.enrolledCount ?? course.enrollmentCount;
                  const completed = course.completedCount ?? 0;
                  const inProgress = course.inProgressCount ?? Math.max(0, enrolled - completed);
                  const displayStatus =
                    course.status === "Published"
                      ? "Đang hiển thị"
                      : course.status === "Hidden"
                        ? "Ẩn"
                        : "Bản nháp";

                  return (
                  <tr key={course.courseId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500">#{course.courseId}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {course.thumbnailUrl ? (
                          <img
                            src={course.thumbnailUrl}
                            alt={course.title}
                            className="h-10 w-16 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[10px] font-bold text-indigo-700">
                            {course.level}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{course.title}</p>
                          <p className="truncate text-xs text-slate-500">/{course.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        {course.level}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatCurrencyVnd(course.price)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-slate-600">
                      {course.sectionCount} chương · {course.lessonCount} bài
                    </td>
                    <td className="px-4 py-3 text-center">
                      {enrolled > 0 ? (
                        <div className="inline-flex flex-col items-center gap-1">
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            {inProgress} đang học
                          </span>
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            {completed} đã hoàn thành
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">Chưa có HV</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          course.status === "Published"
                            ? "bg-emerald-100 text-emerald-800"
                            : course.status === "Hidden"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {displayStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Link
                          href={`/admin/courses/${course.courseId}/content`}
                          className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Nội dung
                        </Link>
                        <Link
                          href={`/admin/courses/${course.courseId}/edit`}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Sửa
                        </Link>
                        <button
                          type="button"
                          disabled={busyId === course.courseId}
                          onClick={() => void handleClone(course)}
                          className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                        >
                          {busyId === course.courseId ? "Đang xử lý..." : "Nhân bản"}
                        </button>
                        {course.status !== "Published" ? (
                          <button
                            type="button"
                            disabled={busyId === course.courseId}
                            onClick={() => handleChangeStatus(course.courseId, "Published")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Xuất bản
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === course.courseId}
                            onClick={() => handleChangeStatus(course.courseId, "Hidden")}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Ẩn
                          </button>
                        )}
                        {enrolled === 0 && (
                          <button
                            type="button"
                            disabled={busyId === course.courseId}
                            onClick={() => handleDelete(course)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
