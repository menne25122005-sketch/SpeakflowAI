"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminInput,
  AdminMetricStrip,
  AdminModal,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
  IconCheck,
  IconPlus,
  IconQuestionBank,
  IconSparkles,
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import {
  DEFAULT_QUESTION_DIFFICULTY_OPTIONS,
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  mergeCurrentOption,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AIQuestionDraftItemResponse,
  AdminCourseListItemResponse,
  AdminLessonItemResponse,
  QuestionDifficulty,
  QuestionItemResponse,
  QuestionOptionKey,
  QuestionTopic,
} from "@/types";

const TOPICS: { value: QuestionTopic; label: string }[] = [
  { value: "Vocabulary", label: "Từ vựng (Vocabulary)" },
  { value: "Grammar", label: "Ngữ pháp (Grammar)" },
  { value: "Reading", label: "Đọc hiểu (Reading)" },
];

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const PAGE_SIZE = 10;

interface QuestionFormState {
  topic: QuestionTopic;
  content: string;
  options: Record<QuestionOptionKey, string>;
  correctAnswer: QuestionOptionKey;
  explanation: string;
  courseId: string;
  sourceLessonId: string;
  status: string;
}

const EMPTY_FORM: QuestionFormState = {
  topic: "Vocabulary",
  content: "",
  options: { A: "", B: "", C: "", D: "" },
  correctAnswer: "A",
  explanation: "",
  courseId: "",
  sourceLessonId: "",
  status: "Active",
};

function getTopicLabel(topic: string): string {
  return TOPICS.find((t) => t.value === topic)?.label ?? topic;
}

function getReviewBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Pending":
      return { label: "Chờ duyệt", variant: "amber" };
    case "Approved":
      return { label: "Đã duyệt", variant: "emerald" };
    case "Rejected":
      return { label: "Đã từ chối", variant: "rose" };
    default:
      return { label: status, variant: "neutral" };
  }
}

function getQuestionStatusBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Active":
      return { label: "Đang dùng", variant: "emerald" };
    case "Inactive":
      return { label: "Tạm ẩn", variant: "amber" };
    case "Archived":
      return { label: "Lưu trữ", variant: "neutral" };
    default:
      return { label: status, variant: "neutral" };
  }
}

