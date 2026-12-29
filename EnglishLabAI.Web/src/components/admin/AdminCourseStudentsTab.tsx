"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ADMIN_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatDateTime, parseApiError } from "@/lib/format";
import {
  formatScoreValue,
  getFormattedEvaluationScore,
  getGradeAdminBadgeVariant,
  getShortGradeBadgeLabel,
} from "@/lib/evaluation";
import { courseService } from "@/services";
import type {
  AdminCourseAnnouncementItem,
  AdminCourseEnrollmentItem,
  AdminCourseEnrollmentListResponse,
  CourseAnnouncementAudience,
  CourseGradeFilter,
  CourseProgressFilter,
  EnrollmentStatus,
  RealtimeNotificationPayload,
} from "@/types";
import { IconPlus } from "./AdminIcons";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminConfirmDialog,
  AdminInput,
  AdminMetricStrip,
  AdminModal,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  AdminTableSkeleton,
  type AdminBadgeVariant,
} from "./AdminUI";
import { useAdminToast } from "./AdminToast";

interface AdminCourseStudentsTabProps {
  courseId: number;
  courseTitle: string;
  onEnrollmentCountChange?: () => void;
}

const ENROLLMENT_STATUS_META: Record<
  EnrollmentStatus,
  { label: string; variant: AdminBadgeVariant }
> = {
  Active: { label: "Đang hiệu lực", variant: "emerald" },
  Pending: { label: "Chờ kích hoạt", variant: "amber" },
  Revoked: { label: "Đã thu hồi", variant: "rose" },
  Expired: { label: "Hết hạn", variant: "neutral" },
};

const AUDIENCE_LABELS: Record<CourseAnnouncementAudience, string> = {
  ALL_ACTIVE: "Tất cả đang học",
  UNDER_50_PERCENT: "Tiến độ dưới 50%",
  COMPLETED: "Đã hoàn thành 100%",
};

