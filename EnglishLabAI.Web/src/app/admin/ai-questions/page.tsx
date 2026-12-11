"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminInput,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  AdminStatCard,
  AdminTableContainer,
  AdminTableSkeleton,
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconQuestionBank,
  IconSparkles,
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import { formatDateTime, parseApiError } from "@/lib/format";
import { adminService, courseService, quizService } from "@/services";
import type {
  AIQuestionDraftItemResponse,
  AdminAIRequestLogListResponse,
  AdminCourseListItemResponse,
  AdminLessonItemResponse,
  QuestionDifficulty,
  QuestionOptionKey,
  QuestionTopic,
} from "@/types";

const TOPICS: { value: QuestionTopic; label: string }[] = [
  { value: "Vocabulary", label: "Từ vựng (Vocabulary)" },
  { value: "Grammar", label: "Ngữ pháp (Grammar)" },
  { value: "Reading", label: "Đọc hiểu (Reading)" },
];

const DIFFICULTIES: { value: QuestionDifficulty; label: string }[] = [
  { value: "Easy", label: "Cơ bản (Easy)" },
  { value: "Medium", label: "Trung bình (Medium)" },
  { value: "Hard", label: "Nâng cao (Hard)" },
];

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const MAX_QUESTIONS_PER_CALL = 10;
const DRAFT_PAGE_SIZE = 10;

interface ApproveEditState {
  draftId: number;
  topic: QuestionTopic;
  content: string;
  options: Record<QuestionOptionKey, string>;
  correctAnswer: QuestionOptionKey;
  explanation: string;
}

type DraftConfirmAction =
  | { type: "approve"; draft: AIQuestionDraftItemResponse }
  | { type: "reject"; draft: AIQuestionDraftItemResponse }
  | null;

function getTopicLabel(topic: string): string {
  return TOPICS.find((t) => t.value === topic)?.label ?? topic;
}

function getReviewBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Pending":
      return { label: "Pending · Chờ duyệt", variant: "amber" };
    case "Approved":
      return { label: "Approved · Đã duyệt", variant: "emerald" };
    case "Rejected":
      return { label: "Rejected · Đã từ chối", variant: "rose" };
    default:
      return { label: status, variant: "neutral" };
  }
}

function getRequestTypeLabel(requestType: string): string {
  switch (requestType) {
    case "GenerateQuestions":
      return "Sinh câu hỏi trắc nghiệm";
    case "ExplainWrongAnswers":
      return "Giải thích câu trả lời sai";
    default:
      return requestType;
  }
}

