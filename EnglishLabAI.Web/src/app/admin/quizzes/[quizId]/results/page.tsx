"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AiExplanationPanel } from "@/components/AiExplanationPanel";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseDiscussionPanel } from "@/components/CourseDiscussionPanel";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminSearchInput,
  AdminSelect,
  AdminTableContainer,
  AdminTableSkeleton,
  useAdminToast,
} from "@/components/admin";
import {
  getAssessmentTypeMeta,
  getResultPolicyLabel,
  getSessionStateMeta,
} from "@/lib/examSession";
import { formatDateTime, parseApiError } from "@/lib/format";
import { quizService } from "@/services";
import type {
  AdminExamSessionResultsResponse,
  QuestionOptionKey,
  QuizAttemptDetailResponse,
} from "@/types";

type ResultsTabKey = "participants" | "nonParticipants" | "hardest" | "discussion";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const PAGE_SIZE = 10;

export default function AdminExamSessionResultsPage() {
  const params = useParams<{ quizId: string }>();
  const quizId = Number(params?.quizId);
  const toast = useAdminToast();

  const [activeTab, setActiveTab] = useState<ResultsTabKey>("participants");
  const [discussionCount, setDiscussionCount] = useState<number | null>(null);
  const [data, setData] = useState<AdminExamSessionResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [participantPage, setParticipantPage] = useState(1);
  const [nonParticipantPage, setNonParticipantPage] = useState(1);

  // Export CSV state
  const [exportingCsv, setExportingCsv] = useState(false);

  // Attempt Detail Modal & Expanded Student Attempt History
  const [expandedParticipantIds, setExpandedParticipantIds] = useState<Record<number, boolean>>({});
  const [attemptModalOpen, setAttemptModalOpen] = useState(false);
  const [attemptLoading, setAttemptLoading] = useState(false);
  const [attemptDetail, setAttemptDetail] = useState<QuizAttemptDetailResponse | null>(null);
  const [attemptStudentName, setAttemptStudentName] = useState("");

  // Remind Students selection & dialog
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [remindDialogOpen, setRemindDialogOpen] = useState(false);
  const [remindMessage, setRemindMessage] = useState("");
  const [sendingRemind, setSendingRemind] = useState(false);

  const loadResults = useCallback(async () => {
    if (!quizId || Number.isNaN(quizId)) {
      setError("Mã đợt đánh giá không hợp lệ.");
      setLoading(false);
      return;
    }

    setError(null);
    try {
      const res = await quizService.getAdminExamSessionResults(quizId, {
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải báo cáo kết quả đợt đánh giá.").message);
    } finally {
      setLoading(false);
    }
  }, [quizId, statusFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadResults();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadResults, search]);

  async function handleExportCsv() {
    if (!quizId || exportingCsv) return;
    setExportingCsv(true);
    try {
      await quizService.exportAdminExamSessionResultsCsv(quizId);
      toast.success("Đã tải xuống file bảng điểm (.csv).");
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xuất file bảng điểm CSV.").message);
    } finally {
      setExportingCsv(false);
    }
  }

  async function handleOpenAttemptDetail(attemptId: number, studentName: string) {
    setAttemptStudentName(studentName);
    setAttemptDetail(null);
    setAttemptModalOpen(true);
    setAttemptLoading(true);
    try {
      const detail = await quizService.getAdminAttemptDetail(attemptId);
      setAttemptDetail(detail);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải chi tiết bài làm của học viên.").message);
      setAttemptModalOpen(false);
    } finally {
      setAttemptLoading(false);
    }
  }

  async function handleConfirmRemind() {
    if (!quizId || sendingRemind) return;
    setSendingRemind(true);
    try {
      const res = await quizService.remindAdminExamStudents(quizId, {
        userIds: selectedUserIds.length > 0 ? selectedUserIds : undefined,
        customMessage: remindMessage.trim() || undefined,
      });
      toast.success(res.message);
      setRemindDialogOpen(false);
      setRemindMessage("");
      setSelectedUserIds([]);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể gửi thông báo nhắc lịch thi.").message);
    } finally {
      setSendingRemind(false);
    }
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.nativeEvent.isComposing) return;
    const keys: ResultsTabKey[] = ["participants", "nonParticipants", "hardest", "discussion"];
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(keys[(idx + 1) % keys.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(keys[(idx - 1 + keys.length) % keys.length]);
    }
  }

  const participants = useMemo(() => data?.participants ?? [], [data?.participants]);
  const nonParticipants = useMemo(() => data?.nonParticipants ?? [], [data?.nonParticipants]);
  const hardestQuestions = useMemo(() => data?.hardestQuestions ?? [], [data?.hardestQuestions]);

  const participantTotalPages = Math.max(1, Math.ceil(participants.length / PAGE_SIZE));
  const safeParticipantPage = Math.min(participantPage, participantTotalPages);
  const pagedParticipants = useMemo(() => {
    const start = (safeParticipantPage - 1) * PAGE_SIZE;
    return participants.slice(start, start + PAGE_SIZE);
  }, [participants, safeParticipantPage]);

  const nonParticipantTotalPages = Math.max(1, Math.ceil(nonParticipants.length / PAGE_SIZE));
  const safeNonParticipantPage = Math.min(nonParticipantPage, nonParticipantTotalPages);
  const pagedNonParticipants = useMemo(() => {
    const start = (safeNonParticipantPage - 1) * PAGE_SIZE;
    return nonParticipants.slice(start, start + PAGE_SIZE);
  }, [nonParticipants, safeNonParticipantPage]);

  const allNonSelected =
    nonParticipants.length > 0 &&
    nonParticipants.every((np) => selectedUserIds.includes(np.userId));

  function toggleSelectAllNonParticipants() {
    if (allNonSelected) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(nonParticipants.map((np) => np.userId));
    }
  }

  function toggleSelectNonParticipant(userId: number) {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="liquid-glass h-24 animate-pulse rounded-lg" />
        <AdminTableSkeleton rows={6} columns={6} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <AlertMessage variant="error" message={error} />
        <Link
          href="/admin/quizzes"
          className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Quay lại danh sách đợt đánh giá
        </Link>
      </div>
    );
  }

  if (!data) return null;

  const typeMeta = getAssessmentTypeMeta(data.assessmentType);
  const stateMeta = getSessionStateMeta(data.sessionState);

  const tabs: Array<{ key: ResultsTabKey; label: string; count: number | null }> = [
    { key: "participants", label: "Bảng điểm thí sinh", count: participants.length },
    { key: "nonParticipants", label: "Học viên chưa dự thi", count: nonParticipants.length },
    { key: "hardest", label: "Câu hỏi hay sai nhất", count: hardestQuestions.length },
    { key: "discussion", label: "Thảo luận đề thi", count: discussionCount },
  ];

  const remindTargetCount =
    selectedUserIds.length > 0 ? selectedUserIds.length : nonParticipants.length;

  return (
    <div className="space-y-5">
      {/* Header: Secondary left -> Primary rightmost */}
      <AdminPageHeader
        title={data.title}
        description={`${data.courseTitle} · Mở: ${
          data.openAt ? formatDateTime(data.openAt) : "Mở ngay"
        } · Đóng: ${data.closeAt ? formatDateTime(data.closeAt) : "Không giới hạn"}`}
        actions={
          <div className="flex items-center gap-2">
            <Link
              href="/admin/quizzes"
              className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9 sm:min-h-9"
            >
              Quay lại danh sách
            </Link>
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              loading={exportingCsv}
              onClick={() => void handleExportCsv()}
            >
              Xuất bảng điểm (.csv)
            </AdminButton>
          </div>
        }
      />

      {/* Metadata Pills */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <AdminBadge variant={typeMeta.variant}>{typeMeta.label}</AdminBadge>
        <AdminBadge variant={stateMeta.variant} dot>
          {stateMeta.label}
        </AdminBadge>
        {data.isRequiredForCertificate && (
          <AdminBadge variant="amber">Bắt buộc xét chứng chỉ</AdminBadge>
        )}
        <span className="text-slate-400">·</span>
        <span>Điểm đạt ≥ {data.passScore}%</span>
        <span className="text-slate-400">·</span>
        <span>
          {data.maxAttempts > 0 ? `Tối đa ${data.maxAttempts} lượt` : "Không giới hạn lượt"}
        </span>
        <span className="text-slate-400">·</span>
        <span>Hiển thị: {getResultPolicyLabel(data.resultDisplayPolicy)}</span>
      </div>

      {/* 4 KPI Strip */}
      <AdminMetricStrip
        ariaLabel="Chỉ số kết quả đợt đánh giá"
        items={[
          {
            label: "Sĩ số dự thi",
            value: `${data.participatedCount} / ${data.enrolledCount}`,
            subtext: `${data.notParticipatedCount} học viên chưa thi · ${data.totalAttempts} lượt nộp`,
            tone: "blue",
          },
          {
            label: "Tỷ lệ đạt",
            value: `${data.passRatePercent}%`,
            subtext: `${data.passedStudentCount} / ${data.participatedCount} thí sinh đạt ≥ ${data.passScore}%`,
            tone: "emerald",
          },
          {
            label: "Điểm trung bình",
            value: data.participatedCount > 0 ? `${data.averageScorePercent}%` : "—",
            subtext: "Tính theo điểm cao nhất mỗi thí sinh",
            tone: "amber",
          },
          {
            label: "Cao nhất / Thấp nhất",
            value:
              data.highestScorePercent !== null && data.lowestScorePercent !== null
                ? `${data.highestScorePercent}% / ${data.lowestScorePercent}%`
                : "—",
            subtext: "Biên độ điểm của đợt đánh giá",
            tone: "slate",
          },
        ]}
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Phân tích đợt đánh giá"
        className="flex flex-wrap gap-1.5"
      >
        {tabs.map((tab, idx) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                active
                  ? "bg-blue-700 text-white"
                  : "liquid-glass text-slate-700 hover:bg-white/80"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BẢNG ĐIỂM THÍ SINH */}
      {activeTab === "participants" && (
        <div className="space-y-4">
          <div className="liquid-glass grid grid-cols-1 gap-3 rounded-lg p-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <AdminSearchInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setParticipantPage(1);
                }}
                onClear={() => {
                  setSearch("");
                  setParticipantPage(1);
                }}
                placeholder="Tìm họ tên hoặc email thí sinh..."
              />
            </div>
            <div className="sm:col-span-3">
              <AdminSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setParticipantPage(1);
                }}
                aria-label="Lọc trạng thái kết quả"
              >
                <option value="">Tất cả kết quả</option>
                <option value="Passed">Đạt</option>
                <option value="Failed">Chưa đạt</option>
              </AdminSelect>
            </div>
            <div className="flex items-center justify-end sm:col-span-2">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={!statusFilter && !search.trim()}
                onClick={() => {
                  setStatusFilter("");
                  setSearch("");
                  setParticipantPage(1);
                }}
                className="w-full"
              >
                Đặt lại
              </AdminButton>
            </div>
          </div>

          {participants.length === 0 ? (
            <div className="liquid-glass rounded-lg">
              <AdminEmptyState
                title="Chưa có thí sinh nào nộp bài"
                description="Khi học viên hoàn thành bài kiểm tra của đợt này, bảng điểm sẽ tự động hiển thị tại đây."
              />
            </div>
          ) : (
            <AdminTableContainer
              footer={
                <AdminPagination
                  page={safeParticipantPage}
                  totalPages={participantTotalPages}
                  totalItems={participants.length}
                  itemLabel="thí sinh"
                  onPageChange={setParticipantPage}
                />
              }
            >
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                  <tr>
                    <th className="w-12 px-4 py-3 text-center">STT</th>
                    <th className="px-4 py-3">Học viên</th>
                    <th className="px-4 py-3 text-center">Số lượt đã thi</th>
                    <th className="px-4 py-3">Điểm cao nhất</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Nộp gần nhất</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {pagedParticipants.map((p, idx) => {
                    const studentAttempts = p.attempts ?? [];
                    const hasMultiple = studentAttempts.length > 1;
                    const isExpanded = Boolean(expandedParticipantIds[p.userId]);

                    return (
                      <Fragment key={p.userId}>
                        <tr className="transition-colors hover:bg-white/60">
                          <td className="px-4 py-3.5 text-center text-xs font-semibold text-slate-600 tabular-nums">
                            {(safeParticipantPage - 1) * PAGE_SIZE + idx + 1}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900">{p.studentName}</p>
                            <p className="text-xs text-slate-600">{p.studentEmail}</p>
                          </td>
                          <td className="px-4 py-3.5 text-center tabular-nums">
                            <span className="font-semibold text-slate-900">
                              {data.maxAttempts > 0
                                ? `${p.attemptsUsed} / ${data.maxAttempts}`
                                : `${p.attemptsUsed} lần`}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {data.maxAttempts > 0 ? "Giới hạn lượt" : "Không giới hạn"}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-heading font-bold text-slate-900 tabular-nums">
                            {p.bestScorePercent}%
                          </td>
                          <td className="px-4 py-3.5">
                            <AdminBadge variant={p.isPassed ? "emerald" : "rose"} dot>
                              {p.isPassed ? "Đạt" : "Chưa đạt"}
                            </AdminBadge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                            {p.latestSubmittedAt ? formatDateTime(p.latestSubmittedAt) : "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {hasMultiple && (
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  size="xs"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedParticipantIds((prev) => ({
                                      ...prev,
                                      [p.userId]: !prev[p.userId],
                                    }))
                                  }
                                >
                                  {isExpanded ? "Thu gọn" : `Lịch sử (${p.attemptsUsed})`}
                                </AdminButton>
                              )}
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() =>
                                  void handleOpenAttemptDetail(p.latestAttemptId, p.studentName)
                                }
                              >
                                {hasMultiple ? "Xem lần mới nhất" : "Xem bài làm"}
                              </AdminButton>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && studentAttempts.length > 0 && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={7} className="px-5 py-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-xs">
                                <span className="font-semibold text-slate-800">
                                  Lịch sử đầy đủ {studentAttempts.length} lần thi của {p.studentName}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  Điểm xét kết quả: cao nhất ({p.bestScorePercent}%)
                                </span>
                              </div>
                              <div className="divide-y divide-slate-200/80 rounded-md border border-slate-200/80 bg-white/80">
                                {studentAttempts.map((att) => (
                                  <div
                                    key={att.attemptId}
                                    className="flex flex-col gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                                  >
                                    <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                                      <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">
                                        Lần {att.attemptNumber}
                                      </span>
                                      <span className="font-heading font-bold text-slate-900">
                                        {att.scorePercent}%
                                      </span>
                                      <span className="text-slate-500">
                                        ({att.score}/{att.maxScore} điểm)
                                      </span>
                                      <AdminBadge variant={att.isPassed ? "emerald" : "rose"} dot>
                                        {att.isPassed ? "Đạt" : "Chưa đạt"}
                                      </AdminBadge>
                                      <span className="text-slate-600">
                                        Nộp: {att.submittedAt ? formatDateTime(att.submittedAt) : "—"}
                                      </span>
                                    </div>

                                    <AdminButton
                                      type="button"
                                      variant="secondary"
                                      size="xs"
                                      onClick={() =>
                                        void handleOpenAttemptDetail(
                                          att.attemptId,
                                          `${p.studentName} (Lần ${att.attemptNumber})`,
                                        )
                                      }
                                    >
                                      Xem bài lần {att.attemptNumber}
                                    </AdminButton>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </AdminTableContainer>
          )}
        </div>
      )}

      {/* TAB 2: HỌC VIÊN CHƯA DỰ THI */}
      {activeTab === "nonParticipants" && (
        <div className="space-y-4">
          <div className="liquid-glass flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-md">
              <AdminSearchInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setNonParticipantPage(1);
                }}
                onClear={() => {
                  setSearch("");
                  setNonParticipantPage(1);
                }}
                placeholder="Tìm học viên chưa dự thi theo tên hoặc email..."
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedUserIds.length > 0 && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => setSelectedUserIds([])}
                >
                  Bỏ chọn ({selectedUserIds.length})
                </AdminButton>
              )}
              <AdminButton
                type="button"
                variant="primary"
                disabled={nonParticipants.length === 0}
                onClick={() => setRemindDialogOpen(true)}
              >
                {selectedUserIds.length > 0
                  ? `Gửi nhắc lịch thi (${selectedUserIds.length} người)`
                  : `Gửi nhắc lịch thi (${nonParticipants.length} người)`}
              </AdminButton>
            </div>
          </div>

          {nonParticipants.length === 0 ? (
            <div className="liquid-glass rounded-lg">
              <AdminEmptyState
                title="Tất cả học viên trong khóa đều đã dự thi"
                description="Không còn học viên đang học nào chưa tham gia đợt đánh giá này."
              />
            </div>
          ) : (
            <AdminTableContainer
              footer={
                <AdminPagination
                  page={safeNonParticipantPage}
                  totalPages={nonParticipantTotalPages}
                  totalItems={nonParticipants.length}
                  itemLabel="học viên chưa thi"
                  onPageChange={setNonParticipantPage}
                />
              }
            >
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả học viên chưa dự thi"
                        checked={allNonSelected}
                        onChange={toggleSelectAllNonParticipants}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                    </th>
                    <th className="w-12 px-3 py-3 text-center">STT</th>
                    <th className="px-4 py-3">Học viên</th>
                    <th className="px-4 py-3">Ngày kích hoạt khóa học</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {pagedNonParticipants.map((np, idx) => {
                    const checked = selectedUserIds.includes(np.userId);
                    return (
                      <tr key={np.userId} className="transition-colors hover:bg-white/60">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${np.studentName}`}
                            checked={checked}
                            onChange={() => toggleSelectNonParticipant(np.userId)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td className="px-3 py-3.5 text-center text-xs font-semibold text-slate-600 tabular-nums">
                          {(safeNonParticipantPage - 1) * PAGE_SIZE + idx + 1}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{np.studentName}</p>
                          <p className="text-xs text-slate-600">{np.studentEmail}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                          {formatDateTime(np.enrolledAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </AdminTableContainer>
          )}
        </div>
      )}

      {/* TAB 3: PHÂN TÍCH CÂU HỎI HAY SAI NHẤT */}
      {activeTab === "hardest" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="border-b border-slate-200/80 px-5 py-4">
            <h2 className="font-heading text-base font-semibold text-slate-900">
              Top 5 câu hỏi có tỷ lệ trả lời sai cao nhất
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Giúp giảng viên nhận diện nhanh lỗ hổng kiến thức phổ biến của học viên trong đợt đánh giá này.
            </p>
          </div>

          {hardestQuestions.length === 0 ? (
            <AdminEmptyState
              title="Chưa có dữ liệu câu trả lời sai"
              description="Chưa có thí sinh nào trả lời sai hoặc đợt đánh giá chưa có bài nộp."
            />
          ) : (
            <div className="divide-y divide-slate-200/80">
              {hardestQuestions.map((hq, idx) => (
                <article key={hq.questionId} className="space-y-2.5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded bg-red-100 px-2 font-heading text-xs font-bold text-red-700 tabular-nums">
                        #{idx + 1}
                      </span>
                      <AdminBadge variant="indigo">{hq.topic}</AdminBadge>
                    </div>
                    <span className="text-xs font-semibold text-red-600 tabular-nums">
                      Sai {hq.wrongCount} / {hq.totalAnswered} lượt ({hq.wrongRatePercent}%)
                    </span>
                  </div>

                  <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-slate-900">
                    {hq.content}
                  </p>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/85">
                    <div
                      className={`h-full rounded-full ${
                        hq.wrongRatePercent >= 60 ? "bg-red-600" : "bg-amber-600"
                      }`}
                      style={{ width: `${Math.min(100, hq.wrongRatePercent)}%` }}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: THẢO LUẬN ĐỀ THI (MỞ SAU KHI ĐỀ ĐÃ ĐÓNG/BỊ KHÓA) */}
      {activeTab === "discussion" && (
        <CourseDiscussionPanel
          scopeType="Quiz"
          courseId={data.courseId}
          quizId={data.quizId}
          onCountChange={setDiscussionCount}
        />
      )}

      {/* Modal Xem chi tiết bài làm của học viên */}
      <AdminModal
        open={attemptModalOpen}
        onClose={() => setAttemptModalOpen(false)}
        title={`Chi tiết bài làm — ${attemptStudentName}`}
        subtitle={
          attemptDetail
            ? `Lượt #${attemptDetail.attemptId} · Điểm ${attemptDetail.scorePercent}% (${attemptDetail.correctCount}/${attemptDetail.totalQuestions} câu đúng)`
            : "Đang tải chi tiết từng câu hỏi và phân tích AI..."
        }
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => setAttemptModalOpen(false)}
            >
              Đóng
            </AdminButton>
          </div>
        }
      >
        {attemptLoading ? (
          <div className="space-y-3 py-6">
            <div className="h-20 animate-pulse rounded-md bg-slate-200/70" />
            <div className="h-36 animate-pulse rounded-md bg-slate-200/70" />
          </div>
        ) : attemptDetail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <AdminBadge variant={attemptDetail.isPassed ? "emerald" : "rose"} dot>
                  {attemptDetail.isPassed ? "ĐẠT" : "CHƯA ĐẠT"}
                </AdminBadge>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {attemptDetail.totalScore} / {attemptDetail.maxScore} điểm ({attemptDetail.scorePercent}%)
                </span>
              </div>
              <span className="text-slate-600">
                Nộp lúc: {attemptDetail.submittedAt ? formatDateTime(attemptDetail.submittedAt) : "—"}
              </span>
            </div>

            <div className="divide-y divide-slate-200/80">
              {attemptDetail.answers.map((ans) => (
                <div key={ans.answerId} className="space-y-2.5 py-4 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-heading font-semibold text-slate-900">
                        Câu {ans.sortOrder}
                      </span>
                      <AdminBadge variant={ans.isCorrect ? "emerald" : "rose"}>
                        {ans.isCorrect ? "Đúng" : "Sai"}
                      </AdminBadge>
                    </div>
                    <span className="text-slate-600">
                      Chọn: <strong className={ans.isCorrect ? "text-emerald-700" : "text-red-600"}>{ans.selectedAnswer ?? "Bỏ trống"}</strong>
                      {ans.correctAnswer && (
                        <>
                          {" · "}Đáp án đúng:{" "}
                          <strong className="text-emerald-700">{ans.correctAnswer}</strong>
                        </>
                      )}
                    </span>
                  </div>

                  <p className="whitespace-pre-line text-sm font-medium text-slate-900">
                    {ans.content}
                  </p>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {OPTION_KEYS.map((key) => {
                      const isPicked = ans.selectedAnswer === key;
                      const isRight = ans.correctAnswer === key;
                      let cls = "border-slate-200 bg-slate-50/70 text-slate-700";
                      if (isRight) cls = "border-emerald-500 bg-emerald-50 font-medium text-emerald-950";
                      else if (isPicked && !ans.isCorrect) cls = "border-red-500 bg-red-50 font-medium text-red-950";
                      return (
                        <div key={key} className={`rounded-md border px-3 py-2 text-xs ${cls}`}>
                          <strong className="mr-1">{key}.</strong>
                          {ans.options[key]}
                        </div>
                      );
                    })}
                  </div>

                  {!ans.isCorrect && ans.aiExplanation && (
                    <AiExplanationPanel explanation={ans.aiExplanation} />
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </AdminModal>

      {/* Confirm Dialog Gửi nhắc lịch thi */}
      <AdminConfirmDialog
        open={remindDialogOpen}
        title="Gửi thông báo nhắc lịch thi"
        description={`Hệ thống sẽ gửi thông báo Real-time (SignalR) và Email nhắc lịch thi cho ${remindTargetCount} học viên chưa dự thi đợt "${data.title}".`}
        confirmLabel="Gửi nhắc lịch ngay"
        cancelLabel="Hủy"
        variant="primary"
        loading={sendingRemind}
        onCancel={() => setRemindDialogOpen(false)}
        onConfirm={() => void handleConfirmRemind()}
      >
        <div className="mt-3">
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Lời nhắn tùy chỉnh (để trống để dùng nội dung chuẩn tự động)
          </label>
          <textarea
            rows={3}
            value={remindMessage}
            onChange={(e) => setRemindMessage(e.target.value)}
            placeholder="VD: Các bạn nhớ hoàn thành bài đánh giá cuối khóa trước 22:00 tối nay nhé!"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
      </AdminConfirmDialog>
    </div>
  );
}