export default function AdminQuestionsPage() {
  const toast = useAdminToast();
  const [activeTab, setActiveTab] = useState<"bank" | "drafts">("bank");

  // Dynamic options từ Quản lý danh mục (QUESTION_TOPIC, QUESTION_DIFFICULTY)
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );
  const { options: difficultyOptions } = useCategoryOptions(
    "QUESTION_DIFFICULTY",
    DEFAULT_QUESTION_DIFFICULTY_OPTIONS,
  );

  // Reference data
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [filterLessons, setFilterLessons] = useState<AdminLessonItemResponse[]>([]);

  // Filters & Pagination
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [lessonFilter, setLessonFilter] = useState<string>("");
  const [topicFilter, setTopicFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string>("");
  const [draftStatusFilter, setDraftStatusFilter] = useState<string>("Pending");
  const [search, setSearch] = useState<string>("");
  const [bankPage, setBankPage] = useState<number>(1);
  const [draftPage, setDraftPage] = useState<number>(1);

  // Đọc bộ lọc sâu từ URL query (?courseId=...&lessonId=...&tab=drafts) khi điều hướng từ trang Bài kiểm tra
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qCourseId = params.get("courseId");
    const qLessonId = params.get("lessonId");
    const qTab = params.get("tab");
    if (!qCourseId && !qLessonId && qTab !== "drafts") return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (qCourseId && /^\d+$/.test(qCourseId)) {
        setCourseFilter(qCourseId);
        try {
          const content = await courseService.getCourseContent(Number(qCourseId));
          if (!cancelled) {
            setFilterLessons(content.sections.flatMap((s) => s.lessons));
          }
        } catch {
          // Bỏ qua lỗi tải phụ
        }
      }
      if (!cancelled && qLessonId && /^\d+$/.test(qLessonId)) {
        setLessonFilter(qLessonId);
      }
      if (!cancelled && qTab === "drafts") {
        setActiveTab("drafts");
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Real API Lists & Global Stats
  const [allOfficialQuestions, setAllOfficialQuestions] = useState<QuestionItemResponse[]>([]);
  const [questions, setQuestions] = useState<QuestionItemResponse[]>([]);
  const [drafts, setDrafts] = useState<AIQuestionDraftItemResponse[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Detail preview modal for official question
  const [detailQuestion, setDetailQuestion] = useState<QuestionItemResponse | null>(null);

  // Manual create / edit modal OR Approve-with-edit modal
  const [editorMode, setEditorMode] = useState<"create" | "editQuestion" | "approveDraft" | null>(
    null,
  );
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [approvingDraftId, setApprovingDraftId] = useState<number | null>(null);
  const [formState, setFormState] = useState<QuestionFormState>(EMPTY_FORM);
  const [modalLessons, setModalLessons] = useState<AdminLessonItemResponse[]>([]);
  const [savingForm, setSavingForm] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Gemini AI Generate modal
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(false);
  const [aiCourseId, setAiCourseId] = useState<string>("");
  const [aiLessons, setAiLessons] = useState<AdminLessonItemResponse[]>([]);
  const [aiLessonId, setAiLessonId] = useState<string>("");
  const [aiSourceText, setAiSourceText] = useState<string>("");
  const [loadingTranscript, setLoadingTranscript] = useState<boolean>(false);
  const [aiTopic, setAiTopic] = useState<QuestionTopic>("Vocabulary");
  const [aiDifficulty, setAiDifficulty] = useState<QuestionDifficulty>("Medium");
  const [aiCount, setAiCount] = useState<number>(5);
  const [generatingAi, setGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Confirm Dialogs & Inline busy id
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { type: "rejectDraft"; draft: AIQuestionDraftItemResponse }
    | { type: "deleteQuestion"; question: QuestionItemResponse }
    | null
  >(null);

  const loadLessonsForCourse = useCallback(
    async (courseIdStr: string): Promise<AdminLessonItemResponse[]> => {
      const cid = Number(courseIdStr);
      if (!cid || Number.isNaN(cid)) return [];
      try {
        const content = await courseService.getCourseContent(cid);
        return content.sections.flatMap((s) => s.lessons);
      } catch {
        return [];
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    courseService
      .getAdminCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {
        // Bỏ qua lỗi tải phụ
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleCourseFilterChange = async (nextCourseId: string) => {
    setCourseFilter(nextCourseId);
    setLessonFilter("");
    setBankPage(1);
    setDraftPage(1);
    if (!nextCourseId) {
      setFilterLessons([]);
      return;
    }
    const lessons = await loadLessonsForCourse(nextCourseId);
    setFilterLessons(lessons);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const courseIdNum = courseFilter ? Number(courseFilter) : undefined;
      const lessonIdNum = lessonFilter ? Number(lessonFilter) : undefined;
      const hasQuestionFilters = Boolean(
        courseIdNum ||
          lessonIdNum ||
          topicFilter ||
          statusFilter ||
          sourceTypeFilter ||
          search.trim(),
      );

      const [filteredQuestions, allQuestions, dList, pendingList] = await Promise.all([
        quizService.getAdminQuestions({
          courseId: courseIdNum,
          lessonId: lessonIdNum,
          topic: topicFilter || undefined,
          status: statusFilter || undefined,
          sourceType: sourceTypeFilter || undefined,
          search: search.trim() || undefined,
        }),
        hasQuestionFilters ? quizService.getAdminQuestions() : Promise.resolve(null),
        quizService.getAdminDrafts({
          reviewStatus: draftStatusFilter || undefined,
          courseId: courseIdNum,
          lessonId: lessonIdNum,
          topic: topicFilter || undefined,
          search: search.trim() || undefined,
        }),
        quizService.getAdminDrafts({ reviewStatus: "Pending" }),
      ]);

      setQuestions(filteredQuestions);
      setAllOfficialQuestions(allQuestions ?? filteredQuestions);
      setDrafts(dList);
      setPendingCount(pendingList.length);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải dữ liệu ngân hàng câu hỏi.").message);
    } finally {
      setLoading(false);
    }
  }, [
    courseFilter,
    lessonFilter,
    topicFilter,
    statusFilter,
    sourceTypeFilter,
    draftStatusFilter,
    search,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadData, search]);

  // Real statistics computed strictly from API response
  const stats = useMemo(() => {
    const totalOfficial = allOfficialQuestions.length;
    const manualCount = allOfficialQuestions.filter((q) => q.sourceType === "Manual").length;
    const aiApprovedCount = allOfficialQuestions.filter((q) => q.sourceType === "AI").length;
    return {
      totalOfficial,
      manualCount,
      aiApprovedCount,
      pendingAiDrafts: pendingCount,
    };
  }, [allOfficialQuestions, pendingCount]);

  const bankTotalPages = Math.max(1, Math.ceil(questions.length / PAGE_SIZE));
  const safeBankPage = Math.min(bankPage, bankTotalPages);
  const pagedQuestions = useMemo(() => {
    const start = (safeBankPage - 1) * PAGE_SIZE;
    return questions.slice(start, start + PAGE_SIZE);
  }, [questions, safeBankPage]);

  const draftTotalPages = Math.max(1, Math.ceil(drafts.length / PAGE_SIZE));
  const safeDraftPage = Math.min(draftPage, draftTotalPages);
  const pagedDrafts = useMemo(() => {
    const start = (safeDraftPage - 1) * PAGE_SIZE;
    return drafts.slice(start, start + PAGE_SIZE);
  }, [drafts, safeDraftPage]);

  async function handleModalCourseChange(newCourseId: string) {
    setFormState((prev) => ({ ...prev, courseId: newCourseId, sourceLessonId: "" }));
    const lessons = await loadLessonsForCourse(newCourseId);
    setModalLessons(lessons);
  }

  async function openCreateModal() {
    setFormError(null);
    setEditingQuestionId(null);
    setApprovingDraftId(null);
    setFormState(EMPTY_FORM);
    setModalLessons([]);
    setEditorMode("create");
  }

  async function openEditQuestionModal(q: QuestionItemResponse) {
    setFormError(null);
    setEditingQuestionId(q.questionId);
    setApprovingDraftId(null);
    const courseIdStr = q.sourceCourseId ? String(q.sourceCourseId) : "";
    setFormState({
      topic: (q.topic as QuestionTopic) || "Vocabulary",
      content: q.content,
      options: {
        A: q.options.A ?? "",
        B: q.options.B ?? "",
        C: q.options.C ?? "",
        D: q.options.D ?? "",
      },
      correctAnswer: (q.correctAnswer as QuestionOptionKey) || "A",
      explanation: q.explanation ?? "",
      courseId: courseIdStr,
      sourceLessonId: q.sourceLessonId ? String(q.sourceLessonId) : "",
      status: q.status,
    });
    setModalLessons(courseIdStr ? await loadLessonsForCourse(courseIdStr) : []);
    setEditorMode("editQuestion");
  }

  async function openApproveDraftModal(d: AIQuestionDraftItemResponse) {
    setFormError(null);
    setEditingQuestionId(null);
    setApprovingDraftId(d.draftId);
    const courseIdStr = d.sourceCourseId ? String(d.sourceCourseId) : "";
    setFormState({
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
      courseId: courseIdStr,
      sourceLessonId: d.sourceLessonId ? String(d.sourceLessonId) : "",
      status: "Active",
    });
    setModalLessons(courseIdStr ? await loadLessonsForCourse(courseIdStr) : []);
    setEditorMode("approveDraft");
  }

  async function handleSaveForm(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    setFormError(null);

    const payload = {
      topic: formState.topic,
      content: formState.content.trim(),
      options: {
        A: formState.options.A.trim(),
        B: formState.options.B.trim(),
        C: formState.options.C.trim(),
        D: formState.options.D.trim(),
      },
      correctAnswer: formState.correctAnswer,
      explanation: formState.explanation.trim() || null,
      sourceLessonId: formState.sourceLessonId ? Number(formState.sourceLessonId) : null,
      status: formState.status,
    };

    try {
      if (editorMode === "create") {
        await quizService.createAdminQuestion(payload);
        toast.success("Đã thêm câu hỏi thủ công vào ngân hàng chính thức.");
      } else if (editorMode === "editQuestion" && editingQuestionId) {
        await quizService.updateAdminQuestion(editingQuestionId, payload);
        toast.success(`Đã cập nhật câu hỏi #${editingQuestionId}.`);
      } else if (editorMode === "approveDraft" && approvingDraftId) {
        const res = await quizService.approveDraft(approvingDraftId, payload);
        toast.success(
          `Đã duyệt bản nháp #${approvingDraftId} vào ngân hàng chính thức (#${res.approvedQuestionId}).`,
        );
      }

      setEditorMode(null);
      await loadData();
    } catch (err) {
      setFormError(parseApiError(err, "Không thể lưu câu hỏi.").message);
    } finally {
      setSavingForm(false);
    }
  }

  async function handleQuickApprove(draft: AIQuestionDraftItemResponse) {
    setBusyId(draft.draftId);
    setError(null);
    try {
      const res = await quizService.approveDraft(draft.draftId);
      toast.success(
        `Đã duyệt câu hỏi AI #${draft.draftId} → Câu hỏi chính thức #${res.approvedQuestionId}.`,
      );
      await loadData();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể duyệt bản nháp câu hỏi AI.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmAction() {
    if (!confirmState) return;
    if (confirmState.type === "rejectDraft") {
      const draft = confirmState.draft;
      setBusyId(draft.draftId);
      try {
        await quizService.rejectDraft(draft.draftId);
        toast.success(`Đã từ chối bản nháp câu hỏi AI #${draft.draftId}.`);
        setConfirmState(null);
        await loadData();
      } catch (err) {
        toast.error(parseApiError(err, "Không thể từ chối bản nháp câu hỏi AI.").message);
      } finally {
        setBusyId(null);
      }
      return;
    }

    const q = confirmState.question;
    setBusyId(q.questionId);
    try {
      const res = await quizService.deleteAdminQuestion(q.questionId);
      toast.success(res.message || "Đã xử lý xóa câu hỏi.");
      setConfirmState(null);
      await loadData();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa câu hỏi.").message);
    } finally {
      setBusyId(null);
    }
  }

  // Gemini AI modal handlers
  function openAiModal() {
    setAiError(null);
    setAiModalOpen(true);
  }

  async function handleAiCourseChange(newCourseId: string) {
    setAiCourseId(newCourseId);
    setAiLessonId("");
    const lessons = await loadLessonsForCourse(newCourseId);
    setAiLessons(lessons);
  }

  async function handleAiLessonChange(newLessonId: string) {
    setAiLessonId(newLessonId);
    if (!newLessonId) return;

    setLoadingTranscript(true);
    setAiError(null);
    try {
      const detail = await courseService.getLesson(Number(newLessonId));
      if (detail.transcriptText && detail.transcriptText.trim().length > 0) {
        setAiSourceText(detail.transcriptText);
      } else if (detail.description && detail.description.trim().length > 0) {
        setAiSourceText(`${detail.title}\n\n${detail.description}`);
      } else {
        setAiSourceText("");
      }
    } catch {
      // Cho phép người dùng tự nhập văn bản nguồn
    } finally {
      setLoadingTranscript(false);
    }
  }

  async function handleGenerateAi(e: FormEvent) {
    e.preventDefault();
    setGeneratingAi(true);
    setAiError(null);
    try {
      const res = await quizService.generateAIQuestions({
        sourceLessonId: aiLessonId ? Number(aiLessonId) : null,
        sourceText: aiSourceText.trim() || null,
        topic: aiTopic,
        questionCount: aiCount,
        difficulty: aiDifficulty,
      });

      setAiModalOpen(false);
      setActiveTab("drafts");
      setDraftStatusFilter("Pending");
      setDraftPage(1);
      toast.success(
        `English Lab AI (${res.modelName}) đã sinh ${res.generatedCount} câu hỏi nháp ở trạng thái Chờ duyệt${
          res.latencyMs ? ` (${(res.latencyMs / 1000).toFixed(1)}s)` : ""
        }.`,
      );
      await loadData();
    } catch (err) {
      setAiError(parseApiError(err, "Không thể sinh câu hỏi từ Google Gemini AI.").message);
    } finally {
      setGeneratingAi(false);
    }
  }

  const hasActiveFilters = Boolean(
    search.trim() ||
      courseFilter ||
      lessonFilter ||
      topicFilter ||
      statusFilter ||
      sourceTypeFilter,
  );

  function handleResetFilters() {
    setSearch("");
    setCourseFilter("");
    setFilterLessons([]);
    setLessonFilter("");
    setTopicFilter("");
    setStatusFilter("");
    setSourceTypeFilter("");
    setBankPage(1);
    setDraftPage(1);
  }

  return (
    <div className="space-y-5">
      {/* A. Header — đúng 2 nút hành động nằm cùng 1 hàng trên desktop */}
      <AdminPageHeader
        title="Ngân hàng câu hỏi & AI Gemini"
        description="Quản lý câu hỏi trắc nghiệm chính thức và kiểm duyệt các bản nháp sinh tự động từ Google Gemini AI."
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              className="whitespace-nowrap"
              onClick={() => void openCreateModal()}
            >
              <IconPlus className="h-4 w-4 text-blue-700" />
              <span>Tạo câu hỏi thủ công</span>
            </AdminButton>
            <AdminButton
              type="button"
              variant="ai"
              size="md"
              className="whitespace-nowrap"
              onClick={openAiModal}
            >
              <IconSparkles className="h-4 w-4" />
              <span>Sinh câu hỏi bằng Gemini AI</span>
            </AdminButton>
          </div>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* B. Dải thống kê phẳng 1 khối (100% dữ liệu thực từ API) */}
      <AdminMetricStrip
        ariaLabel="Thống kê ngân hàng câu hỏi"
        items={[
          {
            label: "Tổng số câu hỏi chính thức",
            value: loading ? "—" : stats.totalOfficial,
            subtext: "Câu hỏi đã lưu trong bảng Questions",
            tone: "blue",
          },
          {
            label: "Câu hỏi tạo thủ công",
            value: loading ? "—" : stats.manualCount,
            subtext: "Biên soạn trực tiếp bởi quản trị viên",
            tone: "slate",
          },
          {
            label: "Câu hỏi được duyệt từ AI",
            value: loading ? "—" : stats.aiApprovedCount,
            subtext: "Đã kiểm duyệt từ bản nháp Gemini AI",
            tone: "emerald",
          },
          {
            label: "Bản nháp AI chờ duyệt",
            value: loading ? "—" : stats.pendingAiDrafts,
            subtext: "Cần Admin kiểm duyệt trước khi đưa vào đề",
            tone: "amber",
          },
        ]}
      />

      {/* C–F. Khối dữ liệu thống nhất (Tabs + Bộ lọc + Bảng / Danh sách + Phân trang) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Header tích hợp Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div className="inline-flex flex-wrap rounded-md border border-slate-200/80 bg-white/55 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("bank")}
              className={`inline-flex items-center gap-2 rounded px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === "bank"
                  ? "bg-blue-700 text-white"
                  : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
              }`}
            >
              <IconQuestionBank className="h-4 w-4" />
              <span>Ngân hàng câu hỏi chính thức</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  activeTab === "bank"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {stats.totalOfficial}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("drafts")}
              className={`inline-flex items-center gap-2 rounded px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === "drafts"
                  ? "bg-blue-700 text-white"
                  : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
              }`}
            >
              <IconSparkles className="h-4 w-4" />
              <span>Bản nháp AI chờ duyệt</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  activeTab === "drafts"
                    ? "bg-white/20 text-white"
                    : pendingCount > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                {pendingCount}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <AdminBadge variant="indigo">
              {activeTab === "bank"
                ? `${questions.length.toLocaleString("vi-VN")} câu hỏi`
                : `${drafts.length.toLocaleString("vi-VN")} bản nháp`}
            </AdminBadge>
          </div>
        </div>

        {/* Thanh bộ lọc tích hợp */}
        <div className="border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:px-5">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-4">
              <AdminSearchInput
                aria-label="Tìm nội dung câu hỏi"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setBankPage(1);
                  setDraftPage(1);
                }}
                placeholder="Tìm nội dung câu hỏi..."
              />
            </div>

            <div className="lg:col-span-4">
              <AdminSelect
                aria-label="Lọc theo khóa học"
                value={courseFilter}
                onChange={(e) => void handleCourseFilterChange(e.target.value)}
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
              <AdminSelect
                aria-label="Lọc theo bài học"
                value={lessonFilter}
                onChange={(e) => {
                  setLessonFilter(e.target.value);
                  setBankPage(1);
                  setDraftPage(1);
                }}
                disabled={!courseFilter}
              >
                <option value="">
                  {courseFilter ? "Tất cả bài học" : "Chọn khóa học trước"}
                </option>
                {filterLessons.map((l) => (
                  <option key={l.lessonId} value={l.lessonId}>
                    {l.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div className="lg:col-span-4">
              <AdminSelect
                aria-label="Lọc theo chủ đề"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setBankPage(1);
                  setDraftPage(1);
                }}
              >
                <option value="">Tất cả chủ đề</option>
                {topicOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </AdminSelect>
            </div>

            {activeTab === "bank" ? (
              <>
                <div className="lg:col-span-4">
                  <AdminSelect
                    aria-label="Lọc theo trạng thái"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setBankPage(1);
                    }}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="Active">Đang dùng (Active)</option>
                    <option value="Inactive">Tạm ẩn (Inactive)</option>
                    <option value="Archived">Lưu trữ (Archived)</option>
                  </AdminSelect>
                </div>

                <div className="flex items-center gap-2 lg:col-span-4">
                  <AdminSelect
                    aria-label="Lọc theo nguồn câu hỏi"
                    className="flex-1"
                    value={sourceTypeFilter}
                    onChange={(e) => {
                      setSourceTypeFilter(e.target.value);
                      setBankPage(1);
                    }}
                  >
                    <option value="">Tất cả nguồn</option>
                    <option value="Manual">Thủ công (Manual)</option>
                    <option value="AI">Gemini AI (Đã duyệt)</option>
                  </AdminSelect>
                  {hasActiveFilters && (
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={handleResetFilters}
                    >
                      Đặt lại
                    </AdminButton>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 sm:col-span-1 lg:col-span-8">
                <AdminSelect
                  aria-label="Lọc theo trạng thái kiểm duyệt"
                  className="sm:w-56"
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
                {hasActiveFilters && (
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={handleResetFilters}
                  >
                    Đặt lại
                  </AdminButton>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Nội dung Tab */}
        {activeTab === "bank" ? (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="min-w-[280px] px-5 py-3">Nội dung câu hỏi</th>
                    <th className="min-w-[180px] px-4 py-3">Khóa học / Bài học</th>
                    <th className="whitespace-nowrap px-4 py-3">Chủ đề</th>
                    <th
                      className="whitespace-nowrap px-4 py-3 text-center"
                      title="CSDL Questions hiện tại chưa lưu trường mức độ"
                    >
                      Mức độ
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Nguồn</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                    <th className="whitespace-nowrap px-4 py-3">Ngày tạo</th>
                    <th className="w-20 whitespace-nowrap px-4 py-3 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loading ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-5 py-3.5">
                          <div className="h-4 w-64 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-40 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-36 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-5 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="mx-auto h-4 w-8 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="mx-auto h-5 w-16 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="mx-auto h-5 w-20 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-24 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="mx-auto h-8 w-8 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : questions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-800">
                          {hasActiveFilters
                            ? "Không tìm thấy câu hỏi nào khớp với bộ lọc"
                            : "Chưa có câu hỏi nào trong ngân hàng chính thức"}
                        </p>
                        <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
                          {hasActiveFilters
                            ? "Thử thay đổi điều kiện lọc hoặc đặt lại bộ lọc để xem toàn bộ câu hỏi hiện có."
                            : "Bắt đầu xây dựng ngân hàng câu hỏi bằng cách tạo thủ công hoặc dùng Google Gemini AI sinh bản nháp từ nội dung bài học."}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void openCreateModal()}
                          >
                            <IconPlus className="h-4 w-4 text-blue-700" />
                            <span>Tạo câu hỏi thủ công</span>
                          </AdminButton>
                          <AdminButton type="button" variant="ai" size="sm" onClick={openAiModal}>
                            <IconSparkles className="h-4 w-4" />
                            <span>Sinh câu hỏi bằng AI</span>
                          </AdminButton>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    pagedQuestions.map((q) => {
                      const statusBadge = getQuestionStatusBadge(q.status);
                      const isUsedInQuiz = q.quizUsageCount > 0;
                      return (
                        <tr key={q.questionId} className="transition-colors hover:bg-blue-50/40">
                          <td className="max-w-[360px] px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => setDetailQuestion(q)}
                              className="text-left"
                            >
                              <p
                                className="line-clamp-2 text-sm font-semibold text-slate-900 transition hover:text-blue-700"
                                title={q.content}
                              >
                                {q.content}
                              </p>
                            </button>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-slate-400">
                                #{q.questionId}
                              </span>
                              <span>·</span>
                              <span className="font-semibold text-emerald-700">
                                Đáp án đúng: {q.correctAnswer}
                              </span>
                              {isUsedInQuiz && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-700">
                                    Đang dùng trong {q.quizUsageCount} đề thi
                                  </span>
                                </>
                              )}
                            </div>
                          </td>

                          <td className="max-w-[240px] px-4 py-3.5">
                            {q.sourceCourseTitle || q.sourceLessonTitle ? (
                              <div className="space-y-0.5">
                                {q.sourceCourseTitle && (
                                  <p
                                    className="line-clamp-1 font-medium text-slate-800"
                                    title={q.sourceCourseTitle}
                                  >
                                    {q.sourceCourseTitle}
                                  </p>
                                )}
                                {q.sourceLessonTitle && (
                                  <p
                                    className="line-clamp-1 text-[11px] text-slate-500"
                                    title={q.sourceLessonTitle}
                                  >
                                    Bài: {q.sourceLessonTitle}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="italic text-slate-400">Chưa gắn khóa học</span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <AdminBadge variant="indigo">{getTopicLabel(q.topic)}</AdminBadge>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-400">
                            <span title="API/CSDL hiện tại chưa lưu trường mức độ cho câu hỏi chính thức">
                              —
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-center">
                            <AdminBadge variant={q.sourceType === "AI" ? "violet" : "sky"}>
                              {q.sourceType === "AI" ? "AI" : "Manual"}
                            </AdminBadge>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-center">
                            <AdminBadge variant={statusBadge.variant} dot>
                              {statusBadge.label}
                            </AdminBadge>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 tabular-nums">
                            {formatDateTime(q.createdAt)}
                          </td>

                          <td className="px-4 py-3.5 text-center">
                            <AdminRowActionMenu
                              ariaLabel={`Thao tác với câu hỏi #${q.questionId}`}
                              disabled={busyId === q.questionId}
                              widthClass="w-52"
                            >
                              {(close) => (
                                <div className="space-y-0.5 text-left text-xs">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setDetailQuestion(q);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                                  >
                                    <span>Xem chi tiết</span>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      void openEditQuestionModal(q);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                                  >
                                    <span>Chỉnh sửa câu hỏi</span>
                                  </button>

                                  <div className="my-1 border-t border-slate-100" />

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      setConfirmState({ type: "deleteQuestion", question: q });
                                    }}
                                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50"
                                  >
                                    <span>
                                      {isUsedInQuiz ? "Chuyển sang Lưu trữ" : "Xóa / Lưu trữ"}
                                    </span>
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
              page={safeBankPage}
              totalPages={bankTotalPages}
              totalItems={questions.length}
              itemLabel="câu hỏi"
              onPageChange={setBankPage}
            />
          </>
        ) : (
          <>
            <div className="divide-y divide-slate-200/75 bg-white/35">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="animate-pulse space-y-3 px-4 py-5 sm:px-5">
                    <div className="flex gap-2">
                      <div className="h-5 w-24 rounded bg-slate-200/80" />
                      <div className="h-5 w-28 rounded bg-slate-200/70" />
                    </div>
                    <div className="h-4 w-3/4 rounded bg-slate-200/80" />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="h-10 rounded bg-slate-200/60" />
                      <div className="h-10 rounded bg-slate-200/60" />
                    </div>
                  </div>
                ))
              ) : drafts.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="font-heading text-sm font-semibold text-slate-800">
                    Chưa có bản nháp câu hỏi AI nào ở trạng thái đã chọn
                  </p>
                  <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
                    Câu hỏi sinh từ Google Gemini AI sẽ luôn lưu dưới dạng bản nháp chờ Admin kiểm duyệt trước khi đưa vào ngân hàng chính thức.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void openCreateModal()}
                    >
                      <IconPlus className="h-4 w-4 text-blue-700" />
                      <span>Tạo câu hỏi thủ công</span>
                    </AdminButton>
                    <AdminButton type="button" variant="ai" size="sm" onClick={openAiModal}>
                      <IconSparkles className="h-4 w-4" />
                      <span>Sinh câu hỏi bằng AI</span>
                    </AdminButton>
                  </div>
                </div>
              ) : (
                pagedDrafts.map((d) => {
                  const badge = getReviewBadge(d.reviewStatus);
                  const isPending = d.reviewStatus === "Pending";

                  return (
                    <div key={d.draftId} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-blue-800">
                            AI Draft #{d.draftId}
                          </span>
                          <AdminBadge variant="indigo">{getTopicLabel(d.topic)}</AdminBadge>
                          <AdminBadge variant={badge.variant} dot>
                            {badge.label}
                          </AdminBadge>
                          {d.approvedQuestionId && (
                            <AdminBadge variant="emerald">
                              → Câu hỏi #{d.approvedQuestionId}
                            </AdminBadge>
                          )}
                        </div>

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-2">
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => void openApproveDraftModal(d)}
                            >
                              Sửa &amp; Duyệt
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="success"
                              size="xs"
                              loading={busyId === d.draftId}
                              onClick={() => void handleQuickApprove(d)}
                            >
                              <IconCheck className="h-3.5 w-3.5" />
                              <span>Duyệt ngay</span>
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="dangerSoft"
                              size="xs"
                              disabled={busyId === d.draftId}
                              onClick={() => setConfirmState({ type: "rejectDraft", draft: d })}
                            >
                              Từ chối
                            </AdminButton>
                          </div>
                        )}
                      </div>

                      {d.validationWarning && (
                        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
                          <strong>Cảnh báo kiểm tra tự động:</strong> {d.validationWarning}
                        </div>
                      )}

                      <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-relaxed text-slate-900">
                        {d.generatedContent}
                      </p>

                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {OPTION_KEYS.map((key) => {
                          const isSuggested = d.suggestedAnswer === key;
                          return (
                            <div
                              key={key}
                              className={`flex items-start justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                                isSuggested
                                  ? "border-emerald-300 bg-emerald-50/90 font-semibold text-emerald-900"
                                  : "border-slate-200/80 bg-white/60 text-slate-700"
                              }`}
                            >
                              <div>
                                <span className="mr-1.5 font-bold">{key}.</span>
                                {d.options[key]}
                              </div>
                              {isSuggested && (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <IconCheck className="h-3 w-3" />
                                  AI đề xuất
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {d.suggestedExplanation && (
                        <div className="mt-3 rounded-md border border-blue-200/70 bg-blue-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                          <strong className="text-blue-800">Giải thích AI đề xuất:</strong>{" "}
                          {d.suggestedExplanation}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        {d.sourceCourseTitle && (
                          <span>
                            Khóa học:{" "}
                            <strong className="text-slate-700">{d.sourceCourseTitle}</strong>
                          </span>
                        )}
                        {d.sourceLessonTitle && (
                          <span>
                            Bài học nguồn:{" "}
                            <strong className="text-slate-700">{d.sourceLessonTitle}</strong>
                          </span>
                        )}
                        <span>Tạo lúc: {formatDateTime(d.createdAt)}</span>
                        {d.reviewerName && d.reviewedAt && (
                          <span>
                            Duyệt bởi {d.reviewerName} lúc {formatDateTime(d.reviewedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <AdminPagination
              page={safeDraftPage}
              totalPages={draftTotalPages}
              totalItems={drafts.length}
              itemLabel="bản nháp"
              onPageChange={setDraftPage}
            />
          </>
        )}
      </section>

      {/* Modal: Question Detail View */}
      <AdminModal
        open={detailQuestion !== null}
        onClose={() => setDetailQuestion(null)}
        title={detailQuestion ? `Chi tiết câu hỏi #${detailQuestion.questionId}` : ""}
        subtitle={
          detailQuestion
            ? `${getTopicLabel(detailQuestion.topic)} · Nguồn: ${detailQuestion.sourceType === "AI" ? "Gemini AI (Đã duyệt)" : "Thủ công"}`
            : undefined
        }
        footer={
          detailQuestion ? (
            <>
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => setDetailQuestion(null)}
              >
                Đóng
              </AdminButton>
              <AdminButton
                type="button"
                variant="primary"
                onClick={() => {
                  const target = detailQuestion;
                  setDetailQuestion(null);
                  void openEditQuestionModal(target);
                }}
              >
                Chỉnh sửa câu hỏi
              </AdminButton>
            </>
          ) : null
        }
      >
        {detailQuestion && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge variant="indigo">{getTopicLabel(detailQuestion.topic)}</AdminBadge>
              <AdminBadge variant={detailQuestion.sourceType === "AI" ? "violet" : "sky"}>
                {detailQuestion.sourceType === "AI" ? "AI" : "Manual"}
              </AdminBadge>
              <AdminBadge variant={getQuestionStatusBadge(detailQuestion.status).variant} dot>
                {getQuestionStatusBadge(detailQuestion.status).label}
              </AdminBadge>
              {detailQuestion.quizUsageCount > 0 && (
                <AdminBadge variant="neutral">
                  Đang dùng trong {detailQuestion.quizUsageCount} đề thi
                </AdminBadge>
              )}
            </div>

            <p className="whitespace-pre-line text-sm font-semibold leading-relaxed text-slate-900">
              {detailQuestion.content}
            </p>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {OPTION_KEYS.map((key) => {
                const isCorrect = detailQuestion.correctAnswer === key;
                return (
                  <div
                    key={key}
                    className={`flex items-start justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                      isCorrect
                        ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    <div>
                      <span className="mr-1.5 font-bold">{key}.</span>
                      {detailQuestion.options[key]}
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

            {detailQuestion.explanation && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700">
                <strong className="text-slate-900">Giải thích:</strong>{" "}
                {detailQuestion.explanation}
              </div>
            )}

            <dl className="grid gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Khóa học</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {detailQuestion.sourceCourseTitle || "Chưa gắn khóa học"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Bài học nguồn</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {detailQuestion.sourceLessonTitle || "Chưa gắn bài học"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Người tạo</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {detailQuestion.createdByName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Ngày tạo</dt>
                <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                  {formatDateTime(detailQuestion.createdAt)}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </AdminModal>

      {/* Modal: Manual Create / Edit Question / Edit & Approve Draft */}
      <AdminModal
        open={editorMode !== null}
        onClose={() => {
          if (!savingForm) setEditorMode(null);
        }}
        title={
          editorMode === "create"
            ? "Tạo câu hỏi trắc nghiệm thủ công"
            : editorMode === "editQuestion"
              ? `Chỉnh sửa câu hỏi #${editingQuestionId}`
              : `Chỉnh sửa & Duyệt bản nháp AI #${approvingDraftId}`
        }
        subtitle={
          editorMode === "approveDraft"
            ? "Kiểm tra, hiệu đính nội dung và xác nhận đưa câu hỏi vào ngân hàng chính thức."
            : "Điền đầy đủ nội dung câu hỏi, 4 phương án A/B/C/D và đáp án đúng."
        }
      >
        <form onSubmit={handleSaveForm} className="space-y-4">
          {formError && <AlertMessage variant="error" message={formError} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Chủ đề *</label>
              <AdminSelect
                value={formState.topic}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, topic: e.target.value as QuestionTopic }))
                }
              >
                {mergeCurrentOption(topicOptions, formState.topic).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Đáp án đúng *
              </label>
              <AdminSelect
                value={formState.correctAnswer}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    correctAnswer: e.target.value as QuestionOptionKey,
                  }))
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Gắn với khóa học (tùy chọn)
              </label>
              <AdminSelect
                value={formState.courseId}
                onChange={(e) => void handleModalCourseChange(e.target.value)}
              >
                <option value="">-- Không gắn khóa học --</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Gắn với bài học nguồn (tùy chọn)
              </label>
              <AdminSelect
                value={formState.sourceLessonId}
                onChange={(e) => setFormState((p) => ({ ...p, sourceLessonId: e.target.value }))}
                disabled={!formState.courseId}
              >
                <option value="">-- Không gắn bài học --</option>
                {modalLessons.map((l) => (
                  <option key={l.lessonId} value={l.lessonId}>
                    {l.title}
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
              value={formState.content}
              onChange={(e) => setFormState((p) => ({ ...p, content: e.target.value }))}
              placeholder="Nhập câu hỏi tiếng Anh..."
              className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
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
                  value={formState.options[key]}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      options: { ...p.options, [key]: e.target.value },
                    }))
                  }
                  placeholder={`Nội dung đáp án ${key}`}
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
              value={formState.explanation}
              onChange={(e) => setFormState((p) => ({ ...p, explanation: e.target.value }))}
              placeholder="Giải thích vì sao đáp án đúng chính xác..."
              className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {editorMode === "editQuestion" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Trạng thái câu hỏi
              </label>
              <AdminSelect
                value={formState.status}
                onChange={(e) => setFormState((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="Active">Đang dùng (Active)</option>
                <option value="Inactive">Tạm ẩn (Inactive)</option>
                <option value="Archived">Lưu trữ (Archived)</option>
              </AdminSelect>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingForm}
              onClick={() => setEditorMode(null)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="submit"
              variant={editorMode === "approveDraft" ? "success" : "primary"}
              loading={savingForm}
            >
              {editorMode === "approveDraft"
                ? "Lưu & Duyệt vào ngân hàng"
                : "Lưu câu hỏi"}
            </AdminButton>
          </div>
        </form>
      </AdminModal>

      {/* Modal: Generate AI Questions via Gemini */}
      <AdminModal
        open={aiModalOpen}
        onClose={() => {
          if (!generatingAi) setAiModalOpen(false);
        }}
        title="Sinh câu hỏi trắc nghiệm bằng Google Gemini AI"
        subtitle="Câu hỏi sinh ra sẽ lưu ở trạng thái Chờ duyệt (Pending) để Admin kiểm tra trước khi đưa vào đề thi."
      >
        <form onSubmit={handleGenerateAi} className="space-y-4">
          {aiError && <AlertMessage variant="error" message={aiError} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                1. Chọn khóa học
              </label>
              <AdminSelect
                value={aiCourseId}
                onChange={(e) => void handleAiCourseChange(e.target.value)}
              >
                <option value="">-- Nhập văn bản nguồn thủ công --</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                2. Chọn bài học (tự động lấy Transcript)
              </label>
              <AdminSelect
                value={aiLessonId}
                onChange={(e) => void handleAiLessonChange(e.target.value)}
                disabled={!aiCourseId}
              >
                <option value="">-- Chọn bài học --</option>
                {aiLessons.map((l) => (
                  <option key={l.lessonId} value={l.lessonId}>
                    {l.title}
                  </option>
                ))}
              </AdminSelect>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Chủ đề *</label>
              <AdminSelect
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value as QuestionTopic)}
              >
                {mergeCurrentOption(topicOptions, aiTopic).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Độ khó *</label>
              <AdminSelect
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as QuestionDifficulty)}
              >
                {mergeCurrentOption(difficultyOptions, aiDifficulty).map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Số lượng câu (1–20)
              </label>
              <AdminInput
                type="number"
                min={1}
                max={20}
                value={aiCount}
                onChange={(e) =>
                  setAiCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))
                }
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Nội dung / Transcript bài học *
              </label>
              {loadingTranscript && (
                <span className="text-xs font-medium text-blue-700">
                  Đang tải transcript bài học...
                </span>
              )}
            </div>
            <textarea
              rows={6}
              value={aiSourceText}
              onChange={(e) => setAiSourceText(e.target.value)}
              placeholder="Dán đoạn hội thoại, transcript bài giảng hoặc bài đọc tiếng Anh tại đây (tối thiểu 20 ký tự)..."
              className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {generatingAi && (
            <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-800">
              Google Gemini AI đang phân tích nội dung bài học và tạo {aiCount} câu hỏi trắc nghiệm... Vui lòng chờ trong giây lát.
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={generatingAi}
              onClick={() => setAiModalOpen(false)}
            >
              Đóng
            </AdminButton>
            <AdminButton type="submit" variant="ai" loading={generatingAi}>
              <IconSparkles className="h-4 w-4" />
              <span>{generatingAi ? "Đang gọi Gemini AI..." : "Bắt đầu sinh câu hỏi"}</span>
            </AdminButton>
          </div>
        </form>
      </AdminModal>

      {/* Confirmation Dialog */}
      <AdminConfirmDialog
        open={confirmState !== null}
        variant="danger"
        loading={busyId !== null}
        title={
          confirmState?.type === "rejectDraft"
            ? `Từ chối bản nháp AI #${confirmState.draft.draftId}?`
            : confirmState?.type === "deleteQuestion"
              ? confirmState.question.quizUsageCount > 0
                ? `Chuyển câu hỏi #${confirmState.question.questionId} sang Lưu trữ?`
                : `Xóa câu hỏi #${confirmState.question.questionId}?`
              : ""
        }
        description={
          confirmState?.type === "rejectDraft"
            ? "Bản nháp sẽ chuyển sang trạng thái Đã từ chối (Rejected) và không được đưa vào ngân hàng câu hỏi chính thức."
            : confirmState?.type === "deleteQuestion" && confirmState.question.quizUsageCount > 0
              ? `Câu hỏi này đang được sử dụng trong ${confirmState.question.quizUsageCount} đề thi. Hệ thống không xóa cứng mà sẽ chuyển sang trạng thái Lưu trữ (Archived) để bảo toàn lịch sử kiểm tra.`
              : "Nếu câu hỏi đã từng xuất hiện trong lịch sử làm bài của học viên, hệ thống sẽ tự động chuyển sang trạng thái Lưu trữ (Archived) thay vì xóa cứng."
        }
        confirmLabel={
          confirmState?.type === "rejectDraft"
            ? "Từ chối bản nháp"
            : confirmState?.type === "deleteQuestion" && confirmState.question.quizUsageCount > 0
              ? "Chuyển sang Lưu trữ"
              : "Xóa / Lưu trữ"
        }
        onCancel={() => {
          if (busyId === null) setConfirmState(null);
        }}
        onConfirm={() => void handleConfirmAction()}
      />
    </div>
  );
}