export default function AdminAIQuestionsPage() {
  const toast = useAdminToast();
  const [activeTab, setActiveTab] = useState<"drafts" | "logs">("drafts");

  // Courses / Lessons for generator
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [genCourseId, setGenCourseId] = useState("");
  const [genLessons, setGenLessons] = useState<AdminLessonItemResponse[]>([]);
  const [genLessonId, setGenLessonId] = useState("");
  const [genSourceText, setGenSourceText] = useState("");
  const [genExtraInstruction, setGenExtraInstruction] = useState("");
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [genTopic, setGenTopic] = useState<QuestionTopic>("Vocabulary");
  const [genDifficulty, setGenDifficulty] = useState<QuestionDifficulty>("Medium");
  const [genCount, setGenCount] = useState(5);
  const [generating, setGenerating] = useState(false);

  // Drafts list & filters
  const [drafts, setDrafts] = useState<AIQuestionDraftItemResponse[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [draftSearch, setDraftSearch] = useState("");
  const [draftCourseFilter, setDraftCourseFilter] = useState("");
  const [draftTopicFilter, setDraftTopicFilter] = useState("");
  const [draftStatusFilter, setDraftStatusFilter] = useState("Pending");
  const [draftDateRange, setDraftDateRange] = useState<"" | "today" | "7d" | "30d">("");
  const [draftPage, setDraftPage] = useState(1);
  const [loadingDrafts, setLoadingDrafts] = useState(true);
  const [busyDraftId, setBusyDraftId] = useState<number | null>(null);

  // Detail modal, Edit & Approve modal, Confirm dialog (Approve / Reject)
  const [detailDraft, setDetailDraft] = useState<AIQuestionDraftItemResponse | null>(null);
  const [editModal, setEditModal] = useState<ApproveEditState | null>(null);
  const [savingApprove, setSavingApprove] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<DraftConfirmAction>(null);

  // AI Request Logs
  const [logsData, setLogsData] = useState<AdminAIRequestLogListResponse | null>(null);
  const [logStatusFilter, setLogStatusFilter] = useState("");
  const [logTypeFilter, setLogTypeFilter] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logPage, setLogPage] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadDrafts = useCallback(async () => {
    setLoadingDrafts(true);
    try {
      const [list, pending] = await Promise.all([
        quizService.getAdminDrafts({
          reviewStatus: draftStatusFilter || undefined,
          courseId: draftCourseFilter ? Number(draftCourseFilter) : undefined,
          topic: draftTopicFilter || undefined,
          search: draftSearch.trim() || undefined,
        }),
        quizService.getAdminDrafts({ reviewStatus: "Pending" }),
      ]);
      setDrafts(list);
      setPendingTotal(pending.length);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách bản nháp câu hỏi AI.").message);
    } finally {
      setLoadingDrafts(false);
    }
  }, [draftStatusFilter, draftCourseFilter, draftTopicFilter, draftSearch]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await adminService.getAIRequestLogs({
        status: logStatusFilter || undefined,
        requestType: logTypeFilter || undefined,
        search: logSearch.trim() || undefined,
        page: logPage,
        pageSize: 15,
      });
      setLogsData(res);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải nhật ký gọi Gemini API.").message);
    } finally {
      setLoadingLogs(false);
    }
  }, [logStatusFilter, logTypeFilter, logSearch, logPage]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDrafts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDrafts]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLogs();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadLogs]);

  // Client-side createdAt date filter on top of API result
  const filteredDrafts = useMemo(() => {
    if (!draftDateRange) return drafts;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const cutoff =
      draftDateRange === "today"
        ? startOfToday
        : draftDateRange === "7d"
          ? startOfToday - 6 * 24 * 60 * 60 * 1000
          : startOfToday - 29 * 24 * 60 * 60 * 1000;

    return drafts.filter((d) => {
      const ts = new Date(d.createdAt).getTime();
      return !Number.isNaN(ts) && ts >= cutoff;
    });
  }, [drafts, draftDateRange]);

  const draftTotalPages = Math.max(1, Math.ceil(filteredDrafts.length / DRAFT_PAGE_SIZE));
  const safeDraftPage = Math.min(draftPage, draftTotalPages);
  const pagedDrafts = useMemo(() => {
    const start = (safeDraftPage - 1) * DRAFT_PAGE_SIZE;
    return filteredDrafts.slice(start, start + DRAFT_PAGE_SIZE);
  }, [filteredDrafts, safeDraftPage]);

  async function handleCourseSelect(newCourseId: string) {
    setGenCourseId(newCourseId);
    setGenLessonId("");
    setGenLessons([]);
    const cid = Number(newCourseId);
    if (!cid) return;
    try {
      const content = await courseService.getCourseContent(cid);
      setGenLessons(content.sections.flatMap((s) => s.lessons));
    } catch {
      setGenLessons([]);
    }
  }

  async function handleLessonSelect(newLessonId: string) {
    setGenLessonId(newLessonId);
    const lid = Number(newLessonId);
    if (!lid) return;
    setLoadingTranscript(true);
    try {
      const detail = await courseService.getLesson(lid);
      if (detail.transcriptText?.trim()) {
        setGenSourceText(detail.transcriptText);
      } else if (detail.description?.trim()) {
        setGenSourceText(`${detail.title}\n\n${detail.description}`);
      } else {
        setGenSourceText("");
      }
    } catch {
      // Cho phép nhập thủ công
    } finally {
      setLoadingTranscript(false);
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    const safeCount = Math.max(1, Math.min(MAX_QUESTIONS_PER_CALL, genCount || 5));
    const trimmedSource = genSourceText.trim();
    const trimmedExtra = genExtraInstruction.trim();
    const combinedSourceText =
      trimmedSource && trimmedExtra
        ? `${trimmedSource}\n\n[Yêu cầu bổ sung từ Admin]: ${trimmedExtra}`
        : trimmedSource || null;

    setGenerating(true);
    setError(null);
    try {
      const res = await quizService.generateAIQuestions({
        sourceLessonId: genLessonId ? Number(genLessonId) : null,
        sourceText: combinedSourceText,
        topic: genTopic,
        difficulty: genDifficulty,
        questionCount: safeCount,
      });
      setDraftStatusFilter("Pending");
      setDraftPage(1);
      toast.success(
        `Gemini AI (${res.modelName}) đã sinh ${res.generatedCount} câu hỏi nháp ở trạng thái Pending${
          res.latencyMs ? ` (${(res.latencyMs / 1000).toFixed(1)}s)` : ""
        }.`,
      );
      await Promise.all([loadDrafts(), loadLogs()]);
    } catch (err) {
      const msg = parseApiError(err, "Không thể sinh câu hỏi bằng Google Gemini AI.").message;
      setError(msg);
      toast.error(msg);
      await loadLogs();
    } finally {
      setGenerating(false);
    }
  }

  async function handleConfirmDraftAction() {
    if (!confirmAction) return;
    const { type, draft } = confirmAction;
    setBusyDraftId(draft.draftId);
    setError(null);
    try {
      if (type === "approve") {
        const res = await quizService.approveDraft(draft.draftId);
        toast.success(
          `Đã duyệt bản nháp #${draft.draftId} vào Ngân hàng câu hỏi chính thức (#${res.approvedQuestionId}).`,
        );
      } else {
        await quizService.rejectDraft(draft.draftId);
        toast.success(`Đã từ chối bản nháp AI #${draft.draftId}.`);
      }
      setConfirmAction(null);
      if (detailDraft?.draftId === draft.draftId) {
        setDetailDraft(null);
      }
      await loadDrafts();
    } catch (err) {
      toast.error(
        parseApiError(
          err,
          type === "approve" ? "Không thể duyệt bản nháp AI." : "Không thể từ chối bản nháp AI.",
        ).message,
      );
    } finally {
      setBusyDraftId(null);
    }
  }

  function openEditApproveModal(d: AIQuestionDraftItemResponse) {
    setApproveError(null);
    setDetailDraft(null);
    setEditModal({
      draftId: d.draftId,
      topic: (d.topic as QuestionTopic) || "Vocabulary",
      content: d.generatedContent,
      options: {
        A: d.options.A ?? "",
        B: d.options.B ?? "",
        C: d.options.C ?? "",
        D: d.options.D ?? "",
      },
      correctAnswer: (d.suggestedAnswer as QuestionOptionKey) || "A",
      explanation: d.suggestedExplanation ?? "",
    });
  }

  async function handleSubmitEditApprove(e: FormEvent) {
    e.preventDefault();
    if (!editModal) return;
    setSavingApprove(true);
    setApproveError(null);
    try {
      const res = await quizService.approveDraft(editModal.draftId, {
        topic: editModal.topic,
        content: editModal.content.trim(),
        options: {
          A: editModal.options.A.trim(),
          B: editModal.options.B.trim(),
          C: editModal.options.C.trim(),
          D: editModal.options.D.trim(),
        },
        correctAnswer: editModal.correctAnswer,
        explanation: editModal.explanation.trim() || null,
      });
      toast.success(
        `Đã hiệu đính & duyệt bản nháp #${editModal.draftId} → Câu hỏi chính thức #${res.approvedQuestionId}.`,
      );
      setEditModal(null);
      await loadDrafts();
    } catch (err) {
      setApproveError(parseApiError(err, "Không thể duyệt câu hỏi AI.").message);
    } finally {
      setSavingApprove(false);
    }
  }

  const hasDraftFilters = Boolean(
    draftSearch.trim() || draftCourseFilter || draftTopicFilter || draftDateRange,
  );

  function handleResetDraftFilters() {
    setDraftSearch("");
    setDraftCourseFilter("");
    setDraftTopicFilter("");
    setDraftDateRange("");
    setDraftPage(1);
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Quản lý AI (Google Gemini)"
        description="Sinh câu hỏi trắc nghiệm từ nội dung/transcript bài học, kiểm duyệt bản nháp AI và giám sát lịch sử gọi Gemini API."
        actions={
          <Link
            href="/admin/questions"
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <IconQuestionBank className="h-3.5 w-3.5 text-indigo-600" />
            <span>Ngân hàng câu hỏi chính thức</span>
          </Link>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Segmented Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("drafts")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === "drafts"
              ? "bg-white text-violet-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <IconSparkles className="h-4 w-4" />
          <span>Sinh câu hỏi &amp; Bản nháp AI</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
              pendingTotal > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
            }`}
          >
            {pendingTotal}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("logs")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === "logs"
              ? "bg-white text-indigo-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <IconClock className="h-4 w-4" />
          <span>Lịch sử gọi Gemini API</span>
          {logsData && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
              {logsData.totalCount}
            </span>
          )}
        </button>
      </div>

      {activeTab === "drafts" ? (
        <div className="space-y-6">
          {/* ==================== 2. KHU VỰC TẠO CÂU HỎI BẰNG GEMINI ==================== */}
          <AdminCard className="overflow-hidden border-indigo-200">
            <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-violet-50/60 to-white px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
                  <IconSparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Tạo bộ câu hỏi mới bằng Google Gemini AI
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Mỗi lần gọi yêu cầu tối đa <strong>{MAX_QUESTIONS_PER_CALL} câu hỏi</strong>. Toàn bộ câu hỏi sinh ra được lưu ở trạng thái <strong>Pending (Chờ duyệt)</strong> trong AIQuestionDrafts.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleGenerate} className="space-y-4 p-5">
              {/* Hàng 1: Khóa học, Bài học lấy Transcript, Chủ đề, Mức độ, Số lượng câu hỏi */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Khóa học
                  </label>
                  <AdminSelect
                    value={genCourseId}
                    onChange={(e) => void handleCourseSelect(e.target.value)}
                  >
                    <option value="">-- Nhập thủ công (không chọn) --</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Bài học lấy Transcript
                  </label>
                  <AdminSelect
                    value={genLessonId}
                    onChange={(e) => void handleLessonSelect(e.target.value)}
                    disabled={!genCourseId}
                  >
                    <option value="">
                      {genCourseId ? "-- Chọn bài học --" : "-- Chọn khóa học trước --"}
                    </option>
                    {genLessons.map((l) => (
                      <option key={l.lessonId} value={l.lessonId}>
                        {l.title}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Chủ đề *
                  </label>
                  <AdminSelect
                    value={genTopic}
                    onChange={(e) => setGenTopic(e.target.value as QuestionTopic)}
                  >
                    {TOPICS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mức độ *
                  </label>
                  <AdminSelect
                    value={genDifficulty}
                    onChange={(e) => setGenDifficulty(e.target.value as QuestionDifficulty)}
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Số lượng câu hỏi (1–{MAX_QUESTIONS_PER_CALL}) *
                  </label>
                  <AdminInput
                    type="number"
                    min={1}
                    max={MAX_QUESTIONS_PER_CALL}
                    value={genCount}
                    onChange={(e) =>
                      setGenCount(
                        Math.max(1, Math.min(MAX_QUESTIONS_PER_CALL, Number(e.target.value) || 1)),
                      )
                    }
                  />
                </div>
              </div>

              {/* Hàng 2: Loại câu hỏi & Ngôn ngữ giải thích */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Loại câu hỏi
                  </label>
                  <AdminInput
                    type="text"
                    readOnly
                    value="Trắc nghiệm 4 đáp án (MCQ)"
                    className="bg-slate-50 font-medium text-slate-700"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Ngôn ngữ giải thích
                  </label>
                  <AdminInput
                    type="text"
                    readOnly
                    value="Tiếng Việt"
                    className="bg-slate-50 font-medium text-slate-700"
                  />
                </div>
              </div>

              {/* Nội dung nguồn / Transcript bài học */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-semibold text-slate-700">
                    Nội dung nguồn / Transcript bài học *
                  </label>
                  {loadingTranscript && (
                    <span className="font-medium text-indigo-600">
                      Đang tải transcript bài học...
                    </span>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={genSourceText}
                  onChange={(e) => setGenSourceText(e.target.value)}
                  placeholder="Chọn bài học để tự nạp transcript hoặc nhập/dán trực tiếp nội dung bài giảng tiếng Anh (tối thiểu 20 ký tự)..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              {/* Yêu cầu bổ sung (không bắt buộc) */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Yêu cầu bổ sung (không bắt buộc)
                </label>
                <textarea
                  rows={2}
                  value={genExtraInstruction}
                  onChange={(e) => setGenExtraInstruction(e.target.value)}
                  placeholder="Ví dụ: Tập trung vào thì Hiện tại hoàn thành, tránh từ vựng quá học thuật, ưu tiên tình huống giao tiếp công sở..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              {/* Nút hành động Sinh câu hỏi */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">
                  Kết quả sẽ lưu vào bảng <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">AIQuestionDrafts</code> ở trạng thái <strong>Pending</strong>, không tự động đưa vào ngân hàng chính thức.
                </p>
                <AdminButton
                  type="submit"
                  variant="ai"
                  size="md"
                  loading={generating}
                  className="w-full whitespace-nowrap sm:w-auto sm:min-w-[220px]"
                >
                  <IconSparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {generating ? "Đang gọi Gemini AI..." : "Sinh câu hỏi bằng Gemini AI"}
                  </span>
                </AdminButton>
              </div>
            </form>
          </AdminCard>

          {/* ==================== 5. BỘ LỌC BẢN NHÁP AI (2 HÀNG RỘNG RÃI) ==================== */}
          <AdminCard className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Bộ lọc danh sách bản nháp AI
              </h3>
              {hasDraftFilters && (
                <AdminButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={handleResetDraftFilters}
                >
                  Đặt lại bộ lọc
                </AdminButton>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Tìm nội dung bản nháp
                </label>
                <AdminSearchInput
                  value={draftSearch}
                  onChange={(e) => {
                    setDraftSearch(e.target.value);
                    setDraftPage(1);
                  }}
                  placeholder="Nhập từ khóa nội dung câu hỏi..."
                />
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Khóa học
                </label>
                <AdminSelect
                  value={draftCourseFilter}
                  onChange={(e) => {
                    setDraftCourseFilter(e.target.value);
                    setDraftPage(1);
                  }}
                >
                  <option value="">Tất cả khóa học</option>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Chủ đề</label>
                <AdminSelect
                  value={draftTopicFilter}
                  onChange={(e) => {
                    setDraftTopicFilter(e.target.value);
                    setDraftPage(1);
                  }}
                >
                  <option value="">Tất cả chủ đề</option>
                  {TOPICS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Mức độ</label>
                <AdminSelect
                  value=""
                  disabled
                  title="CSDL AIQuestionDrafts hiện chưa lưu trường mức độ"
                >
                  <option value="">Chưa hỗ trợ lọc mức độ (API chưa lưu)</option>
                </AdminSelect>
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Trạng thái
                </label>
                <AdminSelect
                  value={draftStatusFilter}
                  onChange={(e) => {
                    setDraftStatusFilter(e.target.value);
                    setDraftPage(1);
                  }}
                >
                  <option value="Pending">Chờ duyệt (Pending)</option>
                  <option value="Approved">Đã duyệt (Approved)</option>
                  <option value="Rejected">Đã từ chối (Rejected)</option>
                  <option value="">Tất cả trạng thái</option>
                </AdminSelect>
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Thời gian tạo
                </label>
                <AdminSelect
                  value={draftDateRange}
                  onChange={(e) => {
                    setDraftDateRange(e.target.value as "" | "today" | "7d" | "30d");
                    setDraftPage(1);
                  }}
                >
                  <option value="">Tất cả thời gian</option>
                  <option value="today">Hôm nay</option>
                  <option value="7d">7 ngày gần đây</option>
                  <option value="30d">30 ngày gần đây</option>
                </AdminSelect>
              </div>
            </div>
          </AdminCard>

          {/* ==================== 3. DANH SÁCH BẢN NHÁP AI ==================== */}
          {loadingDrafts ? (
            <AdminTableSkeleton rows={5} columns={7} />
          ) : filteredDrafts.length === 0 ? (
            <AdminEmptyState
              icon={<IconSparkles className="h-6 w-6 text-violet-500" />}
              title="Không có bản nháp câu hỏi AI nào khớp bộ lọc"
              description="Chọn bài học hoặc nhập nội dung nguồn ở khung phía trên rồi bấm “Sinh câu hỏi bằng Gemini AI” để tạo bản nháp mới."
            />
          ) : (
            <AdminTableContainer
              footer={
                <AdminPagination
                  page={safeDraftPage}
                  totalPages={draftTotalPages}
                  totalItems={filteredDrafts.length}
                  itemLabel="bản nháp"
                  onPageChange={setDraftPage}
                />
              }
            >
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="min-w-[280px] px-5 py-3.5">Nội dung câu hỏi</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Chủ đề</th>
                    <th
                      className="whitespace-nowrap px-4 py-3.5 text-center"
                      title="CSDL AIQuestionDrafts hiện chưa lưu trường mức độ"
                    >
                      Mức độ
                    </th>
                    <th className="min-w-[180px] px-4 py-3.5">Khóa học &amp; bài học nguồn</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Thời gian tạo</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Trạng thái</th>
                    <th className="w-20 whitespace-nowrap px-4 py-3.5 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedDrafts.map((d) => {
                    const badge = getReviewBadge(d.reviewStatus);
                    const isPending = d.reviewStatus === "Pending";

                    return (
                      <tr key={d.draftId} className="transition-colors hover:bg-slate-50/80">
                        <td className="max-w-[360px] px-5 py-4">
                          <button
                            type="button"
                            onClick={() => setDetailDraft(d)}
                            className="text-left"
                          >
                            <p
                              className="line-clamp-2 text-sm font-semibold text-slate-900 transition hover:text-indigo-600"
                              title={d.generatedContent}
                            >
                              {d.generatedContent}
                            </p>
                          </button>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-violet-700">
                              Draft #{d.draftId}
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-emerald-700">
                              AI đề xuất: {d.suggestedAnswer}
                            </span>
                            {d.approvedQuestionId && (
                              <>
                                <span>·</span>
                                <span className="font-semibold text-indigo-700">
                                  → Câu hỏi #{d.approvedQuestionId}
                                </span>
                              </>
                            )}
                            {d.validationWarning && (
                              <AdminBadge variant="amber">Cảnh báo kiểm tra</AdminBadge>
                            )}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4">
                          <AdminBadge variant="indigo">{getTopicLabel(d.topic)}</AdminBadge>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-center text-slate-400">
                          <span title="API/CSDL AIQuestionDrafts hiện chưa lưu trường mức độ">
                            —
                          </span>
                        </td>

                        <td className="max-w-[230px] px-4 py-4">
                          {d.sourceCourseTitle || d.sourceLessonTitle ? (
                            <div className="space-y-0.5">
                              {d.sourceCourseTitle && (
                                <p
                                  className="line-clamp-1 font-medium text-slate-800"
                                  title={d.sourceCourseTitle}
                                >
                                  {d.sourceCourseTitle}
                                </p>
                              )}
                              {d.sourceLessonTitle && (
                                <p
                                  className="line-clamp-1 text-[11px] text-slate-500"
                                  title={d.sourceLessonTitle}
                                >
                                  Bài: {d.sourceLessonTitle}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="italic text-slate-400">Nhập văn bản thủ công</span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-slate-600 tabular-nums">
                          {formatDateTime(d.createdAt)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-center">
                          <AdminBadge variant={badge.variant} dot className="whitespace-nowrap">
                            {badge.label}
                          </AdminBadge>
                        </td>

                        <td className="px-4 py-4 text-center">
                          <AdminRowActionMenu
                            ariaLabel={`Thao tác với bản nháp AI #${d.draftId}`}
                            disabled={busyDraftId === d.draftId}
                            widthClass="w-52"
                          >
                            {(close) => (
                              <div className="space-y-0.5 text-left text-xs">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    setDetailDraft(d);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                                >
                                  <span>Xem chi tiết bản nháp</span>
                                </button>

                                {isPending && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        openEditApproveModal(d);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-indigo-700 transition hover:bg-indigo-50"
                                    >
                                      <span>Chỉnh sửa &amp; Duyệt</span>
                                    </button>

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        setConfirmAction({ type: "approve", draft: d });
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-emerald-700 transition hover:bg-emerald-50"
                                    >
                                      <span>Duyệt vào ngân hàng</span>
                                    </button>

                                    <div className="my-1 border-t border-slate-100" />

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        setConfirmAction({ type: "reject", draft: d });
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-rose-600 transition hover:bg-rose-50"
                                    >
                                      <span>Từ chối bản nháp</span>
                                    </button>
                                  </>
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
            </AdminTableContainer>
          )}
        </div>
      ) : (
        /* ==================== 4. TAB LỊCH SỬ GỌI GEMINI API ==================== */
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <AdminStatCard
              label="Tổng lượt gọi Gemini AI"
              value={(logsData?.successCount ?? 0) + (logsData?.failedCount ?? 0)}
              subtext="Bao gồm sinh câu hỏi & giải thích đáp án"
              tone="violet"
              icon={<IconSparkles className="h-5 w-5" />}
            />
            <AdminStatCard
              label="Thành công (Success)"
              value={logsData?.successCount ?? 0}
              subtext="Phản hồi JSON hợp lệ từ Gemini API"
              tone="emerald"
              icon={<IconCheck className="h-5 w-5" />}
            />
            <AdminStatCard
              label="Lỗi / Timeout / Bỏ qua"
              value={logsData?.failedCount ?? 0}
              subtext="Các lần gọi lỗi hoặc hết hạn mức"
              tone="rose"
              icon={<IconAlertTriangle className="h-5 w-5" />}
            />
          </div>

          <AdminCard className="p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Tìm kiếm lịch sử gọi AI
                </label>
                <AdminSearchInput
                  value={logSearch}
                  onChange={(e) => {
                    setLogSearch(e.target.value);
                    setLogPage(1);
                  }}
                  placeholder="Tìm model, thông báo lỗi, người thực hiện..."
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Trạng thái
                </label>
                <AdminSelect
                  value={logStatusFilter}
                  onChange={(e) => {
                    setLogStatusFilter(e.target.value);
                    setLogPage(1);
                  }}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="Success">Thành công (Success)</option>
                  <option value="Failed">Thất bại / Lỗi (Failed)</option>
                </AdminSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Nội dung yêu cầu
                </label>
                <AdminSelect
                  value={logTypeFilter}
                  onChange={(e) => {
                    setLogTypeFilter(e.target.value);
                    setLogPage(1);
                  }}
                >
                  <option value="">Tất cả tác vụ</option>
                  <option value="GenerateQuestions">Sinh câu hỏi (GenerateQuestions)</option>
                  <option value="ExplainWrongAnswers">
                    Giải thích lỗi sai (ExplainWrongAnswers)
                  </option>
                </AdminSelect>
              </div>
            </div>
          </AdminCard>

          {loadingLogs ? (
            <AdminTableSkeleton rows={6} columns={8} />
          ) : !logsData || logsData.items.length === 0 ? (
            <AdminEmptyState
              icon={<IconClock className="h-6 w-6" />}
              title="Chưa có nhật ký gọi Gemini API nào"
              description="Các lần gọi Gemini sinh câu hỏi hoặc giải thích bài thi sẽ được ghi nhận đầy đủ tại đây."
            />
          ) : (
            <AdminTableContainer
              footer={
                <AdminPagination
                  page={logsData.page}
                  totalPages={logsData.totalPages}
                  totalItems={logsData.totalCount}
                  itemLabel="lượt gọi AI"
                  onPageChange={setLogPage}
                />
              }
            >
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="whitespace-nowrap px-5 py-3.5">Thời gian</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Người thực hiện</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Model Gemini</th>
                    <th className="min-w-[180px] px-4 py-3.5">Nội dung yêu cầu</th>
                    <th
                      className="whitespace-nowrap px-4 py-3.5 text-center"
                      title="API AIRequestLogs hiện chưa trả về số câu hỏi yêu cầu"
                    >
                      Số câu yêu cầu
                    </th>
                    <th
                      className="whitespace-nowrap px-4 py-3.5 text-center"
                      title="API AIRequestLogs hiện chưa trả về số câu hỏi tạo thành công"
                    >
                      Số câu tạo thành công
                    </th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Trạng thái</th>
                    <th className="min-w-[200px] px-5 py-3.5">Thông tin lỗi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsData.items.map((item) => (
                    <tr key={item.requestId} className="transition hover:bg-slate-50/80">
                      <td className="whitespace-nowrap px-5 py-3.5 text-slate-600 tabular-nums">
                        <p>{formatDateTime(item.createdAt)}</p>
                        <p className="font-mono text-[10px] text-slate-400">#{item.requestId}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="font-medium text-slate-800">
                          {item.requestedByName || "Hệ thống"}
                        </p>
                        {item.requestedByEmail && (
                          <p className="text-[11px] text-slate-400">{item.requestedByEmail}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-slate-700">
                        {item.modelName || "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {getRequestTypeLabel(item.requestType)}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.requestType} · HTTP {item.httpStatusCode ?? "—"} ·{" "}
                          {item.latencyMs !== null ? `${item.latencyMs}ms` : "—"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-400">
                        <span title="API AIRequestLogs hiện chưa lưu trường số câu hỏi yêu cầu">
                          —
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-400">
                        <span title="API AIRequestLogs hiện chưa lưu trường số câu hỏi tạo thành công">
                          —
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <AdminBadge
                          variant={item.status === "Success" ? "emerald" : "rose"}
                          dot
                        >
                          {item.status}
                        </AdminBadge>
                      </td>
                      <td className="max-w-xs px-5 py-3.5 text-rose-700">
                        {item.errorMessage ? (
                          <span className="line-clamp-2" title={item.errorMessage}>
                            {item.errorMessage}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminTableContainer>
          )}
        </div>
      )}

      {/* ==================== MODAL: CHI TIẾT BẢN NHÁP AI ==================== */}
      <AdminModal
        open={detailDraft !== null}
        onClose={() => setDetailDraft(null)}
        title={detailDraft ? `Chi tiết bản nháp AI #${detailDraft.draftId}` : ""}
        subtitle={
          detailDraft
            ? `Chủ đề: ${getTopicLabel(detailDraft.topic)} · Tạo lúc ${formatDateTime(detailDraft.createdAt)}`
            : undefined
        }
        footer={
          detailDraft ? (
            detailDraft.reviewStatus === "Pending" ? (
              <>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => setDetailDraft(null)}
                >
                  Đóng
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="dangerSoft"
                  onClick={() => setConfirmAction({ type: "reject", draft: detailDraft })}
                >
                  Từ chối
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => openEditApproveModal(detailDraft)}
                >
                  Chỉnh sửa &amp; Duyệt
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="success"
                  onClick={() => setConfirmAction({ type: "approve", draft: detailDraft })}
                >
                  <IconCheck className="h-4 w-4" />
                  <span>Duyệt vào ngân hàng</span>
                </AdminButton>
              </>
            ) : (
              <AdminButton type="button" variant="primary" onClick={() => setDetailDraft(null)}>
                Đóng
              </AdminButton>
            )
          ) : null
        }
      >
        {detailDraft && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge variant="indigo">{getTopicLabel(detailDraft.topic)}</AdminBadge>
              <AdminBadge variant={getReviewBadge(detailDraft.reviewStatus).variant} dot>
                {getReviewBadge(detailDraft.reviewStatus).label}
              </AdminBadge>
              {detailDraft.approvedQuestionId && (
                <AdminBadge variant="emerald">
                  Đã duyệt → Câu hỏi #{detailDraft.approvedQuestionId}
                </AdminBadge>
              )}
            </div>

            {detailDraft.validationWarning && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <strong>Cảnh báo kiểm tra tự động:</strong> {detailDraft.validationWarning}
              </div>
            )}

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Nội dung câu hỏi
              </p>
              <p className="mt-1.5 whitespace-pre-line text-sm font-semibold leading-relaxed text-slate-900">
                {detailDraft.generatedContent}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                4 phương án trả lời &amp; Đáp án đúng
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {OPTION_KEYS.map((key) => {
                  const isCorrect = detailDraft.suggestedAnswer === key;
                  return (
                    <div
                      key={key}
                      className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                        isCorrect
                          ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      <div>
                        <span className="mr-1.5 font-bold">{key}.</span>
                        {detailDraft.options[key]}
                      </div>
                      {isCorrect && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <IconCheck className="h-3 w-3" />
                          Đáp án đúng
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Giải thích bằng tiếng Việt
              </p>
              <div className="mt-1.5 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs leading-relaxed text-slate-700">
                {detailDraft.suggestedExplanation || "Chưa có lời giải thích tham khảo."}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Thông tin nguồn tạo câu hỏi
              </p>
              <dl className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Khóa học nguồn</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">
                    {detailDraft.sourceCourseTitle || "Nhập văn bản thủ công"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Bài học nguồn</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">
                    {detailDraft.sourceLessonTitle || "Không gắn bài học"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Người yêu cầu sinh AI</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">
                    {detailDraft.createdByName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Mã lô sinh (Batch ID)</dt>
                  <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {detailDraft.batchId}
                  </dd>
                </div>
                {detailDraft.reviewerName && detailDraft.reviewedAt && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Thông tin kiểm duyệt</dt>
                    <dd className="mt-0.5 font-semibold text-slate-800">
                      {detailDraft.reviewerName} · {formatDateTime(detailDraft.reviewedAt)}
                    </dd>
                  </div>
                )}
              </dl>
              {detailDraft.sourceText && (
                <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                  <p className="mb-1 text-[11px] font-semibold text-slate-500">
                    Trích đoạn nội dung nguồn:
                  </p>
                  <p className="line-clamp-4 whitespace-pre-line">{detailDraft.sourceText}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </AdminModal>

      {/* ==================== MODAL: CHỈNH SỬA & DUYỆT ==================== */}
      <AdminModal
        open={editModal !== null}
        onClose={() => {
          if (!savingApprove) setEditModal(null);
        }}
        title={editModal ? `Chỉnh sửa & Duyệt bản nháp AI #${editModal.draftId}` : ""}
        subtitle="Hiệu đính nội dung câu hỏi, đáp án và lời giải thích tiếng Việt trước khi duyệt vào bảng Questions."
      >
        {editModal && (
          <form onSubmit={handleSubmitEditApprove} className="space-y-4">
            {approveError && <AlertMessage variant="error" message={approveError} />}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Chủ đề</label>
                <AdminSelect
                  value={editModal.topic}
                  onChange={(e) =>
                    setEditModal({ ...editModal, topic: e.target.value as QuestionTopic })
                  }
                >
                  {TOPICS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </AdminSelect>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Đáp án đúng
                </label>
                <AdminSelect
                  value={editModal.correctAnswer}
                  onChange={(e) =>
                    setEditModal({
                      ...editModal,
                      correctAnswer: e.target.value as QuestionOptionKey,
                    })
                  }
                >
                  {OPTION_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Phương án {k}
                    </option>
                  ))}
                </AdminSelect>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nội dung câu hỏi *
              </label>
              <textarea
                required
                rows={3}
                value={editModal.content}
                onChange={(e) => setEditModal({ ...editModal, content: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {OPTION_KEYS.map((key) => (
                <div key={key}>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Phương án {key} *
                  </label>
                  <AdminInput
                    type="text"
                    required
                    value={editModal.options[key]}
                    onChange={(e) =>
                      setEditModal({
                        ...editModal,
                        options: { ...editModal.options, [key]: e.target.value },
                      })
                    }
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Lời giải thích tham khảo (tiếng Việt)
              </label>
              <textarea
                rows={3}
                value={editModal.explanation}
                onChange={(e) => setEditModal({ ...editModal, explanation: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={savingApprove}
                onClick={() => setEditModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="success" loading={savingApprove}>
                Lưu &amp; Duyệt vào Ngân hàng
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== CONFIRM DIALOG: DUYỆT / TỪ CHỐI ==================== */}
      <AdminConfirmDialog
        open={confirmAction !== null}
        variant={confirmAction?.type === "approve" ? "success" : "danger"}
        loading={busyDraftId !== null}
        title={
          confirmAction?.type === "approve"
            ? `Duyệt bản nháp AI #${confirmAction.draft.draftId} vào ngân hàng chính thức?`
            : confirmAction?.type === "reject"
              ? `Từ chối bản nháp AI #${confirmAction.draft.draftId}?`
              : ""
        }
        description={
          confirmAction?.type === "approve"
            ? "Bản nháp này sẽ được chuyển thành 1 câu hỏi chính thức trong bảng Questions (quan hệ 1-1) và có thể gán vào các bài kiểm tra."
            : "Bản nháp sẽ chuyển sang trạng thái Đã từ chối (Rejected) và không được đưa vào ngân hàng câu hỏi chính thức."
        }
        confirmLabel={
          confirmAction?.type === "approve" ? "Xác nhận duyệt" : "Từ chối bản nháp"
        }
        onCancel={() => {
          if (busyDraftId === null) setConfirmAction(null);
        }}
        onConfirm={() => void handleConfirmDraftAction()}
      />
    </div>
  );
}