const AUDIENCE_BADGE_VARIANTS: Record<CourseAnnouncementAudience, AdminBadgeVariant> = {
  ALL_ACTIVE: "indigo",
  UNDER_50_PERCENT: "amber",
  COMPLETED: "emerald",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AdminCourseStudentsTab({
  courseId,
  courseTitle,
  onEnrollmentCountChange,
}: AdminCourseStudentsTabProps) {
  const toast = useAdminToast();

  // Enrollment list state
  const [data, setData] = useState<AdminCourseEnrollmentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<EnrollmentStatus | "">("");
  const [progressFilter, setProgressFilter] = useState<CourseProgressFilter | "">("");
  const [gradeFilter, setGradeFilter] = useState<CourseGradeFilter | "">("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Announcements history
  const [announcements, setAnnouncements] = useState<AdminCourseAnnouncementItem[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true);

  // Row actions state
  const [busyEnrollmentId, setBusyEnrollmentId] = useState<number | null>(null);
  const [resendingEnrollmentId, setResendingEnrollmentId] = useState<number | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<{
    item: AdminCourseEnrollmentItem;
    nextStatus: EnrollmentStatus;
  } | null>(null);
  const [statusReason, setStatusReason] = useState("");

  // Announcement Modal state
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [announcementAudience, setAnnouncementAudience] =
    useState<CourseAnnouncementAudience>("ALL_ACTIVE");
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);

  const titleInputRef = useRef<HTMLInputElement>(null);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const reloadEnrollments = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await courseService.getCourseEnrollments(courseId, {
        status: statusFilter || undefined,
        progressFilter: progressFilter || undefined,
        gradeFilter: gradeFilter || undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize,
      });
      setData(response);
    } catch (error) {
      const parsed = parseApiError(error, "Không thể tải danh sách học viên đăng ký khóa học.");
      setErrorMessage(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [courseId, statusFilter, progressFilter, gradeFilter, debouncedSearch, page]);

  const reloadAnnouncements = useCallback(async () => {
    setLoadingAnnouncements(true);
    try {
      const list = await courseService.getCourseAnnouncements(courseId);
      setAnnouncements(list);
    } catch {
      // keep silent if empty or transient
    } finally {
      setLoadingAnnouncements(false);
    }
  }, [courseId]);

  useEffect(() => {
    let cancelled = false;
    void courseService
      .getCourseEnrollments(courseId, {
        status: statusFilter || undefined,
        progressFilter: progressFilter || undefined,
        gradeFilter: gradeFilter || undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize,
      })
      .then((response) => {
        if (cancelled) return;
        setErrorMessage(null);
        setData(response);
      })
      .catch((error) => {
        if (cancelled) return;
        const parsed = parseApiError(error, "Không thể tải danh sách học viên đăng ký khóa học.");
        setErrorMessage(parsed.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, statusFilter, progressFilter, gradeFilter, debouncedSearch, page]);

  useEffect(() => {
    let cancelled = false;
    void courseService
      .getCourseAnnouncements(courseId)
      .then((list) => {
        if (!cancelled) setAnnouncements(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingAnnouncements(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  // Tự động đồng bộ danh sách học viên khi có sự kiện SignalR liên quan tới khóa học này
  useEffect(() => {
    const handleRealtime = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (!detail || detail.courseId !== courseId) return;
      void reloadEnrollments();
      onEnrollmentCountChange?.();
    };
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    return () => {
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtime);
    };
  }, [courseId, reloadEnrollments, onEnrollmentCountChange]);

  // Auto-focus title input when Announcement Modal opens
  useEffect(() => {
    if (!announcementModalOpen) return;
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [announcementModalOpen]);

  const hasActiveFilters = Boolean(searchInput.trim() || statusFilter || progressFilter || gradeFilter);

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setStatusFilter("");
    setProgressFilter("");
    setGradeFilter("");
    setPage(1);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmTarget) return;
    setBusyEnrollmentId(statusConfirmTarget.item.enrollmentId);
    try {
      const res = await courseService.updateEnrollmentStatus(
        statusConfirmTarget.item.enrollmentId,
        {
          status: statusConfirmTarget.nextStatus,
          reason: statusReason.trim() || undefined,
        },
      );
      toast.success(res.message);
      setStatusConfirmTarget(null);
      setStatusReason("");
      await reloadEnrollments();
      onEnrollmentCountChange?.();
    } catch (error) {
      const parsed = parseApiError(error, "Không thể cập nhật trạng thái quyền học.");
      toast.error(parsed.message);
    } finally {
      setBusyEnrollmentId(null);
    }
  };

  const handleResendEmail = async (item: AdminCourseEnrollmentItem) => {
    setResendingEnrollmentId(item.enrollmentId);
    try {
      const res = await courseService.resendEnrollmentEmail(item.enrollmentId);
      if (res.succeeded) {
        toast.success(res.message);
      } else {
        toast.warning(res.message);
      }
    } catch (error) {
      const parsed = parseApiError(error, "Không thể gửi lại email xác nhận đăng ký.");
      toast.error(parsed.message);
    } finally {
      setResendingEnrollmentId(null);
    }
  };

  const openAnnouncementModal = () => {
    setAnnouncementAudience("ALL_ACTIVE");
    setAnnouncementTitle("");
    setAnnouncementMessage("");
    setAnnouncementError(null);
    setAnnouncementModalOpen(true);
  };

  const kpi = data?.kpi;

  const audienceCounts: Record<CourseAnnouncementAudience, number> = {
    ALL_ACTIVE: kpi?.activeCount ?? 0,
    UNDER_50_PERCENT: kpi?.under50ActiveCount ?? 0,
    COMPLETED: kpi?.completedCount ?? 0,
  };

  const matchedRecipientCount = audienceCounts[announcementAudience];

  const handleSubmitAnnouncement = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sendingAnnouncement) return;

    const trimmedTitle = announcementTitle.trim();
    const trimmedMessage = announcementMessage.trim();

    if (!trimmedTitle) {
      setAnnouncementError("Vui lòng nhập tiêu đề thông báo.");
      return;
    }
    if (!trimmedMessage) {
      setAnnouncementError("Vui lòng nhập nội dung thông báo gửi học viên.");
      return;
    }
    if (matchedRecipientCount === 0) {
      setAnnouncementError("Nhóm đối tượng này hiện không có học viên nào khớp điều kiện.");
      return;
    }

    setAnnouncementError(null);
    setSendingAnnouncement(true);
    try {
      const res = await courseService.sendCourseAnnouncement(courseId, {
        title: trimmedTitle,
        message: trimmedMessage,
        audience: announcementAudience,
      });
      if (res.failedCount === 0) {
        toast.success(res.message);
      } else {
        toast.warning(res.message);
      }
      setAnnouncementModalOpen(false);
      await reloadAnnouncements();
    } catch (error) {
      const parsed = parseApiError(error, "Không thể gửi thông báo cho học viên khóa học.");
      setAnnouncementError(parsed.message);
    } finally {
      setSendingAnnouncement(false);
    }
  };

  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* 4 KPI Strip */}
      <AdminMetricStrip
        ariaLabel="Chỉ số học viên khóa học"
        items={[
          {
            label: "Tổng đăng ký",
            value: kpi?.totalEnrolled ?? 0,
            subtext:
              (kpi?.revokedOrInactiveCount ?? 0) > 0
                ? `${kpi?.revokedOrInactiveCount} thu hồi / chưa kích hoạt`
                : "Tất cả lượt đăng ký khóa học",
            tone: "blue",
            onClick: () => {
              setStatusFilter("");
              setProgressFilter("");
              setPage(1);
            },
          },
          {
            label: "Đang có hiệu lực",
            value: kpi?.activeCount ?? 0,
            subtext: "Có quyền truy cập bài giảng",
            tone: "emerald",
            onClick: () => {
              setStatusFilter("Active");
              setProgressFilter("");
              setPage(1);
            },
          },
          {
            label: "Đã tốt nghiệp",
            value: kpi?.graduatedCount ?? kpi?.completedCount ?? 0,
            subtext:
              kpi?.gradingScale === "PassFail"
                ? "Đánh giá theo thang Đạt / Chưa đạt"
                : `A: ${kpi?.gradeACount ?? 0} · B: ${kpi?.gradeBCount ?? 0} · C: ${kpi?.gradeCCount ?? 0} · D: ${kpi?.gradeDCount ?? 0}`,
            tone: "amber",
            onClick: () => {
              setStatusFilter("Active");
              setProgressFilter("");
              setGradeFilter("GRADUATED");
              setPage(1);
            },
          },
          {
            label: "Điểm tổng kết TB",
            value: kpi?.formattedAverageFinalScore || `${formatScoreValue(kpi?.averageFinalScore ?? 0)}/100`,
            subtext: `${kpi?.gradingScaleLabel ?? "Thang 100"} · Tiến độ TB ${kpi?.averageProgressPercent ?? 0}%`,
            tone: "slate",
          },
        ]}
      />

      {errorMessage && (
        <AlertMessage
          variant="error"
          message={errorMessage}
          onClose={() => setErrorMessage(null)}
        />
      )}

      {/* Enrolled Students Table Panel */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-200/75 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <div className="sm:col-span-2 lg:w-72">
              <AdminSearchInput
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm tên, email hoặc mã đơn..."
                aria-label="Tìm học viên trong khóa học"
              />
            </div>

            <div className="lg:w-44">
              <AdminSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as EnrollmentStatus | "");
                  setPage(1);
                }}
                aria-label="Lọc theo trạng thái quyền học"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="Active">Đang hiệu lực</option>
                <option value="Pending">Chờ kích hoạt</option>
                <option value="Revoked">Đã thu hồi</option>
                <option value="Expired">Hết hạn</option>
              </AdminSelect>
            </div>

            <div className="lg:w-48">
              <AdminSelect
                value={progressFilter}
                onChange={(e) => {
                  setProgressFilter(e.target.value as CourseProgressFilter | "");
                  setPage(1);
                }}
                aria-label="Lọc theo mức tiến độ"
              >
                <option value="">Tất cả tiến độ</option>
                <option value="NOT_STARTED">Chưa bắt đầu (0%)</option>
                <option value="IN_PROGRESS">Đang học (1–99%)</option>
                <option value="COMPLETED">Hoàn thành (100%)</option>
              </AdminSelect>
            </div>

            <div className="lg:w-48">
              <AdminSelect
                value={gradeFilter}
                onChange={(e) => {
                  setGradeFilter(e.target.value as CourseGradeFilter | "");
                  setPage(1);
                }}
                aria-label="Lọc theo xếp loại tốt nghiệp"
              >
                <option value="">Tất cả xếp loại</option>
                <option value="GRADUATED">Đã tốt nghiệp (A–D)</option>
                <option value="A">Loại A — Xuất sắc</option>
                <option value="B">Loại B — Giỏi</option>
                <option value="C">Loại C — Khá</option>
                <option value="D">Loại D — Trung bình</option>
                <option value="NOT_PASSED">Chưa đạt tốt nghiệp</option>
                <option value="IN_PROGRESS">Đang học</option>
              </AdminSelect>
            </div>
          </div>

          {/* Strict Button Order: Secondary left -> Primary rightmost */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {hasActiveFilters && (
              <AdminButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleResetFilters}
              >
                Đặt lại lọc
              </AdminButton>
            )}
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              onClick={openAnnouncementModal}
            >
              <IconPlus className="h-4 w-4" />
              <span>Gửi thông báo cho khóa học</span>
            </AdminButton>
          </div>
        </div>

        {/* Table Body */}
        {loading && !data ? (
          <div className="p-5">
            <AdminTableSkeleton rows={5} columns={6} />
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="font-heading text-sm font-semibold text-slate-900">
              {hasActiveFilters
                ? "Không tìm thấy học viên khớp bộ lọc"
                : "Chưa có học viên nào đăng ký khóa học này"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-600">
              {hasActiveFilters
                ? "Thử thay đổi từ khóa tìm kiếm, trạng thái quyền học hoặc mức tiến độ."
                : "Khi học viên thanh toán hoặc được cấp quyền học khóa này, danh sách sẽ tự động hiển thị tại đây."}
            </p>
            {hasActiveFilters && (
              <div className="mt-4">
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleResetFilters}
                >
                  Xóa bộ lọc
                </AdminButton>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/75 text-left text-sm">
              <thead className="bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                <tr>
                  <th className="w-12 px-3 py-3 text-center">STT</th>
                  <th className="px-4 py-3">Học viên</th>
                  <th className="px-4 py-3">Mã đơn &amp; Kích hoạt</th>
                  <th className="px-4 py-3">Tiến độ học</th>
                  <th className="px-4 py-3">Đánh giá &amp; Xếp loại</th>
                  <th className="px-4 py-3 text-center">Quyền học</th>
                  <th className="w-20 px-3 py-3 text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 bg-white/40">
                {items.map((item, idx) => {
                  const stt = ((data?.page ?? page) - 1) * (data?.pageSize ?? pageSize) + idx + 1;
                  const statusMeta =
                    ENROLLMENT_STATUS_META[item.enrollmentStatus] ?? ENROLLMENT_STATUS_META.Pending;
                  const isActive = item.enrollmentStatus === "Active";
                  const progressClamped = Math.min(100, Math.max(0, item.progressPercent));
                  const isRowBusy = busyEnrollmentId === item.enrollmentId;
                  const isResending = resendingEnrollmentId === item.enrollmentId;

                  return (
                    <tr
                      key={item.enrollmentId}
                      className="transition-colors hover:bg-white/75"
                    >
                      <td className="px-3 py-3.5 text-center text-xs font-semibold text-slate-500 tabular-nums">
                        {stt}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-xs font-bold text-blue-700">
                            {getInitials(item.studentName)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {item.studentName}
                            </p>
                            <p className="truncate text-xs text-slate-600">{item.studentEmail}</p>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="text-xs font-semibold text-slate-900 tabular-nums">
                          {item.orderCode || "Cấp thủ công"}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                          {formatDateTime(item.activatedAt ?? item.createdAt)}
                        </p>
                      </td>

                      <td className="min-w-[180px] px-4 py-3.5">
                        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {progressClamped}%
                          </span>
                          <span className="text-slate-600">
                            {item.completedLessons}/{item.totalLessons} bài
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full transition-all ${
                              progressClamped >= 100 ? "bg-emerald-500" : "bg-blue-700"
                            }`}
                            style={{ width: `${progressClamped}%` }}
                          />
                        </div>
                        {item.lastAccessedAt && (
                          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                            Học gần nhất: {formatDateTime(item.lastAccessedAt)}
                          </p>
                        )}
                      </td>

                      <td className="min-w-[175px] px-4 py-3.5">
                        {item.evaluation ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-heading text-sm font-bold text-slate-900 tabular-nums">
                                {getFormattedEvaluationScore(item.evaluation)}
                              </span>
                              <AdminBadge variant={getGradeAdminBadgeVariant(item.evaluation)}>
                                {getShortGradeBadgeLabel(item.evaluation)}
                              </AdminBadge>
                            </div>
                            <p className="text-[11px] text-slate-600 tabular-nums">
                              QT: {item.evaluation.processExamCount > 0 ? `${formatScoreValue(item.evaluation.processExamAverageScore)}` : "—"}
                              {" · "}
                              CK: {item.evaluation.finalExamCount > 0 ? `${formatScoreValue(item.evaluation.finalExamScore)}` : "—"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <AdminBadge variant={statusMeta.variant} dot>
                          {statusMeta.label}
                        </AdminBadge>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-center">
                        <AdminRowActionMenu
                          ariaLabel={`Thao tác với học viên ${item.studentName}`}
                          disabled={isRowBusy || isResending}
                          widthClass="w-52"
                        >
                          {(close) => (
                            <div className="space-y-0.5 text-left text-xs">
                              <button
                                type="button"
                                role="menuitem"
                                disabled={isResending}
                                onClick={() => {
                                  close();
                                  void handleResendEmail(item);
                                }}
                                className="flex w-full items-center justify-between rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                              >
                                <span>{isResending ? "Đang gửi email..." : "Gửi lại email đăng ký"}</span>
                              </button>

                              <div className="my-1 border-t border-slate-100" />

                              {isActive ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setStatusReason("");
                                    setStatusConfirmTarget({ item, nextStatus: "Revoked" });
                                  }}
                                  className="flex w-full items-center rounded-md px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50"
                                >
                                  Thu hồi quyền học
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setStatusReason("");
                                    setStatusConfirmTarget({ item, nextStatus: "Active" });
                                  }}
                                  className="flex w-full items-center rounded-md px-3 py-2 font-semibold text-emerald-700 transition hover:bg-emerald-50"
                                >
                                  Kích hoạt quyền học
                                </button>
                              )}
                            </div>
                          )}
                        </AdminRowActionMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <AdminPagination
          page={data?.page ?? page}
          totalPages={data?.totalPages ?? 1}
          totalItems={data?.totalFilteredCount ?? 0}
          itemLabel="học viên"
          onPageChange={setPage}
        />
      </section>

      {/* Sent Announcements History Section */}
      <AdminCard className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-heading text-base font-semibold text-slate-900">
              Lịch sử thông báo đã gửi của khóa học
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Theo dõi các đợt thông báo email đã gửi tới học viên thuộc khóa học này.
            </p>
          </div>
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
            {announcements.length} thông báo
          </span>
        </div>

        {loadingAnnouncements ? (
          <div className="space-y-3 p-5">
            {[1, 2].map((idx) => (
              <div key={idx} className="space-y-2">
                <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200/80" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : announcements.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Chưa có thông báo nào được gửi cho khóa học này
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Bấm &ldquo;Gửi thông báo cho khóa học&rdquo; để nhắc lịch học, cập nhật tài liệu hoặc chúc mừng học viên hoàn thành.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75">
            {announcements.map((ann) => {
              const allSucceeded = ann.sentSuccessCount === ann.recipientCount && ann.recipientCount > 0;
              return (
                <div key={ann.id} className="px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">{ann.title}</h3>
                        <AdminBadge variant={AUDIENCE_BADGE_VARIANTS[ann.audience] ?? "indigo"}>
                          {AUDIENCE_LABELS[ann.audience] ?? ann.audience}
                        </AdminBadge>
                      </div>
                      <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                        {ann.message}
                      </p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <AdminBadge variant={allSucceeded ? "emerald" : "amber"} dot>
                        Gửi thành công {ann.sentSuccessCount}/{ann.recipientCount}
                      </AdminBadge>
                      <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                        {ann.sentBy} · {formatDateTime(ann.sentAt)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AdminCard>

      {/* Send Course Announcement Modal */}
      <AdminModal
        open={announcementModalOpen}
        onClose={() => {
          if (!sendingAnnouncement) setAnnouncementModalOpen(false);
        }}
        title="Gửi thông báo cho học viên khóa này"
        subtitle={`Khóa học: ${courseTitle}`}
        maxWidthClass="max-w-xl"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={sendingAnnouncement}
              onClick={() => setAnnouncementModalOpen(false)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              loading={sendingAnnouncement}
              disabled={matchedRecipientCount === 0}
              onClick={() => void handleSubmitAnnouncement()}
            >
              Gửi thông báo ({matchedRecipientCount})
            </AdminButton>
          </>
        }
      >
        <form
          onSubmit={(e) => void handleSubmitAnnouncement(e)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSubmitAnnouncement();
            }
          }}
          className="space-y-4"
        >
          {announcementError && (
            <AlertMessage
              variant="error"
              message={announcementError}
              onClose={() => setAnnouncementError(null)}
            />
          )}

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-900">
              Chọn nhóm học viên nhận thông báo
            </p>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-md border border-slate-200 bg-white">
              {(
                [
                  {
                    value: "ALL_ACTIVE" as const,
                    label: "Tất cả đang học",
                    desc: "Gửi tới toàn bộ học viên đang có quyền học hiệu lực của khóa này.",
                  },
                  {
                    value: "UNDER_50_PERCENT" as const,
                    label: "Tiến độ dưới 50%",
                    desc: "Nhắc nhở các học viên đang có hiệu lực nhưng mới học dưới 50% bài giảng.",
                  },
                  {
                    value: "COMPLETED" as const,
                    label: "Đã hoàn thành 100%",
                    desc: "Gửi chúc mừng, tài liệu nâng cao hoặc hướng dẫn nhận chứng chỉ.",
                  },
                ]
              ).map((option) => {
                const count = audienceCounts[option.value];
                const selected = announcementAudience === option.value;
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3 transition-colors ${
                      selected ? "bg-blue-50/75" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="course-announcement-audience"
                        value={option.value}
                        checked={selected}
                        onChange={() => setAnnouncementAudience(option.value)}
                        className="mt-0.5 h-4 w-4 border-slate-300 text-blue-700 focus:ring-blue-700"
                      />
                      <div>
                        <span className="block text-xs font-semibold text-slate-900">
                          {option.label}
                        </span>
                        <span className="block text-[11px] text-slate-600">{option.desc}</span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded border px-2 py-0.5 text-xs font-bold tabular-nums ${
                        count > 0
                          ? "border-blue-200 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-slate-100 text-slate-500"
                      }`}
                    >
                      {count} HV
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Hệ thống sẽ gửi email tới{" "}
              <strong className="text-blue-700 tabular-nums">{matchedRecipientCount}</strong> học viên
              khớp điều kiện.
            </p>
          </div>

          <div>
            <label
              htmlFor="course-announcement-title"
              className="mb-1.5 block text-xs font-semibold text-slate-900"
            >
              Tiêu đề thông báo <span className="text-red-600">*</span>
            </label>
            <AdminInput
              ref={titleInputRef}
              id="course-announcement-title"
              value={announcementTitle}
              onChange={(e) => setAnnouncementTitle(e.target.value)}
              maxLength={200}
              placeholder="Ví dụ: Cập nhật bộ tài liệu luyện đề mới cho Chương 3"
              required
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="course-announcement-message"
                className="text-xs font-semibold text-slate-900"
              >
                Nội dung thông báo <span className="text-red-600">*</span>
              </label>
              <span className="text-[11px] text-slate-500">Mẹo: nhấn Ctrl+Enter để gửi nhanh</span>
            </div>
            <textarea
              id="course-announcement-message"
              rows={5}
              value={announcementMessage}
              onChange={(e) => setAnnouncementMessage(e.target.value)}
              maxLength={4000}
              placeholder="Nhập nội dung thông báo chi tiết muốn gửi tới học viên..."
              required
              className="w-full rounded-md border border-slate-200 bg-white/95 px-3 py-2.5 text-sm leading-relaxed text-slate-900 transition-colors placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
        </form>
      </AdminModal>

      {/* Confirm Status Update Dialog */}
      <AdminConfirmDialog
        open={Boolean(statusConfirmTarget)}
        variant={statusConfirmTarget?.nextStatus === "Revoked" ? "danger" : "primary"}
        loading={busyEnrollmentId !== null}
        title={
          statusConfirmTarget?.nextStatus === "Revoked"
            ? `Thu hồi quyền học của ${statusConfirmTarget.item.studentName}?`
            : `Kích hoạt quyền học cho ${statusConfirmTarget?.item.studentName ?? ""}?`
        }
        description={
          statusConfirmTarget?.nextStatus === "Revoked"
            ? "Học viên sẽ không thể tiếp tục truy cập video bài giảng và làm bài kiểm tra của khóa học này cho đến khi được kích hoạt lại."
            : "Học viên sẽ được khôi phục quyền truy cập đầy đủ vào toàn bộ bài giảng của khóa học này."
        }
        confirmLabel={
          statusConfirmTarget?.nextStatus === "Revoked" ? "Thu hồi quyền học" : "Kích hoạt ngay"
        }
        onCancel={() => {
          if (busyEnrollmentId === null) {
            setStatusConfirmTarget(null);
            setStatusReason("");
          }
        }}
        onConfirm={() => void handleConfirmStatusChange()}
      >
        {statusConfirmTarget?.nextStatus === "Revoked" && (
          <div className="mt-3">
            <label
              htmlFor="enrollment-revoke-reason"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Lý do thu hồi (tùy chọn — lưu vào nhật ký hệ thống)
            </label>
            <AdminInput
              id="enrollment-revoke-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              maxLength={500}
              placeholder="Ví dụ: Hoàn tiền đơn hàng theo yêu cầu học viên"
            />
          </div>
        )}
      </AdminConfirmDialog>
    </div>
  );
}
