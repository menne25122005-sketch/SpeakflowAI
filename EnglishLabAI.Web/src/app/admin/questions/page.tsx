"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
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

const DIFFICULTIES: { value: QuestionDifficulty; label: string }[] = [
  { value: "Easy", label: "Cơ bản (Easy)" },
  { value: "Medium", label: "Trung bình (Medium)" },
  { value: "Hard", label: "Nâng cao (Hard)" },
];

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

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

function getReviewBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "Pending":
      return { label: "Chờ duyệt", className: "bg-amber-100 text-amber-800" };
    case "Approved":
      return { label: "Đã duyệt", className: "bg-emerald-100 text-emerald-800" };
    case "Rejected":
      return { label: "Đã từ chối", className: "bg-rose-100 text-rose-800" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700" };
  }
}

function getQuestionStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "Active":
      return { label: "Đang dùng", className: "bg-emerald-100 text-emerald-800" };
    case "Inactive":
      return { label: "Tạm ẩn", className: "bg-amber-100 text-amber-800" };
    case "Archived":
      return { label: "Lưu trữ", className: "bg-slate-200 text-slate-700" };
    default:
      return { label: status, className: "bg-slate-100 text-slate-700" };
  }
}

export default function AdminQuestionsPage() {
  const [activeTab, setActiveTab] = useState<"bank" | "drafts">("bank");

  // Reference data
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [filterLessons, setFilterLessons] = useState<AdminLessonItemResponse[]>([]);

  // Filters
  const [courseFilter, setCourseFilter] = useState<string>("");
  const [lessonFilter, setLessonFilter] = useState<string>("");
  const [topicFilter, setTopicFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<string>("");
  const [draftStatusFilter, setDraftStatusFilter] = useState<string>("Pending");
  const [search, setSearch] = useState<string>("");

  // Lists
  const [questions, setQuestions] = useState<QuestionItemResponse[]>([]);
  const [drafts, setDrafts] = useState<AIQuestionDraftItemResponse[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  // Inline busy id
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadLessonsForCourse = useCallback(async (courseIdStr: string): Promise<AdminLessonItemResponse[]> => {
    const cid = Number(courseIdStr);
    if (!cid || Number.isNaN(cid)) return [];
    try {
      const content = await courseService.getCourseContent(cid);
      return content.sections.flatMap((s) => s.lessons);
    } catch {
      return [];
    }
  }, []);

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

  useEffect(() => {
    let mounted = true;
    if (!courseFilter) {
      setFilterLessons([]);
      setLessonFilter("");
      return;
    }
    loadLessonsForCourse(courseFilter).then((lessons) => {
      if (mounted) setFilterLessons(lessons);
    });
    return () => {
      mounted = false;
    };
  }, [courseFilter, loadLessonsForCourse]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const courseIdNum = courseFilter ? Number(courseFilter) : undefined;
      const lessonIdNum = lessonFilter ? Number(lessonFilter) : undefined;

      const [qList, dList, pendingList] = await Promise.all([
        quizService.getAdminQuestions({
          courseId: courseIdNum,
          lessonId: lessonIdNum,
          topic: topicFilter || undefined,
          status: statusFilter || undefined,
          sourceType: sourceTypeFilter || undefined,
          search: search.trim() || undefined,
        }),
        quizService.getAdminDrafts({
          reviewStatus: draftStatusFilter || undefined,
          courseId: courseIdNum,
          lessonId: lessonIdNum,
          topic: topicFilter || undefined,
          search: search.trim() || undefined,
        }),
        quizService.getAdminDrafts({ reviewStatus: "Pending" }),
      ]);

      setQuestions(qList);
      setDrafts(dList);
      setPendingCount(pendingList.length);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải dữ liệu ngân hàng câu hỏi.").message);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, lessonFilter, topicFilter, statusFilter, sourceTypeFilter, draftStatusFilter, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
    setNotice(null);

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
        setNotice("Đã thêm câu hỏi thủ công vào ngân hàng chính thức.");
      } else if (editorMode === "editQuestion" && editingQuestionId) {
        await quizService.updateAdminQuestion(editingQuestionId, payload);
        setNotice(`Đã cập nhật câu hỏi #${editingQuestionId}.`);
      } else if (editorMode === "approveDraft" && approvingDraftId) {
        const res = await quizService.approveDraft(approvingDraftId, payload);
        setNotice(
          `Đã duyệt bản nháp #${approvingDraftId} và đưa vào ngân hàng câu hỏi chính thức (#${res.approvedQuestionId}).`,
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
    setNotice(null);
    try {
      const res = await quizService.approveDraft(draft.draftId);
      setNotice(
        `Đã duyệt câu hỏi AI #${draft.draftId} → Câu hỏi chính thức #${res.approvedQuestionId}.`,
      );
      await loadData();
    } catch (err) {
      setError(parseApiError(err, "Không thể duyệt bản nháp câu hỏi AI.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectDraft(draft: AIQuestionDraftItemResponse) {
    if (!window.confirm(`Bạn chắc chắn muốn từ chối bản nháp AI #${draft.draftId}?`)) {
      return;
    }
    setBusyId(draft.draftId);
    setError(null);
    setNotice(null);
    try {
      await quizService.rejectDraft(draft.draftId);
      setNotice(`Đã từ chối bản nháp câu hỏi AI #${draft.draftId}.`);
      await loadData();
    } catch (err) {
      setError(parseApiError(err, "Không thể từ chối bản nháp câu hỏi AI.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteQuestion(q: QuestionItemResponse) {
    if (
      !window.confirm(
        `Xóa câu hỏi #${q.questionId}? (Nếu câu hỏi đã gắn với đề thi hoặc lượt làm bài, hệ thống sẽ chuyển sang Lưu trữ.)`,
      )
    ) {
      return;
    }
    setBusyId(q.questionId);
    setError(null);
    setNotice(null);
    try {
      const res = await quizService.deleteAdminQuestion(q.questionId);
      setNotice(res.message || "Đã xử lý xóa câu hỏi.");
      await loadData();
    } catch (err) {
      setError(parseApiError(err, "Không thể xóa câu hỏi.").message);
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
      // Để người dùng tự nhập văn bản nguồn
    } finally {
      setLoadingTranscript(false);
    }
  }

  async function handleGenerateAi(e: FormEvent) {
    e.preventDefault();
    setGeneratingAi(true);
    setAiError(null);
    setNotice(null);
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
      setNotice(
        `SpeakFlow AI (${res.modelName}) đã sinh thành công ${res.generatedCount} câu hỏi nháp ở trạng thái Chờ duyệt${res.latencyMs ? ` (${(res.latencyMs / 1000).toFixed(1)}s)` : ""}. Vui lòng rà soát trước khi duyệt vào ngân hàng chính thức.`,
      );
      await loadData();
    } catch (err) {
      setAiError(parseApiError(err, "Không thể sinh câu hỏi từ Google Gemini AI.").message);
    } finally {
      setGeneratingAi(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Ngân hàng câu hỏi &amp; AI Gemini</h1>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý câu hỏi trắc nghiệm chính thức và kiểm duyệt câu hỏi sinh tự động từ Google Gemini AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openAiModal}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-indigo-700 hover:to-violet-700"
          >
            <span>✨</span>
            <span>Sinh câu hỏi bằng Gemini AI</span>
          </button>
          <button
            type="button"
            onClick={() => void openCreateModal()}
            className="rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-2xs transition hover:bg-indigo-50"
          >
            + Tạo câu hỏi thủ công
          </button>
        </div>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}
      {notice && <AlertMessage variant="success" message={notice} onClose={() => setNotice(null)} />}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("bank")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === "bank"
              ? "bg-indigo-700 text-white shadow-2xs"
              : "bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Ngân hàng chính thức ({questions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("drafts")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            activeTab === "drafts"
              ? "bg-indigo-700 text-white shadow-2xs"
              : "bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <span>Câu hỏi AI chờ duyệt</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${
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

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm nội dung câu hỏi..."
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none lg:col-span-2"
        />

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
        >
          <option value="">Tất cả khóa học</option>
          {courses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {c.title}
            </option>
          ))}
        </select>

        <select
          value={lessonFilter}
          onChange={(e) => setLessonFilter(e.target.value)}
          disabled={!courseFilter}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 disabled:bg-slate-50 disabled:text-slate-400"
        >
          <option value="">Tất cả bài học</option>
          {filterLessons.map((l) => (
            <option key={l.lessonId} value={l.lessonId}>
              {l.title}
            </option>
          ))}
        </select>

        <select
          value={topicFilter}
          onChange={(e) => setTopicFilter(e.target.value)}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Tất cả chủ đề</option>
          {TOPICS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        {activeTab === "bank" ? (
          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-1/2 rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
            >
              <option value="">Trạng thái</option>
              <option value="Active">Đang dùng</option>
              <option value="Inactive">Tạm ẩn</option>
              <option value="Archived">Lưu trữ</option>
            </select>
            <select
              value={sourceTypeFilter}
              onChange={(e) => setSourceTypeFilter(e.target.value)}
              className="w-1/2 rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
            >
              <option value="">Nguồn</option>
              <option value="Manual">Thủ công</option>
              <option value="AI">Gemini AI</option>
            </select>
          </div>
        ) : (
          <select
            value={draftStatusFilter}
            onChange={(e) => setDraftStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
          >
            <option value="Pending">Chờ duyệt (Pending)</option>
            <option value="Approved">Đã duyệt (Approved)</option>
            <option value="Rejected">Đã từ chối (Rejected)</option>
            <option value="">Tất cả bản nháp</option>
          </select>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : activeTab === "bank" ? (
        questions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Chưa có câu hỏi nào khớp với bộ lọc hiện tại.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Bạn có thể tạo câu hỏi thủ công hoặc dùng Gemini AI sinh câu hỏi từ nội dung bài học.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((q) => {
              const statusBadge = getQuestionStatusBadge(q.status);
              return (
                <article
                  key={q.questionId}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                        #{q.questionId}
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                        {getTopicLabel(q.topic)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          q.sourceType === "AI"
                            ? "bg-violet-100 text-violet-800"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {q.sourceType === "AI" ? "✨ Gemini AI (Đã duyệt)" : "Thủ công"}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${statusBadge.className}`}>
                        {statusBadge.label}
                      </span>
                      {q.quizUsageCount > 0 && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">
                          Đang dùng trong {q.quizUsageCount} đề thi
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openEditQuestionModal(q)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Chỉnh sửa
                      </button>
                      <button
                        type="button"
                        disabled={busyId === q.questionId}
                        onClick={() => void handleDeleteQuestion(q)}
                        className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        {busyId === q.questionId ? "Đang xử lý..." : "Xóa / Lưu trữ"}
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-line text-sm font-semibold text-slate-900">
                    {q.content}
                  </p>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {OPTION_KEYS.map((key) => {
                      const isCorrect = q.correctAnswer === key;
                      return (
                        <div
                          key={key}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            isCorrect
                              ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                              : "border-slate-200 bg-slate-50/70 text-slate-700"
                          }`}
                        >
                          <span className="mr-1.5 font-bold">{key}.</span>
                          {q.options[key]}
                          {isCorrect && <span className="ml-1.5 text-emerald-700">✓ Đáp án đúng</span>}
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                      <strong className="text-slate-900">Giải thích:</strong> {q.explanation}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    {q.sourceCourseTitle && (
                      <span>
                        Khóa học: <strong>{q.sourceCourseTitle}</strong>
                      </span>
                    )}
                    {q.sourceLessonTitle && (
                      <span>
                        Bài học: <strong>{q.sourceLessonTitle}</strong>
                      </span>
                    )}
                    <span>Người tạo: {q.createdByName}</span>
                    <span>Tạo lúc: {formatDateTime(q.createdAt)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : drafts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Không có bản nháp câu hỏi AI nào ở trạng thái đã chọn.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Nhấn nút <strong>&ldquo;Sinh câu hỏi bằng Gemini AI&rdquo;</strong> ở góc trên để tạo câu hỏi mới từ bài học.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {drafts.map((d) => {
            const badge = getReviewBadge(d.reviewStatus);
            const isPending = d.reviewStatus === "Pending";

            return (
              <article
                key={d.draftId}
                className={`rounded-2xl border bg-white p-5 shadow-2xs ${
                  isPending ? "border-amber-200" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-violet-100 px-2 py-0.5 font-bold text-violet-800">
                      AI Draft #{d.draftId}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                      {getTopicLabel(d.topic)}
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    {d.approvedQuestionId && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                        → Câu hỏi #{d.approvedQuestionId}
                      </span>
                    )}
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openApproveDraftModal(d)}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Sửa &amp; Duyệt
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.draftId}
                        onClick={() => void handleQuickApprove(d)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busyId === d.draftId ? "Đang duyệt..." : "✓ Duyệt ngay"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.draftId}
                        onClick={() => void handleRejectDraft(d)}
                        className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                    </div>
                  )}
                </div>

                {d.validationWarning && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <strong>Cảnh báo kiểm tra tự động:</strong> {d.validationWarning}
                  </div>
                )}

                <p className="mt-3 whitespace-pre-line text-sm font-semibold text-slate-900">
                  {d.generatedContent}
                </p>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {OPTION_KEYS.map((key) => {
                    const isSuggested = d.suggestedAnswer === key;
                    return (
                      <div
                        key={key}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          isSuggested
                            ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                            : "border-slate-200 bg-slate-50/70 text-slate-700"
                        }`}
                      >
                        <span className="mr-1.5 font-bold">{key}.</span>
                        {d.options[key]}
                        {isSuggested && <span className="ml-1.5 text-emerald-700">✓ AI đề xuất</span>}
                      </div>
                    );
                  })}
                </div>

                {d.suggestedExplanation && (
                  <div className="mt-3 rounded-xl bg-indigo-50/60 px-3.5 py-2.5 text-xs text-slate-700">
                    <strong className="text-indigo-900">Giải thích AI đề xuất:</strong>{" "}
                    {d.suggestedExplanation}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  {d.sourceCourseTitle && (
                    <span>
                      Khóa học: <strong>{d.sourceCourseTitle}</strong>
                    </span>
                  )}
                  {d.sourceLessonTitle && (
                    <span>
                      Bài học nguồn: <strong>{d.sourceLessonTitle}</strong>
                    </span>
                  )}
                  <span>Tạo lúc: {formatDateTime(d.createdAt)}</span>
                  {d.reviewerName && d.reviewedAt && (
                    <span>
                      Duyệt bởi {d.reviewerName} lúc {formatDateTime(d.reviewedAt)}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Manual Create / Edit Question / Edit & Approve Draft */}
      {editorMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editorMode === "create"
                  ? "Tạo câu hỏi trắc nghiệm thủ công"
                  : editorMode === "editQuestion"
                    ? `Chỉnh sửa câu hỏi #${editingQuestionId}`
                    : `Chỉnh sửa & Duyệt bản nháp AI #${approvingDraftId}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-4 space-y-4">
              {formError && <AlertMessage variant="error" message={formError} />}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Chủ đề *</label>
                  <select
                    value={formState.topic}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, topic: e.target.value as QuestionTopic }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {TOPICS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Đáp án đúng *
                  </label>
                  <select
                    value={formState.correctAnswer}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        correctAnswer: e.target.value as QuestionOptionKey,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {OPTION_KEYS.map((k) => (
                      <option key={k} value={k}>
                        Phương án {k}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gắn với khóa học (tùy chọn)
                  </label>
                  <select
                    value={formState.courseId}
                    onChange={(e) => void handleModalCourseChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">-- Không gắn khóa học --</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gắn với bài học nguồn (tùy chọn)
                  </label>
                  <select
                    value={formState.sourceLessonId}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, sourceLessonId: e.target.value }))
                    }
                    disabled={!formState.courseId}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="">-- Không gắn bài học --</option>
                    {modalLessons.map((l) => (
                      <option key={l.lessonId} value={l.lessonId}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nội dung câu hỏi *
                </label>
                <textarea
                  required
                  rows={3}
                  value={formState.content}
                  onChange={(e) => setFormState((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Nhập câu hỏi tiếng Anh..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {OPTION_KEYS.map((key) => (
                  <div key={key}>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Phương án {key} *
                    </label>
                    <input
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
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Lời giải thích tham khảo (tiếng Việt)
                </label>
                <textarea
                  rows={3}
                  value={formState.explanation}
                  onChange={(e) => setFormState((p) => ({ ...p, explanation: e.target.value }))}
                  placeholder="Giải thích vì sao đáp án đúng chính xác..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {editorMode === "editQuestion" && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Trạng thái câu hỏi
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) => setFormState((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="Active">Đang dùng (Active)</option>
                    <option value="Inactive">Tạm ẩn (Inactive)</option>
                    <option value="Archived">Lưu trữ (Archived)</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
                >
                  {savingForm
                    ? "Đang lưu..."
                    : editorMode === "approveDraft"
                      ? "Lưu & Duyệt vào ngân hàng chính thức"
                      : "Lưu câu hỏi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Generate AI Questions via Gemini */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  ✨ Sinh câu hỏi trắc nghiệm bằng Google Gemini AI
                </h2>
                <p className="text-xs text-slate-500">
                  Các câu hỏi sinh ra sẽ lưu ở trạng thái <strong>Chờ duyệt (Pending)</strong> để bạn kiểm tra trước khi đưa vào đề thi.
                </p>
              </div>
              <button
                type="button"
                disabled={generatingAi}
                onClick={() => setAiModalOpen(false)}
                className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleGenerateAi} className="mt-4 space-y-4">
              {aiError && <AlertMessage variant="error" message={aiError} />}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    1. Chọn khóa học
                  </label>
                  <select
                    value={aiCourseId}
                    onChange={(e) => void handleAiCourseChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">-- Nhập văn bản nguồn thủ công --</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    2. Chọn bài học (tự động lấy Transcript)
                  </label>
                  <select
                    value={aiLessonId}
                    onChange={(e) => void handleAiLessonChange(e.target.value)}
                    disabled={!aiCourseId}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="">-- Chọn bài học --</option>
                    {aiLessons.map((l) => (
                      <option key={l.lessonId} value={l.lessonId}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Chủ đề *</label>
                  <select
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value as QuestionTopic)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {TOPICS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Độ khó *
                  </label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) => setAiDifficulty(e.target.value as QuestionDifficulty)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {DIFFICULTIES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Số lượng câu (1–20)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={aiCount}
                    onChange={(e) => setAiCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Nội dung / Transcript bài học *
                  </label>
                  {loadingTranscript && (
                    <span className="text-xs text-indigo-600">Đang tải transcript bài học...</span>
                  )}
                </div>
                <textarea
                  rows={6}
                  value={aiSourceText}
                  onChange={(e) => setAiSourceText(e.target.value)}
                  placeholder="Dán đoạn hội thoại, transcript bài giảng hoặc bài đọc tiếng Anh tại đây (tối thiểu 20 ký tự)..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {generatingAi && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-800">
                  ⏳ Google Gemini AI đang phân tích nội dung bài học và tạo {aiCount} câu hỏi trắc nghiệm... Vui lòng chờ trong giây lát.
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={() => setAiModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={generatingAi}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2 text-sm font-semibold text-white hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
                >
                  {generatingAi ? "Đang gọi Gemini AI..." : "Bắt đầu sinh câu hỏi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
