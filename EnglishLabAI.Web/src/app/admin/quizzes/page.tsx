"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminExamSessionModal,
  AdminMetricStrip,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  AdminTableContainer,
  AdminTableSkeleton,
  IconPlus,
  useAdminToast,
} from "@/components/admin";
import {
  ASSESSMENT_TYPE_OPTIONS,
  SESSION_STATE_OPTIONS,
  getAssessmentTypeMeta,
  getSessionStateMeta,
} from "@/lib/examSession";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminExamSessionsKpiResponse,
  AdminQuizListItemResponse,
} from "@/types";

const PAGE_SIZE = 10;

export default function AdminQuizzesPage() {
  const toast = useAdminToast();

  // Courses & Exam sessions data
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [kpi, setKpi] = useState<AdminExamSessionsKpiResponse>({
    totalSessions: 0,
    openCount: 0,
    upcomingCount: 0,
    closedCount: 0,
    draftCount: 0,
    totalAttempts: 0,
  });
  const [sessions, setSessions] = useState<AdminQuizListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [courseFilter, setCourseFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Unified Exam Session Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalQuizId, setModalQuizId] = useState<number | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<"config" | "questions">("config");

  // Busy row & Confirm dialogs
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminQuizListItemResponse | null>(null);

  useEffect(() => {
    let mounted = true;
    void courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const fetchSessions = useCallback(async () => {
    setError(null);
    try {
      const res = await quizService.getAdminQuizzes({
        courseId: courseFilter ? Number(courseFilter) : undefined,
        assessmentType: typeFilter || undefined,
        sessionState: stateFilter || undefined,
        search: search.trim() || undefined,
      });
      setKpi(res.kpi);
      setSessions(res.items);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách đợt đánh giá.").message);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, typeFilter, stateFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchSessions();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchSessions, search]);

  const totalPages = Math.max(1, Math.ceil(sessions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedSessions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return sessions.slice(start, start + PAGE_SIZE);
  }, [sessions, safePage]);

  const hasActiveFilters = Boolean(courseFilter || typeFilter || stateFilter || search.trim());

  function resetFilters() {
    setCourseFilter("");
    setTypeFilter("");
    setStateFilter("");
    setSearch("");
    setPage(1);
  }

  function openCreateModal() {
    setModalQuizId(null);
    setModalInitialTab("config");
    setModalOpen(true);
  }

  function openEditModal(quizId: number, initialTab: "config" | "questions" = "config") {
    setModalQuizId(quizId);
    setModalInitialTab(initialTab);
    setModalOpen(true);
  }

  async function handleCloneSession(quizId: number) {
    setBusyId(quizId);
    try {
      const cloned = await quizService.cloneAdminQuiz(quizId);
      toast.success(`Đã nhân bản thành đợt mới: "${cloned.title}" (Bản nháp).`);
      await fetchSessions();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể nhân bản đợt đánh giá.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickToggleStatus(item: AdminQuizListItemResponse) {
    const nextStatus = item.status === "Published" ? "Archived" : "Published";
    setBusyId(item.quizId);
    try {
      await quizService.changeAdminQuizStatus(item.quizId, nextStatus);
      toast.success(
        nextStatus === "Published"
          ? `Đã mở xuất bản đợt "${item.title}".`
          : `Đã đóng đợt đánh giá "${item.title}".`,
      );
      await fetchSessions();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật trạng thái đợt đánh giá.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.quizId);
    try {
      const res = await quizService.deleteAdminQuiz(deleteTarget.quizId);
      toast.success(res.message || "Đã xóa đợt đánh giá.");
      setDeleteTarget(null);
      await fetchSessions();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa đợt đánh giá.").message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý Đợt thi & Đánh giá"
        description="Thiết lập quy chế, lịch mở–đóng, gắn theo từng chương học, bốc đề từ ngân hàng câu hỏi đã duyệt và theo dõi bảng điểm."
        actions={
          <div className="flex items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              onClick={() => void fetchSessions()}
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
              <IconPlus className="h-3.5 w-3.5" />
              <span>Tạo đợt đánh giá</span>
            </AdminButton>
          </div>
        }
      />

      {/* 4 KPI Strip */}
      <AdminMetricStrip
        ariaLabel="Tổng quan đợt đánh giá"
        items={[
          {
            label: "Tổng đợt đánh giá",
            value: kpi.totalSessions,
            subtext: `${kpi.draftCount} bản nháp · ${kpi.closedCount} đã kết thúc`,
            tone: "blue",
            onClick: () => {
              setStateFilter("");
              setPage(1);
            },
          },
          {
            label: "Đang mở thi",
            value: kpi.openCount,
            subtext: "Học viên đang có thể dự thi",
            tone: "emerald",
            onClick: () => {
              setStateFilter((prev) => (prev === "Open" ? "" : "Open"));
              setPage(1);
            },
          },
          {
            label: "Sắp diễn ra",
            value: kpi.upcomingCount,
            subtext: "Đã lên lịch mở thi tự động",
            tone: "amber",
            onClick: () => {
              setStateFilter((prev) => (prev === "Upcoming" ? "" : "Upcoming"));
              setPage(1);
            },
          },
          {
            label: "Tổng lượt dự thi",
            value: kpi.totalAttempts,
            subtext: "Tổng bài đã nộp toàn hệ thống",
            tone: "slate",
          },
        ]}
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Multi-Dimensional Filter Bar */}
      <section className="liquid-glass rounded-lg p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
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
              placeholder="Tìm tên đợt thi, chương hoặc khóa học..."
            />
          </div>

          <div className="lg:col-span-3">
            <AdminSelect
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo khóa học"
            >
              <option value="">Tất cả khóa học</option>
              {courses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.title}
                </option>
              ))}
            </AdminSelect>
          </div>

          <div className="lg:col-span-2">
            <AdminSelect
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo loại đợt"
            >
              <option value="">Tất cả loại đợt</option>
              {ASSESSMENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AdminSelect>
          </div>

          <div className="lg:col-span-2">
            <AdminSelect
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo trạng thái đợt"
            >
              <option value="">Tất cả trạng thái</option>
              {SESSION_STATE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AdminSelect>
          </div>

          <div className="flex items-center justify-end lg:col-span-1">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={!hasActiveFilters}
              onClick={resetFilters}
              className="w-full"
            >
              Đặt lại
            </AdminButton>
          </div>
        </div>
      </section>

      {/* Main Exam Sessions Table */}
      {loading ? (
        <AdminTableSkeleton rows={6} columns={7} />
      ) : sessions.length === 0 ? (
        <div className="liquid-glass rounded-lg">
          <AdminEmptyState
            title="Chưa tìm thấy đợt đánh giá nào"
            description={
              hasActiveFilters
                ? "Thử xóa bộ lọc hoặc từ khóa tìm kiếm để xem tất cả các đợt đánh giá."
                : "Tạo đợt thi mới, thiết lập quy chế và bốc câu hỏi đã duyệt từ ngân hàng để bắt đầu."
            }
            action={
              hasActiveFilters ? (
                <AdminButton type="button" variant="secondary" onClick={resetFilters}>
                  Xóa bộ lọc
                </AdminButton>
              ) : (
                <AdminButton type="button" variant="primary" onClick={openCreateModal}>
                  Tạo đợt đánh giá đầu tiên
                </AdminButton>
              )
            }
          />
        </div>
      ) : (
        <AdminTableContainer
          footer={
            <AdminPagination
              page={safePage}
              totalPages={totalPages}
              totalItems={sessions.length}
              itemLabel="đợt đánh giá"
              onPageChange={setPage}
            />
          }
        >
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
            <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
              <tr>
                <th className="w-12 px-4 py-3 text-center">STT</th>
                <th className="px-4 py-3">Đợt đánh giá · Khóa &amp; Chương</th>
                <th className="px-4 py-3">Lịch mở – đóng</th>
                <th className="px-4 py-3">Cấu hình</th>
                <th className="px-4 py-3">Tiến độ thi</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {pagedSessions.map((item, idx) => {
                const stt = (safePage - 1) * PAGE_SIZE + idx + 1;
                const typeMeta = getAssessmentTypeMeta(item.assessmentType);
                const stateMeta = getSessionStateMeta(item.sessionState);
                const isBusy = busyId === item.quizId;

                return (
                  <tr key={item.quizId} className="transition-colors hover:bg-white/60">
                    <td className="px-4 py-3.5 text-center text-xs font-semibold text-slate-600 tabular-nums">
                      {stt}
                    </td>

                    <td className="max-w-[320px] px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AdminBadge variant={typeMeta.variant}>{typeMeta.label}</AdminBadge>
                        {item.isRequiredForCertificate && (
                          <AdminBadge variant="amber">Bắt buộc chứng chỉ</AdminBadge>
                        )}
                      </div>
                      <Link
                        href={`/admin/quizzes/${item.quizId}/results`}
                        className="mt-1 block truncate font-heading text-sm font-semibold text-slate-900 hover:text-blue-700"
                        title={item.title}
                      >
                        {item.title}
                      </Link>
                      <p className="truncate text-xs text-slate-600" title={item.courseTitle}>
                        <Link
                          href={`/admin/courses/${item.courseId}/content`}
                          className="hover:text-blue-700 hover:underline"
                        >
                          {item.courseTitle}
                        </Link>
                      </p>
                      {(item.sectionTitle || item.lessonTitle) && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {item.sectionTitle ? `Chương: ${item.sectionTitle}` : ""}
                          {item.sectionTitle && item.lessonTitle ? " · " : ""}
                          {item.lessonTitle ? `Bài: ${item.lessonTitle}` : ""}
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                      <div>
                        <span className="text-slate-500">Mở:</span>{" "}
                        {item.openAt ? formatDateTime(item.openAt) : "Mở ngay"}
                      </div>
                      <div className="mt-0.5">
                        <span className="text-slate-500">Đóng:</span>{" "}
                        {item.closeAt ? formatDateTime(item.closeAt) : "Không giới hạn"}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                      <div className="font-medium text-slate-900">
                        {item.questionCount} câu ·{" "}
                        {item.durationMinutes ? `${item.durationMinutes} phút` : "Không giới hạn"}
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        Đạt ≥ {item.passScore}% ·{" "}
                        {item.maxAttempts > 0
                          ? `Tối đa ${item.maxAttempts} lượt`
                          : "Không giới hạn lượt"}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-xs tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {item.participatedStudentCount} thí sinh ({item.attemptCount} lượt)
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        Tỷ lệ đạt:{" "}
                        <strong
                          className={
                            item.participatedStudentCount > 0
                              ? item.passRatePercent >= 50
                                ? "text-emerald-700"
                                : "text-red-600"
                              : "text-slate-500"
                          }
                        >
                          {item.participatedStudentCount > 0 ? `${item.passRatePercent}%` : "—"}
                        </strong>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <AdminBadge variant={stateMeta.variant} dot>
                        {stateMeta.label}
                      </AdminBadge>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Link
                          href={`/admin/quizzes/${item.quizId}/results`}
                          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white/85 px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-700/50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          Kết quả
                        </Link>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(item.quizId, "config")}
                          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white/85 px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          Soạn đề
                        </button>

                        <AdminRowActionMenu
                          ariaLabel={`Thao tác cho đợt ${item.title}`}
                          disabled={isBusy}
                          widthClass="w-52"
                        >
                          {(close) => (
                            <div className="py-1 text-xs">
                              <Link
                                href={`/admin/quizzes/${item.quizId}/results`}
                                onClick={close}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Kết quả &amp; Thí sinh
                              </Link>
                              <Link
                                href={`/admin/courses/${item.courseId}/content`}
                                onClick={close}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Mở chi tiết khóa học
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  openEditModal(item.quizId, "config");
                                }}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Soạn đề &amp; Quy chế
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  void handleCloneSession(item.quizId);
                                }}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Nhân bản sang đợt mới
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  void handleQuickToggleStatus(item);
                                }}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                {item.status === "Published"
                                  ? "Đóng đợt nhanh (Lưu trữ)"
                                  : "Mở xuất bản đợt thi"}
                              </button>
                              <div className="my-1 border-t border-slate-200/80" />
                              <button
                                type="button"
                                disabled={item.attemptCount > 0}
                                title={
                                  item.attemptCount > 0
                                    ? "Đợt đã có thí sinh nộp bài nên không thể xóa cứng"
                                    : "Xóa vĩnh viễn đợt đánh giá"
                                }
                                onClick={() => {
                                  close();
                                  setDeleteTarget(item);
                                }}
                                className="block w-full px-3 py-2 text-left font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                Xóa đợt đánh giá
                              </button>
                            </div>
                          )}
                        </AdminRowActionMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </AdminTableContainer>
      )}

      {/* Modal Soạn đề & Quy chế Đợt đánh giá dùng chung */}
      <AdminExamSessionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        quizId={modalQuizId}
        initialTab={modalInitialTab}
        defaultCourseId={courseFilter ? Number(courseFilter) : null}
        courses={courses}
        onSaved={fetchSessions}
      />

      {/* Confirm Delete Dialog */}
      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa đợt đánh giá"
        description={
          deleteTarget
            ? `Bạn có chắc chắn muốn xóa vĩnh viễn đợt đánh giá "${deleteTarget.title}"? Thao tác này không thể hoàn tác.`
            : ""
        }
        confirmLabel="Xóa vĩnh viễn"
        cancelLabel="Hủy"
        variant="danger"
        loading={busyId === deleteTarget?.quizId}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
