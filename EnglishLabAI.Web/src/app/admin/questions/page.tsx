"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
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
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import {
  AdminQuestionAllocationTab,
  type AllocationExpandControlState,
} from "@/components/admin/AdminQuestionAllocationTab";
import {
  DEFAULT_QUESTION_DIFFICULTY_OPTIONS,
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  mergeCurrentOption,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { formatDateTime, formatLessonTitle, formatSectionTitle, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AIQuestionDraftItemResponse,
  AdminQuestionAllocationCourseItem,
  AdminQuestionAllocationLessonItem,
  AdminQuestionAllocationResponse,
  AdminQuestionAllocationSectionItem,
  QuestionDifficulty,
  QuestionItemResponse,
  QuestionOptionKey,
  QuestionTopic,
} from "@/types";

type ActiveTab = "bank" | "allocation" | "drafts";

const UNASSIGNED_FILTER_VALUE = "__unassigned__";

const TOPICS: { value: QuestionTopic; label: string }[] = [
  { value: "Vocabulary", label: "Từ vựng (Vocabulary)" },
  { value: "Grammar", label: "Ngữ pháp (Grammar)" },
  { value: "Reading", label: "Đọc hiểu (Reading)" },
];

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const PAGE_SIZE = 10;

const TAB_ORDER: { id: ActiveTab; label: string }[] = [
  { id: "bank", label: "Ngân hàng câu hỏi chính thức" },
  { id: "allocation", label: "Phân bổ theo Khóa / Chương / Bài" },
  { id: "drafts", label: "Bản nháp AI chờ duyệt" },
];

interface QuestionFormState {
  topic: QuestionTopic;
  content: string;
  options: Record<QuestionOptionKey, string>;
  correctAnswer: QuestionOptionKey;
  explanation: string;
  courseId: string;
  sectionId: string;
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
  sectionId: "",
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
  if (status === "Active") {
    return { label: "Đang dùng", variant: "emerald" };
  }
  return { label: "Đang ẩn", variant: "neutral" };
}

function findSectionsForCourse(
  courses: AdminQuestionAllocationCourseItem[],
  courseIdStr: string,
): AdminQuestionAllocationSectionItem[] {
  const cid = Number(courseIdStr);
  if (!cid || Number.isNaN(cid)) return [];
  return courses.find((c) => c.courseId === cid)?.sections ?? [];
}

function findLessonsForScope(
  courses: AdminQuestionAllocationCourseItem[],
  courseIdStr: string,
  sectionIdStr: string,
): AdminQuestionAllocationLessonItem[] {
  const sections = findSectionsForCourse(courses, courseIdStr);
  if (sections.length === 0) return [];
  const sid = Number(sectionIdStr);
  if (sid && !Number.isNaN(sid)) {
    return sections.find((s) => s.sectionId === sid)?.lessons ?? [];
  }
  return sections.flatMap((s) => s.lessons);
}

export default function AdminQuestionsPage() {
  const toast = useAdminToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>("bank");

  // Dynamic options từ Quản lý danh mục (QUESTION_TOPIC, QUESTION_DIFFICULTY)
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );
  const { options: difficultyOptions } = useCategoryOptions(
    "QUESTION_DIFFICULTY",
    DEFAULT_QUESTION_DIFFICULTY_OPTIONS,
  );

  // Cây phân bổ 3 cấp (Khóa → Chương → Bài) dùng chung cho toàn trang
  const [allocation, setAllocation] = useState<AdminQuestionAllocationResponse | null>(null);
  const courses = useMemo(() => allocation?.courses ?? [], [allocation]);

  // Filters & Pagination (3 cấp nối tiếp: Khóa học -> Chương học -> Bài học)
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [sectionFilter, setSectionFilter] = useState<string>("");
  const [lessonFilter, setLessonFilter] = useState<string>("");
  const [topicFilter, setTopicFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string>("");
  const [draftStatusFilter, setDraftStatusFilter] = useState<string>("Pending");
  const [search, setSearch] = useState<string>("");
  const [bankPage, setBankPage] = useState<number>(1);
  const [draftPage, setDraftPage] = useState<number>(1);

  // Đọc bộ lọc sâu từ URL query (?courseId=...&sectionId=...&lessonId=...&tab=allocation|drafts)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qCourseId = params.get("courseId");
    const qSectionId = params.get("sectionId");
    const qLessonId = params.get("lessonId");
    const qTab = params.get("tab");
    if (!qCourseId && !qSectionId && !qLessonId && !qTab) return;

    const timer = window.setTimeout(() => {
      if (qCourseId && /^\d+$/.test(qCourseId)) {
        setCourseFilter(qCourseId);
      }
      if (qSectionId && /^\d+$/.test(qSectionId)) {
        setSectionFilter(qSectionId);
      }
      if (qLessonId && /^\d+$/.test(qLessonId)) {
        setLessonFilter(qLessonId);
      }
      if (qTab === "drafts" || qTab === "allocation") {
        setActiveTab(qTab);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Real API Lists
  const [questions, setQuestions] = useState<QuestionItemResponse[]>([]);
  const [drafts, setDrafts] = useState<AIQuestionDraftItemResponse[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Chọn nhiều câu hỏi để Phân bổ hàng loạt (Bulk Assign)
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<number[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState<boolean>(false);
  const [bulkMode, setBulkMode] = useState<"assign" | "unassign">("assign");
  const [bulkCourseId, setBulkCourseId] = useState<string>("");
  const [bulkSectionId, setBulkSectionId] = useState<string>("");
  const [bulkLessonId, setBulkLessonId] = useState<string>("");
  const [bulkSaving, setBulkSaving] = useState<boolean>(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Detail preview modal for official question
  const [detailQuestion, setDetailQuestion] = useState<QuestionItemResponse | null>(null);

  // Manual create / edit modal OR Approve-with-edit modal
  const [editorMode, setEditorMode] = useState<"create" | "editQuestion" | "approveDraft" | null>(
    null,
  );
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [approvingDraftId, setApprovingDraftId] = useState<number | null>(null);
  const [formState, setFormState] = useState<QuestionFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Gemini AI Generate modal (3 cấp Khóa → Chương → Bài)
  const [aiModalOpen, setAiModalOpen] = useState<boolean>(false);
  const [aiCourseId, setAiCourseId] = useState<string>("");
  const [aiSectionId, setAiSectionId] = useState<string>("");
  const [aiLessonId, setAiLessonId] = useState<string>("");
  const [aiSourceText, setAiSourceText] = useState<string>("");
  const [loadingTranscript, setLoadingTranscript] = useState<boolean>(false);
  const [aiTopic, setAiTopic] = useState<QuestionTopic>("Vocabulary");
  const [aiDifficulty, setAiDifficulty] = useState<QuestionDifficulty>("Medium");
  const [aiCountInput, setAiCountInput] = useState<string>("5");
  const [generatingAi, setGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Confirm Dialogs & Inline busy id
  const [busyId, setBusyId] = useState<number | null>(null);
  const [allocationRefreshKey, setAllocationRefreshKey] = useState(0);
  const allocationToggleExpandRef = useRef<(() => void) | null>(null);
  const [allocationExpandState, setAllocationExpandState] =
    useState<AllocationExpandControlState>({
      isAllExpanded: false,
      disabled: false,
      hidden: false,
    });
  const [confirmState, setConfirmState] = useState<
    | { type: "rejectDraft"; draft: AIQuestionDraftItemResponse }
    | { type: "deleteQuestion"; question: QuestionItemResponse; rowNumber: number }
    | null
  >(null);

  // Derived cascading dropdown options từ cây allocation
  const isUnassignedFilter = courseFilter === UNASSIGNED_FILTER_VALUE;
  const filterSections = useMemo(
    () => (isUnassignedFilter ? [] : findSectionsForCourse(courses, courseFilter)),
    [courses, courseFilter, isUnassignedFilter],
  );
  const filterLessons = useMemo(
    () => (isUnassignedFilter ? [] : findLessonsForScope(courses, courseFilter, sectionFilter)),
    [courses, courseFilter, sectionFilter, isUnassignedFilter],
  );

  const modalSections = useMemo(
    () => findSectionsForCourse(courses, formState.courseId),
    [courses, formState.courseId],
  );
  const modalLessons = useMemo(
    () => findLessonsForScope(courses, formState.courseId, formState.sectionId),
    [courses, formState.courseId, formState.sectionId],
  );

  const aiSections = useMemo(
    () => findSectionsForCourse(courses, aiCourseId),
    [courses, aiCourseId],
  );
  const aiLessons = useMemo(
    () => findLessonsForScope(courses, aiCourseId, aiSectionId),
    [courses, aiCourseId, aiSectionId],
  );

  const bulkSections = useMemo(
    () => findSectionsForCourse(courses, bulkCourseId),
    [courses, bulkCourseId],
  );
  const bulkLessons = useMemo(
    () => findLessonsForScope(courses, bulkCourseId, bulkSectionId),
    [courses, bulkCourseId, bulkSectionId],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const unassignedOnly = courseFilter === UNASSIGNED_FILTER_VALUE;
      const courseIdNum = !unassignedOnly && courseFilter ? Number(courseFilter) : undefined;
      const sectionIdNum = !unassignedOnly && sectionFilter ? Number(sectionFilter) : undefined;
      const lessonIdNum = !unassignedOnly && lessonFilter ? Number(lessonFilter) : undefined;

      const [allocationRes, filteredQuestionsRaw, dList] = await Promise.all([
        quizService.getAdminQuestionAllocation(),
        quizService.getAdminQuestions({
          courseId: courseIdNum,
          sectionId: sectionIdNum,
          lessonId: lessonIdNum,
          unassignedOnly: unassignedOnly || undefined,
          topic: topicFilter || undefined,
          status: statusFilter === "Active" ? "Active" : undefined,
          sourceType: sourceTypeFilter || undefined,
          search: search.trim() || undefined,
        }),
        quizService.getAdminDrafts({
          reviewStatus: draftStatusFilter || undefined,
          courseId: courseIdNum,
          sectionId: sectionIdNum,
          lessonId: lessonIdNum,
          unassignedOnly: unassignedOnly || undefined,
          topic: topicFilter || undefined,
          search: search.trim() || undefined,
        }),
      ]);

      const filteredQuestions =
        statusFilter === "Hidden"
          ? filteredQuestionsRaw.filter((q) => q.status !== "Active")
          : filteredQuestionsRaw;

      setAllocation(allocationRes);
      setQuestions(filteredQuestions);
      setDrafts(dList);
      setAllocationRefreshKey((prev) => prev + 1);

      // Giữ lại các ID vẫn còn trong tập câu hỏi đang lọc
      const validIds = new Set(filteredQuestions.map((q) => q.questionId));
      setSelectedQuestionIds((prev) => prev.filter((id) => validIds.has(id)));
    } catch (err) {
      setError(parseApiError(err, "Không thể tải dữ liệu ngân hàng câu hỏi.").message);
    } finally {
      setLoading(false);
    }
  }, [
    courseFilter,
    sectionFilter,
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

  const selectedSet = useMemo(() => new Set(selectedQuestionIds), [selectedQuestionIds]);
  const allSelected =
    questions.length > 0 && questions.every((q) => selectedSet.has(q.questionId));
  const someSelected = selectedQuestionIds.length > 0 && !allSelected;

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(TAB_ORDER[(currentIdx + 1) % TAB_ORDER.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(TAB_ORDER[(currentIdx - 1 + TAB_ORDER.length) % TAB_ORDER.length].id);
    }
  }

  function handleCourseFilterChange(nextCourseId: string) {
    setCourseFilter(nextCourseId);
    setSectionFilter("");
    setLessonFilter("");
    setBankPage(1);
    setDraftPage(1);
  }

  function handleSectionFilterChange(nextSectionId: string) {
    setSectionFilter(nextSectionId);
    setLessonFilter("");
    setBankPage(1);
    setDraftPage(1);
  }

  function toggleSelectQuestion(questionId: number) {
    setSelectedQuestionIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId],
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedQuestionIds([]);
    } else {
      setSelectedQuestionIds(questions.map((q) => q.questionId));
    }
  }

  function openBulkAssignModal() {
    setBulkError(null);
    setBulkMode("assign");
    const preCourse = !isUnassignedFilter ? courseFilter : "";
    setBulkCourseId(preCourse);
    setBulkSectionId(preCourse ? sectionFilter : "");
    setBulkLessonId(preCourse ? lessonFilter : "");
    setBulkModalOpen(true);
  }

  async function handleSubmitBulkAssign(e?: FormEvent) {
    e?.preventDefault();
    if (selectedQuestionIds.length === 0) return;

    if (bulkMode === "assign" && !bulkLessonId) {
      setBulkError("Vui lòng chọn Bài học đích để phân bổ câu hỏi (hệ thống tự suy ra Chương và Khóa học).");
      return;
    }

    setBulkSaving(true);
    setBulkError(null);
    try {
      const res = await quizService.bulkAssignAdminQuestions({
        questionIds: selectedQuestionIds,
        sourceLessonId: bulkMode === "assign" ? Number(bulkLessonId) : null,
      });
      toast.success(res.message);
      setBulkModalOpen(false);
      setSelectedQuestionIds([]);
      await loadData();
    } catch (err) {
      setBulkError(parseApiError(err, "Không thể phân bổ câu hỏi.").message);
    } finally {
      setBulkSaving(false);
    }
  }

  function openCreateModal(prefill?: { courseId: number; sectionId: number; lessonId: number }) {
    setFormError(null);
    setEditingQuestionId(null);
    setApprovingDraftId(null);
    const defaultCourse = prefill
      ? String(prefill.courseId)
      : !isUnassignedFilter && courseFilter
        ? courseFilter
        : "";
    const defaultSection = prefill
      ? String(prefill.sectionId)
      : defaultCourse && sectionFilter
        ? sectionFilter
        : "";
    const defaultLesson = prefill
      ? String(prefill.lessonId)
      : defaultCourse && lessonFilter
        ? lessonFilter
        : "";

    setFormState({
      ...EMPTY_FORM,
      courseId: defaultCourse,
      sectionId: defaultSection,
      sourceLessonId: defaultLesson,
    });
    setEditorMode("create");
  }

  function openEditQuestionModal(q: QuestionItemResponse) {
    setFormError(null);
    setEditingQuestionId(q.questionId);
    setApprovingDraftId(null);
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
      courseId: q.sourceCourseId ? String(q.sourceCourseId) : "",
      sectionId: q.sourceSectionId ? String(q.sourceSectionId) : "",
      sourceLessonId: q.sourceLessonId ? String(q.sourceLessonId) : "",
      status: q.status === "Active" ? "Active" : "Inactive",
    });
    setEditorMode("editQuestion");
  }

  function openApproveDraftModal(d: AIQuestionDraftItemResponse) {
    setFormError(null);
    setEditingQuestionId(null);
    setApprovingDraftId(d.draftId);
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
      courseId: d.sourceCourseId ? String(d.sourceCourseId) : "",
      sectionId: d.sourceSectionId ? String(d.sourceSectionId) : "",
      sourceLessonId: d.sourceLessonId ? String(d.sourceLessonId) : "",
      status: "Active",
    });
    setEditorMode("approveDraft");
  }

  async function handleSaveForm(e?: FormEvent) {
    e?.preventDefault();
    setFormError(null);

    // Chặn bẫy người dùng chọn Khóa học / Chương học nhưng quên chọn Bài học
    if (formState.courseId && !formState.sourceLessonId) {
      setFormError(
        "Câu hỏi được phân bổ theo Bài học (từ đó tự suy ra Chương và Khóa học). Vui lòng chọn Bài học cụ thể hoặc chọn '-- Chưa phân bổ --' ở mục Khóa học.",
      );
      return;
    }

    setSavingForm(true);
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

  async function handleQuickChangeQuestionStatus(
    q: QuestionItemResponse,
    nextStatus: "Active" | "Inactive",
  ) {
    setBusyId(q.questionId);
    setError(null);
    try {
      await quizService.updateAdminQuestion(q.questionId, {
        topic: q.topic,
        content: q.content,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        sourceLessonId: q.sourceLessonId,
        status: nextStatus,
      });
      toast.success(
        nextStatus === "Active"
          ? "Đã hiển thị lại câu hỏi (Đang dùng)."
          : "Đã ẩn câu hỏi khỏi ngân hàng đề thi.",
      );
      await loadData();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật trạng thái câu hỏi.").message);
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
  async function loadTranscriptForAiLesson(lessonIdStr: string) {
    if (!lessonIdStr) return;
    setLoadingTranscript(true);
    setAiError(null);
    try {
      const detail = await courseService.getLesson(Number(lessonIdStr));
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

  function openAiModal(prefill?: { courseId: number; sectionId: number; lessonId: number }) {
    setAiError(null);
    if (prefill) {
      setAiCourseId(String(prefill.courseId));
      setAiSectionId(String(prefill.sectionId));
      const lid = String(prefill.lessonId);
      setAiLessonId(lid);
      setAiModalOpen(true);
      void loadTranscriptForAiLesson(lid);
      return;
    }

    if (!isUnassignedFilter && courseFilter) {
      setAiCourseId(courseFilter);
      setAiSectionId(sectionFilter);
      setAiLessonId(lessonFilter);
      setAiModalOpen(true);
      if (lessonFilter) {
        void loadTranscriptForAiLesson(lessonFilter);
      }
      return;
    }

    setAiModalOpen(true);
  }

  function handleAiCourseChange(newCourseId: string) {
    setAiCourseId(newCourseId);
    setAiSectionId("");
    setAiLessonId("");
  }

  function handleAiSectionChange(newSectionId: string) {
    setAiSectionId(newSectionId);
    setAiLessonId("");
  }

  async function handleAiLessonChange(newLessonId: string) {
    setAiLessonId(newLessonId);
    await loadTranscriptForAiLesson(newLessonId);
  }

  async function handleGenerateAi(e: FormEvent) {
    e.preventDefault();
    if (aiCourseId && !aiLessonId) {
      setAiError(
        "Bạn đã chọn Khóa học — vui lòng chọn Bài học cụ thể để gắn câu hỏi AI, hoặc chọn '-- Nhập văn bản nguồn thủ công --'.",
      );
      return;
    }

    setGeneratingAi(true);
    setAiError(null);
    try {
      const res = await quizService.generateAIQuestions({
        sourceLessonId: aiLessonId ? Number(aiLessonId) : null,
        sourceText: aiSourceText.trim() || null,
        topic: aiTopic,
        questionCount: Math.max(1, Math.min(20, Number.parseInt(aiCountInput, 10) || 1)),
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
      sectionFilter ||
      lessonFilter ||
      topicFilter ||
      statusFilter ||
      sourceTypeFilter,
  );

  function handleResetFilters() {
    setSearch("");
    setCourseFilter("");
    setSectionFilter("");
    setLessonFilter("");
    setTopicFilter("");
    setStatusFilter("");
    setSourceTypeFilter("");
    setBankPage(1);
    setDraftPage(1);
  }

  const totalOfficial = allocation?.totalQuestions ?? questions.length;
  const assignedCount = allocation?.assignedQuestions ?? 0;
  const unassignedCount = allocation?.unassignedQuestions ?? 0;
  const pendingCount = allocation?.totalPendingDrafts ?? 0;
  const coveredLessons = allocation?.coveredLessons ?? 0;
  const totalLessons = allocation?.totalLessons ?? 0;

  return (
    <div className="space-y-5">
      {/* Header — Thứ tự nút chuẩn: Secondary trái → Primary duy nhất ngoài cùng phải */}
      <AdminPageHeader
        title="Ngân hàng câu hỏi"
        description="Quản lý câu hỏi trắc nghiệm, phân bổ theo từng Bài học (tự động tổng hợp theo Chương và Khóa học) và kiểm duyệt bản nháp Gemini AI."
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              onClick={() => openAiModal()}
            >
              Sinh câu hỏi bằng Gemini AI
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              size="sm"
              className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
              onClick={() => openCreateModal()}
            >
              <IconPlus className="h-3.5 w-3.5" />
              <span>Tạo câu hỏi thủ công</span>
            </AdminButton>
          </div>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Dải KPI 4 chỉ số — click trực tiếp để lọc nhanh */}
      <AdminMetricStrip
        ariaLabel="Thống kê ngân hàng câu hỏi và độ phủ phân bổ"
        items={[
          {
            label: "Tổng câu hỏi chính thức",
            value: loading && !allocation ? "—" : totalOfficial,
            subtext: `${assignedCount.toLocaleString("vi-VN")} câu đã phân bổ vào bài học`,
            tone: "blue",
            onClick: () => {
              handleResetFilters();
              setActiveTab("bank");
            },
          },
          {
            label: "Độ phủ bài học",
            value: loading && !allocation ? "—" : `${coveredLessons}/${totalLessons} bài`,
            subtext:
              totalLessons > 0
                ? `${Math.round((coveredLessons / totalLessons) * 100)}% bài học đã có câu hỏi`
                : "Chưa có bài học trong hệ thống",
            tone: "emerald",
            onClick: () => setActiveTab("allocation"),
          },
          {
            label: "Chưa phân bổ bài học",
            value: loading && !allocation ? "—" : unassignedCount,
            subtext:
              unassignedCount > 0
                ? "Bấm để lọc và phân bổ nhanh vào bài học"
                : "100% câu hỏi đã được gắn bài học",
            tone: unassignedCount > 0 ? "amber" : "slate",
            onClick: () => {
              setCourseFilter(UNASSIGNED_FILTER_VALUE);
              setSectionFilter("");
              setLessonFilter("");
              setBankPage(1);
              setActiveTab("bank");
            },
          },
          {
            label: "Bản nháp AI chờ duyệt",
            value: loading && !allocation ? "—" : pendingCount,
            subtext: "Cần Admin kiểm duyệt trước khi đưa vào đề",
            tone: "amber",
            onClick: () => setActiveTab("drafts"),
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất (3 Tabs + Bộ lọc 3 cấp + Bảng / Cây phân bổ / Bản nháp + Phân trang) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Thanh chuyển 3 Tab */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div
            role="tablist"
            aria-label="Chức năng quản lý ngân hàng câu hỏi"
            className="inline-flex flex-wrap gap-1 rounded-md border border-slate-200/80 bg-white/55 p-1"
          >
            {TAB_ORDER.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:min-h-9 sm:px-3.5 ${
                    isSelected
                      ? "bg-blue-700 text-white"
                      : "text-slate-700 hover:bg-white/80 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === "bank" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {totalOfficial}
                    </span>
                  )}
                  {tab.id === "allocation" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {courses.length} khóa
                    </span>
                  )}
                  {tab.id === "drafts" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : pendingCount > 0
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {activeTab === "bank" && (
              <AdminBadge variant="indigo">
                {questions.length.toLocaleString("vi-VN")} câu hỏi
              </AdminBadge>
            )}
            {activeTab === "allocation" && (
              <>
                <AdminBadge variant="emerald" dot>
                  Phủ {coveredLessons}/{totalLessons} bài học
                </AdminBadge>
                {!allocationExpandState.hidden && (
                  <button
                    type="button"
                    disabled={allocationExpandState.disabled}
                    onClick={() => allocationToggleExpandRef.current?.()}
                    aria-label={
                      allocationExpandState.isAllExpanded
                        ? "Thu gọn tất cả khóa và chương"
                        : "Mở rộng tất cả khóa và chương"
                    }
                    title={
                      allocationExpandState.isAllExpanded
                        ? "Thu gọn tất cả"
                        : "Mở rộng tất cả"
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200/90 bg-white/85 text-slate-600 transition-colors hover:border-blue-700/40 hover:bg-white hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:w-8"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      className="h-4 w-4"
                    >
                      {allocationExpandState.isAllExpanded ? (
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m7 4 3 3 3-3M7 16l3-3 3 3"
                        />
                      ) : (
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m7 7 3-3 3 3M7 13l3 3 3-3"
                        />
                      )}
                    </svg>
                  </button>
                )}
              </>
            )}
            {activeTab === "drafts" && (
              <AdminBadge variant="amber">
                {drafts.length.toLocaleString("vi-VN")} bản nháp
              </AdminBadge>
            )}
          </div>
        </div>

        {/* Thanh bộ lọc 3 cấp nối tiếp cho Tab Ngân hàng & Tab Bản nháp AI */}
        {activeTab !== "allocation" && (
          <div className="border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:px-5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="sm:col-span-2 lg:col-span-3">
                <AdminSearchInput
                  aria-label="Tìm nội dung câu hỏi"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setBankPage(1);
                    setDraftPage(1);
                  }}
                  onClear={() => {
                    setSearch("");
                    setBankPage(1);
                    setDraftPage(1);
                  }}
                  placeholder="Tìm nội dung câu hỏi..."
                />
              </div>

              <div className="lg:col-span-3">
                <AdminSelect
                  aria-label="Lọc theo khóa học hoặc chưa phân bổ"
                  value={courseFilter}
                  onChange={(e) => handleCourseFilterChange(e.target.value)}
                >
                  <option value="">Tất cả khóa học</option>
                  <option value={UNASSIGNED_FILTER_VALUE}>Chưa phân bổ bài học</option>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="lg:col-span-3">
                <AdminSelect
                  aria-label="Lọc theo chương học"
                  value={sectionFilter}
                  onChange={(e) => handleSectionFilterChange(e.target.value)}
                  disabled={!courseFilter || isUnassignedFilter}
                >
                  <option value="">
                    {!courseFilter || isUnassignedFilter
                      ? "Chọn khóa học để lọc chương"
                      : "Tất cả chương học"}
                  </option>
                  {filterSections.map((s) => (
                    <option key={s.sectionId} value={s.sectionId}>
                      {formatSectionTitle(s.sortOrder, s.title)}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="lg:col-span-3">
                <AdminSelect
                  aria-label="Lọc theo bài học"
                  value={lessonFilter}
                  onChange={(e) => {
                    setLessonFilter(e.target.value);
                    setBankPage(1);
                    setDraftPage(1);
                  }}
                  disabled={!courseFilter || isUnassignedFilter}
                >
                  <option value="">
                    {!courseFilter || isUnassignedFilter
                      ? "Chọn khóa / chương trước"
                      : "Tất cả bài học"}
                  </option>
                  {filterLessons.map((l) => (
                    <option key={l.lessonId} value={l.lessonId}>
                      {formatLessonTitle(l.sortOrder, l.title)}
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
                      <option value="Active">Đang dùng</option>
                      <option value="Hidden">Đang ẩn</option>
                    </AdminSelect>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:col-span-4">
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
                        className="w-full shrink-0 sm:w-auto"
                        onClick={handleResetFilters}
                      >
                        Đặt lại
                      </AdminButton>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:col-span-8">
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
                      className="w-full shrink-0 sm:w-auto"
                      onClick={handleResetFilters}
                    >
                      Đặt lại
                    </AdminButton>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Thanh hành động Phân bổ hàng loạt (chỉ hiện khi tích chọn >= 1 câu hỏi ở Tab 1) */}
        {activeTab === "bank" && selectedQuestionIds.length > 0 && (
          <div className="flex flex-col gap-2 border-b border-blue-200/75 bg-blue-50/70 px-4 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-1.5">
            <p className="text-xs font-medium text-blue-900">
              Đã chọn{" "}
              <strong className="font-semibold tabular-nums">{selectedQuestionIds.length}</strong>{" "}
              câu hỏi
            </p>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
              <AdminButton
                type="button"
                variant="secondary"
                size="xs"
                className="min-h-10 w-full sm:min-h-0 sm:w-auto"
                onClick={() => setSelectedQuestionIds([])}
              >
                Bỏ chọn
              </AdminButton>
              <AdminButton
                type="button"
                variant="primary"
                size="xs"
                className="min-h-10 w-full sm:min-h-0 sm:w-auto"
                onClick={openBulkAssignModal}
              >
                Phân bổ vào bài học ({selectedQuestionIds.length})
              </AdminButton>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: NGÂN HÀNG CÂU HỎI CHÍNH THỨC                               */}
        {/* ================================================================= */}
        {activeTab === "bank" && (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="w-10 px-4 py-3 text-center">
                      <input
                        ref={(el) => {
                          if (el) el.indeterminate = someSelected;
                        }}
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        disabled={questions.length === 0}
                        aria-label={
                          allSelected
                            ? "Bỏ chọn tất cả câu hỏi"
                            : `Chọn tất cả ${questions.length} câu hỏi`
                        }
                        title={
                          allSelected
                            ? "Bỏ chọn tất cả câu hỏi"
                            : `Chọn tất cả ${questions.length} câu hỏi`
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                      />
                    </th>
                    <th className="w-14 whitespace-nowrap px-3 py-3 text-center">STT</th>
                    <th className="min-w-[260px] px-4 py-3">Nội dung câu hỏi</th>
                    <th className="min-w-[230px] px-4 py-3">Phân bổ (Khóa · Chương · Bài)</th>
                    <th className="whitespace-nowrap px-4 py-3">Chủ đề</th>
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
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-4 w-4 rounded bg-slate-200/80" />
                        </td>
                        <td className="px-3 py-3.5 text-center">
                          <div className="mx-auto h-4 w-6 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-64 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-40 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-44 rounded bg-slate-200/70" />
                          <div className="mt-1 h-3 w-32 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-5 w-24 rounded bg-slate-200/70" />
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
                      <td colSpan={9} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-800">
                          {hasActiveFilters
                            ? "Không tìm thấy câu hỏi nào khớp với bộ lọc"
                            : "Chưa có câu hỏi nào trong ngân hàng chính thức"}
                        </p>
                        <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
                          {hasActiveFilters
                            ? "Thử thay đổi Khóa học, Chương, Bài học hoặc đặt lại bộ lọc để xem toàn bộ câu hỏi."
                            : "Bắt đầu xây dựng ngân hàng câu hỏi bằng cách tạo thủ công hoặc dùng Google Gemini AI sinh bản nháp từ nội dung bài học."}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => openAiModal()}
                          >
                            Sinh câu hỏi bằng AI
                          </AdminButton>
                          <AdminButton
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => openCreateModal()}
                          >
                            <IconPlus className="h-4 w-4" />
                            <span>Tạo câu hỏi thủ công</span>
                          </AdminButton>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    pagedQuestions.map((q, idx) => {
                      const rowNumber = (safeBankPage - 1) * PAGE_SIZE + idx + 1;
                      const statusBadge = getQuestionStatusBadge(q.status);
                      const isUsedInQuiz = q.quizUsageCount > 0;
                      const isChecked = selectedSet.has(q.questionId);
                      const sectionDisplay = q.sourceSectionTitle
                        ? /^chương\b/i.test(q.sourceSectionTitle.trim())
                          ? q.sourceSectionTitle.trim()
                          : `Chương: ${q.sourceSectionTitle.trim()}`
                        : null;
                      const lessonDisplay = q.sourceLessonTitle
                        ? /^bài\b/i.test(q.sourceLessonTitle.trim())
                          ? q.sourceLessonTitle.trim()
                          : `Bài: ${q.sourceLessonTitle.trim()}`
                        : null;

                      return (
                        <tr
                          key={q.questionId}
                          className={`transition-colors hover:bg-blue-50/40 ${
                            isChecked ? "bg-blue-50/55" : ""
                          }`}
                        >
                          <td className="px-4 py-3.5 text-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectQuestion(q.questionId)}
                              aria-label={`Chọn câu hỏi #${q.questionId}`}
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                            />
                          </td>

                          <td className="whitespace-nowrap px-3 py-3.5 text-center font-medium text-slate-500 tabular-nums">
                            {rowNumber}
                          </td>

                          <td className="max-w-[360px] px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => setDetailQuestion(q)}
                              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              <p
                                className="line-clamp-2 text-sm font-semibold text-slate-900 transition hover:text-blue-700"
                                title={q.content}
                              >
                                {q.content}
                              </p>
                            </button>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-semibold text-emerald-700">
                                Đáp án: {q.correctAnswer}
                              </span>
                              {isUsedInQuiz && (
                                <>
                                  <span>·</span>
                                  <span className="text-blue-700">
                                    Dùng trong {q.quizUsageCount} đề thi
                                  </span>
                                </>
                              )}
                            </div>
                          </td>

                          <td className="max-w-[280px] px-4 py-3.5">
                            {q.sourceLessonId ? (
                              <div className="space-y-0.5">
                                {q.sourceCourseTitle && (
                                  <p
                                    className="line-clamp-1 font-semibold text-slate-800"
                                    title={q.sourceCourseTitle}
                                  >
                                    {q.sourceCourseTitle}
                                  </p>
                                )}
                                {sectionDisplay && (
                                  <p
                                    className="line-clamp-1 text-[11px] text-slate-600"
                                    title={sectionDisplay}
                                  >
                                    {sectionDisplay}
                                  </p>
                                )}
                                {lessonDisplay && (
                                  <p
                                    className="line-clamp-1 text-[11px] font-medium text-blue-700"
                                    title={lessonDisplay}
                                  >
                                    {lessonDisplay}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <AdminBadge variant="amber">Chưa phân bổ</AdminBadge>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <AdminBadge variant="indigo">{getTopicLabel(q.topic)}</AdminBadge>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-center">
                            <AdminBadge variant={q.sourceType === "AI" ? "amber" : "neutral"}>
                              {q.sourceType === "AI" ? "Gemini AI" : "Thủ công"}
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
                                    className="flex w-full items-center rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                                  >
                                    Xem chi tiết
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      close();
                                      openEditQuestionModal(q);
                                    }}
                                    className="flex w-full items-center rounded-md px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                                  >
                                    Chỉnh sửa &amp; phân bổ
                                  </button>

                                  {q.status === "Active" ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        void handleQuickChangeQuestionStatus(q, "Inactive");
                                      }}
                                      className="flex w-full items-center rounded-md px-3 py-2 font-medium text-amber-800 transition hover:bg-amber-50"
                                    >
                                      Ẩn câu hỏi
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        close();
                                        void handleQuickChangeQuestionStatus(q, "Active");
                                      }}
                                      className="flex w-full items-center rounded-md px-3 py-2 font-medium text-emerald-700 transition hover:bg-emerald-50"
                                    >
                                      Hiển thị lại
                                    </button>
                                  )}

                                  {!isUsedInQuiz && (
                                    <>
                                      <div className="my-1 border-t border-slate-100" />
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          setConfirmState({
                                            type: "deleteQuestion",
                                            question: q,
                                            rowNumber,
                                          });
                                        }}
                                        className="flex w-full items-center rounded-md px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50"
                                      >
                                        Xóa câu hỏi
                                      </button>
                                    </>
                                  )}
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
        )}

        {/* ================================================================= */}
        {/* TAB 2: PHÂN BỔ THEO KHÓA / CHƯƠNG / BÀI                           */}
        {/* ================================================================= */}
        {activeTab === "allocation" && (
          <AdminQuestionAllocationTab
            allocation={allocation}
            loading={loading}
            refreshKey={allocationRefreshKey}
            busyQuestionId={busyId}
            topicOptions={topicOptions}
            toggleExpandAllRef={allocationToggleExpandRef}
            onExpandControlStateChange={setAllocationExpandState}
            onQuickCreateForLesson={(cid, sid, lid) =>
              openCreateModal({ courseId: cid, sectionId: sid, lessonId: lid })
            }
            onQuickAiForLesson={(cid, sid, lid) =>
              openAiModal({ courseId: cid, sectionId: sid, lessonId: lid })
            }
            onViewQuestionDetail={(q) => setDetailQuestion(q)}
            onEditQuestion={(q) => openEditQuestionModal(q)}
            onToggleQuestionStatus={(q, nextStatus) =>
              void handleQuickChangeQuestionStatus(q, nextStatus)
            }
            onRequestDeleteQuestion={(q, stt) =>
              setConfirmState({ type: "deleteQuestion", question: q, rowNumber: stt })
            }
          />
        )}

        {/* ================================================================= */}
        {/* TAB 3: BẢN NHÁP AI CHỜ DUYỆT                                      */}
        {/* ================================================================= */}
        {activeTab === "drafts" && (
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
                    Câu hỏi sinh từ Google Gemini AI sẽ luôn lưu dưới dạng bản nháp chờ Admin kiểm
                    duyệt trước khi đưa vào ngân hàng chính thức.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => openCreateModal()}
                    >
                      Tạo câu hỏi thủ công
                    </AdminButton>
                    <AdminButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => openAiModal()}
                    >
                      Sinh câu hỏi bằng AI
                    </AdminButton>
                  </div>
                </div>
              ) : (
                pagedDrafts.map((d, idx) => {
                  const rowNumber = (safeDraftPage - 1) * PAGE_SIZE + idx + 1;
                  const badge = getReviewBadge(d.reviewStatus);
                  const isPending = d.reviewStatus === "Pending";

                  return (
                    <div key={d.draftId} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded border border-slate-200/90 bg-slate-100/90 px-2 py-0.5 text-xs font-semibold text-slate-700 tabular-nums">
                            Câu {rowNumber}
                          </span>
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
                              variant="dangerSoft"
                              size="xs"
                              disabled={busyId === d.draftId}
                              onClick={() => setConfirmState({ type: "rejectDraft", draft: d })}
                            >
                              Từ chối
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => openApproveDraftModal(d)}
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
                        {d.sourceSectionTitle && (
                          <span>
                            Chương:{" "}
                            <strong className="text-slate-700">{d.sourceSectionTitle}</strong>
                          </span>
                        )}
                        {d.sourceLessonTitle && (
                          <span>
                            Bài học:{" "}
                            <strong className="text-blue-700">{d.sourceLessonTitle}</strong>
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

      {/* Modal: Bulk Assign Questions to a Lesson (auto-derives Section & Course) */}
      <AdminModal
        open={bulkModalOpen}
        onClose={() => {
          if (!bulkSaving) setBulkModalOpen(false);
        }}
        title={`Phân bổ ${selectedQuestionIds.length} câu hỏi`}
        subtitle="Gắn trực tiếp vào Bài học — hệ thống tự động liên kết sang Chương học và Khóa học tương ứng."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              disabled={bulkSaving}
              onClick={() => setBulkModalOpen(false)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant={bulkMode === "unassign" ? "danger" : "primary"}
              loading={bulkSaving}
              onClick={() => void handleSubmitBulkAssign()}
            >
              {bulkMode === "unassign"
                ? `Gỡ phân bổ (${selectedQuestionIds.length} câu)`
                : `Xác nhận phân bổ (${selectedQuestionIds.length} câu)`}
            </AdminButton>
          </>
        }
      >
        <form onSubmit={(e) => void handleSubmitBulkAssign(e)} className="space-y-4">
          {bulkError && <AlertMessage variant="error" message={bulkError} />}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setBulkMode("assign");
                setBulkError(null);
              }}
              className={`min-h-10 rounded-md border px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                bulkMode === "assign"
                  ? "border-blue-700 bg-blue-50 text-blue-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Gán vào Bài học cụ thể
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkMode("unassign");
                setBulkError(null);
              }}
              className={`min-h-10 rounded-md border px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                bulkMode === "unassign"
                  ? "border-red-600 bg-red-50 text-red-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Gỡ phân bổ (Chưa gắn bài)
            </button>
          </div>

          {bulkMode === "assign" ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  1. Chọn Khóa học *
                </label>
                <AdminSelect
                  value={bulkCourseId}
                  onChange={(e) => {
                    setBulkCourseId(e.target.value);
                    setBulkSectionId("");
                    setBulkLessonId("");
                  }}
                >
                  <option value="">-- Chọn khóa học --</option>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  2. Chọn Chương học
                </label>
                <AdminSelect
                  value={bulkSectionId}
                  onChange={(e) => {
                    setBulkSectionId(e.target.value);
                    setBulkLessonId("");
                  }}
                  disabled={!bulkCourseId}
                >
                  <option value="">
                    {bulkCourseId ? "-- Tất cả chương trong khóa --" : "-- Chọn khóa học trước --"}
                  </option>
                  {bulkSections.map((s) => (
                    <option key={s.sectionId} value={s.sectionId}>
                      {formatSectionTitle(s.sortOrder, s.title)}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  3. Chọn Bài học đích *
                </label>
                <AdminSelect
                  value={bulkLessonId}
                  onChange={(e) => setBulkLessonId(e.target.value)}
                  disabled={!bulkCourseId}
                >
                  <option value="">
                    {bulkCourseId ? "-- Chọn bài học --" : "-- Chọn khóa học trước --"}
                  </option>
                  {bulkLessons.map((l) => (
                    <option key={l.lessonId} value={l.lessonId}>
                      {formatLessonTitle(l.sortOrder, l.title)}
                    </option>
                  ))}
                </AdminSelect>
              </div>
            </div>
          ) : (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {selectedQuestionIds.length} câu hỏi đã chọn sẽ được gỡ khỏi bài học hiện tại và
              chuyển về nhóm <strong>Chưa phân bổ bài học</strong> (không xóa câu hỏi khỏi các đề
              thi đang sử dụng).
            </p>
          )}
        </form>
      </AdminModal>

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
                  openEditQuestionModal(target);
                }}
              >
                Chỉnh sửa &amp; phân bổ
              </AdminButton>
            </>
          ) : null
        }
      >
        {detailQuestion && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge variant="indigo">{getTopicLabel(detailQuestion.topic)}</AdminBadge>
              <AdminBadge variant={detailQuestion.sourceType === "AI" ? "amber" : "neutral"}>
                {detailQuestion.sourceType === "AI" ? "Gemini AI" : "Thủ công"}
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

            <dl className="grid gap-2.5 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Khóa học</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {detailQuestion.sourceCourseTitle || "Chưa phân bổ"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Chương học</dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {detailQuestion.sourceSectionTitle || "Chưa phân bổ"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Bài học nguồn</dt>
                <dd className="mt-0.5 font-semibold text-blue-700">
                  {detailQuestion.sourceLessonTitle || "Chưa phân bổ"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Người tạo · Ngày tạo</dt>
                <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                  {detailQuestion.createdByName} · {formatDateTime(detailQuestion.createdAt)}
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
              ? `Chỉnh sửa & phân bổ câu hỏi #${editingQuestionId}`
              : `Chỉnh sửa & Duyệt bản nháp AI #${approvingDraftId}`
        }
        subtitle={
          editorMode === "approveDraft"
            ? "Kiểm tra nội dung, chọn Bài học phân bổ (tự suy ra Chương và Khóa) và đưa vào ngân hàng chính thức."
            : "Điền nội dung câu hỏi, 4 phương án A/B/C/D và chọn Bài học phân bổ (hệ thống tự suy ra Chương và Khóa học)."
        }
        maxWidthClass="max-w-3xl"
      >
        <form
          onSubmit={(e) => void handleSaveForm(e)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void handleSaveForm();
            }
          }}
          className="space-y-4"
        >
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

          {/* Phân bổ 3 cấp nối tiếp: Khóa học → Chương học → Bài học */}
          <div className="space-y-2.5 border-y border-slate-200/80 py-3.5">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Phân bổ theo Bài học (tự động suy ra Chương &amp; Khóa học)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Để trống Khóa học nếu muốn lưu câu hỏi tự do (Chưa phân bổ). Khi đã chọn Khóa học,
                hãy chọn Bài học cụ thể.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  1. Khóa học
                </label>
                <AdminSelect
                  value={formState.courseId}
                  title={
                    courses.find((c) => String(c.courseId) === formState.courseId)?.title ?? ""
                  }
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      courseId: e.target.value,
                      sectionId: "",
                      sourceLessonId: "",
                    }))
                  }
                >
                  <option value="">-- Chưa phân bổ --</option>
                  {courses.map((c) => (
                    <option key={c.courseId} value={c.courseId}>
                      {c.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    2. Chương học
                  </label>
                  <AdminSelect
                    value={formState.sectionId}
                    title={
                      modalSections.find((s) => String(s.sectionId) === formState.sectionId)
                        ?.title ?? ""
                    }
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        sectionId: e.target.value,
                        sourceLessonId: "",
                      }))
                    }
                    disabled={!formState.courseId}
                  >
                    <option value="">
                      {formState.courseId ? "-- Tất cả chương --" : "-- Chọn khóa trước --"}
                    </option>
                    {modalSections.map((s) => (
                      <option key={s.sectionId} value={s.sectionId}>
                        {formatSectionTitle(s.sortOrder, s.title)}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div className="min-w-0">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    3. Bài học {formState.courseId ? "*" : ""}
                  </label>
                  <AdminSelect
                    value={formState.sourceLessonId}
                    onChange={(e) => {
                      const nextLessonId = e.target.value;
                      // Tự điền Chương tương ứng nếu người dùng chọn thẳng Bài từ chế độ "Tất cả chương"
                      let inferredSectionId = formState.sectionId;
                      if (nextLessonId && !inferredSectionId) {
                        const lidNum = Number(nextLessonId);
                        const ownerSection = modalSections.find((s) =>
                          s.lessons.some((l) => l.lessonId === lidNum),
                        );
                        if (ownerSection) inferredSectionId = String(ownerSection.sectionId);
                      }
                      setFormState((p) => ({
                        ...p,
                        sectionId: inferredSectionId,
                        sourceLessonId: nextLessonId,
                      }));
                    }}
                    disabled={!formState.courseId}
                  >
                    <option value="">
                      {formState.courseId ? "-- Chọn bài học --" : "-- Chọn khóa trước --"}
                    </option>
                    {modalLessons.map((l) => (
                      <option key={l.lessonId} value={l.lessonId}>
                        {formatLessonTitle(l.sortOrder, l.title)}
                      </option>
                    ))}
                  </AdminSelect>
                </div>
              </div>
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
                <option value="Active">Đang dùng</option>
                <option value="Inactive">Đang ẩn</option>
              </AdminSelect>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingForm}
              className="w-full sm:w-auto"
              onClick={() => setEditorMode(null)}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="submit"
              variant={editorMode === "approveDraft" ? "success" : "primary"}
              loading={savingForm}
              className="w-full sm:w-auto"
            >
              {editorMode === "approveDraft"
                ? "Lưu & Duyệt vào ngân hàng"
                : "Lưu câu hỏi"}
            </AdminButton>
          </div>
        </form>
      </AdminModal>

      {/* Modal: Generate AI Questions via Gemini (3 cấp Khóa → Chương → Bài) */}
      <AdminModal
        open={aiModalOpen}
        onClose={() => {
          if (!generatingAi) setAiModalOpen(false);
        }}
        title="Sinh câu hỏi trắc nghiệm bằng Google Gemini AI"
        subtitle="Câu hỏi sinh ra sẽ gắn vào Bài học đã chọn (suy ra Chương & Khóa) và lưu ở trạng thái Chờ duyệt."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={(e) => void handleGenerateAi(e)} className="space-y-4">
          {aiError && <AlertMessage variant="error" message={aiError} />}

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                1. Chọn khóa học
              </label>
              <AdminSelect
                value={aiCourseId}
                title={courses.find((c) => String(c.courseId) === aiCourseId)?.title ?? ""}
                onChange={(e) => handleAiCourseChange(e.target.value)}
              >
                <option value="">-- Nhập văn bản nguồn thủ công --</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  2. Chọn chương học
                </label>
                <AdminSelect
                  value={aiSectionId}
                  onChange={(e) => handleAiSectionChange(e.target.value)}
                  disabled={!aiCourseId}
                >
                  <option value="">
                    {aiCourseId ? "-- Tất cả chương --" : "-- Chọn khóa trước --"}
                  </option>
                  {aiSections.map((s) => (
                    <option key={s.sectionId} value={s.sectionId}>
                      {formatSectionTitle(s.sortOrder, s.title)}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div className="min-w-0">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  3. Chọn bài học {aiCourseId ? "*" : ""}
                </label>
                <AdminSelect
                  value={aiLessonId}
                  onChange={(e) => void handleAiLessonChange(e.target.value)}
                  disabled={!aiCourseId}
                >
                  <option value="">
                    {aiCourseId ? "-- Chọn bài học --" : "-- Chọn khóa trước --"}
                  </option>
                  {aiLessons.map((l) => (
                    <option key={l.lessonId} value={l.lessonId}>
                      {formatLessonTitle(l.sortOrder, l.title)}
                    </option>
                  ))}
                </AdminSelect>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                inputMode="numeric"
                min={1}
                max={20}
                value={aiCountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === "") {
                    setAiCountInput("");
                    return;
                  }
                  const parsed = Number.parseInt(raw, 10);
                  if (!Number.isNaN(parsed)) {
                    setAiCountInput(String(Math.min(20, Math.max(0, parsed))));
                  }
                }}
                onBlur={() => {
                  const parsed = Number.parseInt(aiCountInput, 10);
                  const clamped = Number.isNaN(parsed) ? 1 : Math.max(1, Math.min(20, parsed));
                  setAiCountInput(String(clamped));
                }}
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
              Google Gemini AI đang phân tích nội dung bài học và tạo{" "}
              {Math.max(1, Math.min(20, Number.parseInt(aiCountInput, 10) || 1))} câu hỏi trắc
              nghiệm... Vui lòng chờ trong giây lát.
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={generatingAi}
              className="w-full sm:w-auto"
              onClick={() => setAiModalOpen(false)}
            >
              Đóng
            </AdminButton>
            <AdminButton
              type="submit"
              variant="primary"
              loading={generatingAi}
              className="w-full sm:w-auto"
            >
              {generatingAi ? "Đang gọi Gemini AI..." : "Bắt đầu sinh câu hỏi"}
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
              ? `Xóa câu hỏi ${confirmState.rowNumber}?`
              : ""
        }
        description={
          confirmState?.type === "rejectDraft"
            ? "Bản nháp sẽ chuyển sang trạng thái Đã từ chối (Rejected) và không được đưa vào ngân hàng câu hỏi chính thức."
            : confirmState?.type === "deleteQuestion"
              ? `“${
                  confirmState.question.content.length > 90
                    ? `${confirmState.question.content.slice(0, 90).trimEnd()}...`
                    : confirmState.question.content
                }” — Câu hỏi chưa sử dụng trong đề thi sẽ bị xóa khỏi ngân hàng. Nếu từng có trong lịch sử làm bài của học viên, hệ thống sẽ tự động chuyển sang trạng thái Đang ẩn.`
              : ""
        }
        confirmLabel={
          confirmState?.type === "rejectDraft" ? "Từ chối bản nháp" : "Xóa câu hỏi"
        }
        onCancel={() => {
          if (busyId === null) setConfirmState(null);
        }}
        onConfirm={() => void handleConfirmAction()}
      />
    </div>
  );
}
