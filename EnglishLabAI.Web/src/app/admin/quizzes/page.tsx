"use client";

import Link from "next/link";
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
  useAdminToast,
  type AdminBadgeVariant,
} from "@/components/admin";
import { QuizPreviewModal } from "@/components/admin/QuizPreviewModal";
import {
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminLessonItemResponse,
  AdminQuizDetailResponse,
  AdminQuizListItemResponse,
  QuestionItemResponse,
  QuestionOptionKey,
} from "@/types";

interface QuizFormState {
  courseId: string;
  lessonId: string;
  title: string;
  description: string;
  durationMinutes: string;
  passScore: string;
  isRequiredForCertificate: boolean;
  showAnswersAfterSubmit: boolean;
  status: string;
}

const EMPTY_QUIZ_FORM: QuizFormState = {
  courseId: "",
  lessonId: "",
  title: "",
  description: "",
  durationMinutes: "15",
  passScore: "70",
  isRequiredForCertificate: true,
  showAnswersAfterSubmit: true,
  status: "Draft",
};

interface AssignedQuestionDraft {
  questionId: number;
  topic: string;
  content: string;
  correctAnswer: string;
  sourceType: string;
  score: number;
}

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const PAGE_SIZE = 10;

function getQuizStatusBadge(status: string): { label: string; variant: AdminBadgeVariant } {
  switch (status) {
    case "Published":
      return { label: "Đã xuất bản", variant: "emerald" };
    case "Draft":
      return { label: "Bản nháp", variant: "amber" };
    case "Archived":
      return { label: "Lưu trữ", variant: "neutral" };
    default:
      return { label: status, variant: "neutral" };
  }
}

export default function AdminQuizzesPage() {
  const toast = useAdminToast();
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );
  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<AdminQuizListItemResponse[]>([]);
  const [quizzes, setQuizzes] = useState<AdminQuizListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Pagination
  const [courseFilter, setCourseFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateRange, setDateRange] = useState<"" | "today" | "7d" | "30d">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Detail Modal & Preview Modal
  const [detailQuiz, setDetailQuiz] = useState<AdminQuizDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const [previewQuiz, setPreviewQuiz] = useState<AdminQuizDetailResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Edit Quiz Modal
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<number | null>(null);
  const [editingQuizAttemptCount, setEditingQuizAttemptCount] = useState<number>(0);
  const [quizForm, setQuizForm] = useState<QuizFormState>(EMPTY_QUIZ_FORM);
  const [modalLessons, setModalLessons] = useState<AdminLessonItemResponse[]>([]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [quizFormError, setQuizFormError] = useState<string | null>(null);

  // Question Composer Modal
  const [composerQuiz, setComposerQuiz] = useState<AdminQuizDetailResponse | null>(null);
  const [bankQuestions, setBankQuestions] = useState<QuestionItemResponse[]>([]);
  const [assignedQuestions, setAssignedQuestions] = useState<AssignedQuestionDraft[]>([]);
  const [savingComposer, setSavingComposer] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState("");
  const [bankCourseOnly, setBankCourseOnly] = useState(false);

  // Busy row & Confirm Delete
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminQuizListItemResponse | null>(null);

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
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const hasApiFilters = Boolean(courseFilter || statusFilter || search.trim());
      const [filtered, all] = await Promise.all([
        quizService.getAdminQuizzes({
          courseId: courseFilter ? Number(courseFilter) : undefined,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
        }),
        hasApiFilters ? quizService.getAdminQuizzes() : Promise.resolve(null),
      ]);
      setQuizzes(filtered);
      setAllQuizzes(all ?? filtered);
    } catch (err) {
      setError(parseApiError(err, "Không thể tải danh sách bài kiểm tra.").message);
    } finally {
      setLoading(false);
    }
  }, [courseFilter, statusFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadQuizzes();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadQuizzes, search]);

  // Real statistics from API
  const stats = useMemo(() => {
    const total = allQuizzes.length;
    const published = allQuizzes.filter((q) => q.status === "Published").length;
    const draft = allQuizzes.filter((q) => q.status === "Draft").length;
    const totalAttempts = allQuizzes.reduce((acc, q) => acc + (q.attemptCount || 0), 0);
    return { total, published, draft, totalAttempts };
  }, [allQuizzes]);

  // CreatedAt date filter
  const filteredQuizzes = useMemo(() => {
    if (!dateRange) return quizzes;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const cutoff =
      dateRange === "today"
        ? startOfToday
        : dateRange === "7d"
          ? startOfToday - 6 * 24 * 60 * 60 * 1000
          : startOfToday - 29 * 24 * 60 * 60 * 1000;

    return quizzes.filter((q) => {
      const ts = new Date(q.createdAt).getTime();
      return !Number.isNaN(ts) && ts >= cutoff;
    });
  }, [quizzes, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredQuizzes.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedQuizzes = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredQuizzes.slice(start, start + PAGE_SIZE);
  }, [filteredQuizzes, safePage]);

  const hasActiveFilters = Boolean(search.trim() || courseFilter || statusFilter || dateRange);

  function handleClearFilters() {
    setSearch("");
    setCourseFilter("");
    setStatusFilter("");
    setDateRange("");
    setPage(1);
  }

  // ==================== DETAIL & PREVIEW ====================

  async function handleOpenDetail(quizId: number) {
    setDetailOpen(true);
    setLoadingDetail(true);
    setDetailQuiz(null);
    try {
      const data = await quizService.getAdminQuizDetail(quizId);
      setDetailQuiz(data);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải chi tiết bài kiểm tra.").message);
      setDetailOpen(false);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleOpenPreview(quizId: number) {
    setPreviewOpen(true);
    setLoadingPreview(true);
    setPreviewQuiz(null);
    try {
      const data = await quizService.getAdminQuizDetail(quizId);
      setPreviewQuiz(data);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải bản xem trước bài kiểm tra.").message);
      setPreviewOpen(false);
    } finally {
      setLoadingPreview(false);
    }
  }

  // ==================== EDIT QUIZ ====================

  async function openEditQuizModal(item: AdminQuizListItemResponse) {
    setEditingQuizId(item.quizId);
    setEditingQuizAttemptCount(item.attemptCount);
    setQuizFormError(null);
    const cid = String(item.courseId);
    setQuizForm({
      courseId: cid,
      lessonId: item.lessonId ? String(item.lessonId) : "",
      title: item.title,
      description: item.description ?? "",
      durationMinutes: item.durationMinutes !== null ? String(item.durationMinutes) : "",
      passScore: String(item.passScore),
      isRequiredForCertificate: item.isRequiredForCertificate,
      showAnswersAfterSubmit: item.showAnswersAfterSubmit,
      status: item.status,
    });
    setModalLessons(await loadLessonsForCourse(cid));
    setQuizModalOpen(true);
  }

  async function handleQuizFormCourseChange(newCourseId: string) {
    setQuizForm((prev) => ({ ...prev, courseId: newCourseId, lessonId: "" }));
    setModalLessons(await loadLessonsForCourse(newCourseId));
  }

  async function handleSaveQuiz(e: FormEvent) {
    e.preventDefault();
    if (!editingQuizId) return;
    setSavingQuiz(true);
    setQuizFormError(null);

    const parsedCourseId = Number(quizForm.courseId);
    if (!parsedCourseId) {
      setQuizFormError("Vui lòng chọn khóa học.");
      setSavingQuiz(false);
      return;
    }

    const durationTrim = quizForm.durationMinutes.trim();
    const durationNum = durationTrim === "" ? null : Number(durationTrim);

    try {
      await quizService.updateAdminQuiz(editingQuizId, {
        courseId: parsedCourseId,
        lessonId: quizForm.lessonId ? Number(quizForm.lessonId) : null,
        title: quizForm.title.trim(),
        description: quizForm.description.trim() || null,
        durationMinutes: durationNum && !Number.isNaN(durationNum) ? durationNum : null,
        passScore: Number(quizForm.passScore) || 70,
        isRequiredForCertificate: quizForm.isRequiredForCertificate,
        showAnswersAfterSubmit: quizForm.showAnswersAfterSubmit,
        status: quizForm.status,
      });
      toast.success(`Đã cập nhật bài kiểm tra #${editingQuizId}.`);
      setQuizModalOpen(false);
      await loadQuizzes();
    } catch (err) {
      setQuizFormError(parseApiError(err, "Không thể lưu bài kiểm tra.").message);
    } finally {
      setSavingQuiz(false);
    }
  }

  // ==================== STATUS & DELETE ====================

  async function handleChangeStatus(item: AdminQuizListItemResponse, newStatus: string) {
    setBusyId(item.quizId);
    setError(null);
    try {
      await quizService.changeAdminQuizStatus(item.quizId, newStatus);
      toast.success(
        newStatus === "Published"
          ? `Đã xuất bản bài kiểm tra "${item.title}".`
          : `Đã chuyển "${item.title}" về trạng thái ${newStatus}.`,
      );
      await loadQuizzes();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đổi trạng thái bài kiểm tra.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDeleteQuiz() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.quizId);
    setError(null);
    try {
      const res = await quizService.deleteAdminQuiz(deleteTarget.quizId);
      toast.success(res.message || "Đã xử lý bài kiểm tra.");
      setDeleteTarget(null);
      await loadQuizzes();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa bài kiểm tra.").message);
    } finally {
      setBusyId(null);
    }
  }

  // ==================== QUESTION COMPOSER ====================

  async function openQuestionComposer(quizId: number) {
    setComposerError(null);
    setBankSearch("");
    setBankTopicFilter("");
    setBankCourseOnly(false);

    try {
      const [detail, activeQuestions] = await Promise.all([
        quizService.getAdminQuizDetail(quizId),
        quizService.getAdminQuestions({ status: "Active" }),
      ]);
      setComposerQuiz(detail);
      setBankQuestions(activeQuestions);
      setAssignedQuestions(
        detail.questions.map((q) => ({
          questionId: q.questionId,
          topic: q.topic,
          content: q.content,
          correctAnswer: q.correctAnswer,
          sourceType: q.sourceType,
          score: q.score,
        })),
      );
    } catch (err) {
      toast.error(parseApiError(err, "Không thể mở trình soạn câu hỏi cho bài kiểm tra.").message);
    }
  }

  const assignedIdSet = useMemo(
    () => new Set(assignedQuestions.map((q) => q.questionId)),
    [assignedQuestions],
  );

  const filteredBankQuestions = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (bankTopicFilter && q.topic !== bankTopicFilter) return false;
      if (bankCourseOnly && composerQuiz && q.sourceCourseId !== composerQuiz.courseId) {
        return false;
      }
      if (term && !q.content.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [bankQuestions, bankTopicFilter, bankCourseOnly, composerQuiz, bankSearch]);

  function addQuestionToAssigned(q: QuestionItemResponse) {
    if (assignedIdSet.has(q.questionId)) return;
    setAssignedQuestions((prev) => [
      ...prev,
      {
        questionId: q.questionId,
        topic: q.topic,
        content: q.content,
        correctAnswer: q.correctAnswer,
        sourceType: q.sourceType,
        score: 1,
      },
    ]);
  }

  function removeAssignedQuestion(questionId: number) {
    setAssignedQuestions((prev) => prev.filter((item) => item.questionId !== questionId));
  }

  function moveAssignedQuestion(index: number, direction: -1 | 1) {
    setAssignedQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function updateAssignedScore(questionId: number, score: number) {
    setAssignedQuestions((prev) =>
      prev.map((item) =>
        item.questionId === questionId ? { ...item, score: score > 0 ? score : 1 } : item,
      ),
    );
  }

  async function handleSaveComposer() {
    if (!composerQuiz) return;
    setSavingComposer(true);
    setComposerError(null);
    try {
      const updated = await quizService.syncAdminQuizQuestions(composerQuiz.quizId, {
        questions: assignedQuestions.map((item, idx) => ({
          questionId: item.questionId,
          score: item.score,
          sortOrder: idx + 1,
        })),
      });
      toast.success(
        `Đã lưu ${updated.questionCount} câu hỏi (tổng ${updated.totalScore} điểm) cho "${updated.title}".`,
      );
      setComposerQuiz(null);
      await loadQuizzes();
    } catch (err) {
      setComposerError(parseApiError(err, "Không thể lưu danh sách câu hỏi.").message);
    } finally {
      setSavingComposer(false);
    }
  }

  const totalComposerScore = assignedQuestions.reduce((acc, item) => acc + item.score, 0);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Bài kiểm tra trắc nghiệm"
        description="Quản lý đề kiểm tra gắn với khóa học/bài học, ghép câu hỏi chính thức đã duyệt và xuất bản cho học viên."
        actions={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              loading={loading}
              onClick={() => void loadQuizzes()}
            >
              Làm mới
            </AdminButton>
            <Link
              href="/admin/quizzes/new"
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition hover:bg-blue-800"
            >
              <IconPlus className="h-4 w-4" />
              <span>Tạo bài kiểm tra mới</span>
            </Link>
          </>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Dải thống kê phẳng 1 khối (100% dữ liệu thực từ API) */}
      <AdminMetricStrip
        ariaLabel="Thống kê bài kiểm tra trắc nghiệm"
        items={[
          {
            label: "Tổng bài kiểm tra",
            value: loading ? "—" : stats.total,
            subtext: "Toàn bộ đề kiểm tra trên hệ thống",
            tone: "blue",
          },
          {
            label: "Đã xuất bản",
            value: loading ? "—" : stats.published,
            subtext: "Đang mở cho học viên làm bài",
            tone: "emerald",
          },
          {
            label: "Đang là bản nháp",
            value: loading ? "—" : stats.draft,
            subtext: "Đang biên soạn, chưa công khai",
            tone: "amber",
          },
          {
            label: "Tổng lượt làm bài",
            value: loading ? "—" : stats.totalAttempts,
            subtext: "Tổng lượt nộp bài của học viên",
            tone: "slate",
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="font-heading text-[18px] font-semibold leading-snug text-slate-900">
              Danh sách bài kiểm tra
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Soạn câu hỏi, xem trước giao diện học viên và xuất bản bài kiểm tra cho từng khóa học.
            </p>
          </div>
          <AdminBadge variant="indigo">
            {filteredQuizzes.length.toLocaleString("vi-VN")} bài kiểm tra
          </AdminBadge>
        </div>

        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <AdminSearchInput
            className="flex-1 sm:min-w-[220px]"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo tên bài kiểm tra..."
          />
          <AdminSelect
            aria-label="Lọc theo khóa học"
            className="sm:w-52"
            value={courseFilter}
            onChange={(e) => {
              setCourseFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả khóa học</option>
            {courses.map((c) => (
              <option key={c.courseId} value={c.courseId}>
                {c.title}
              </option>
            ))}
          </AdminSelect>
          <AdminSelect
            aria-label="Lọc theo trạng thái"
            className="sm:w-44"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Published">Đã xuất bản</option>
            <option value="Draft">Bản nháp</option>
            <option value="Archived">Lưu trữ</option>
          </AdminSelect>
          <AdminSelect
            aria-label="Lọc theo thời gian tạo"
            className="sm:w-44"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value as "" | "today" | "7d" | "30d");
              setPage(1);
            }}
          >
            <option value="">Tất cả thời gian</option>
            <option value="today">Hôm nay</option>
            <option value="7d">7 ngày gần đây</option>
            <option value="30d">30 ngày gần đây</option>
          </AdminSelect>
          {hasActiveFilters && (
            <AdminButton type="button" variant="secondary" size="md" onClick={handleClearFilters}>
              Đặt lại
            </AdminButton>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
            <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
              <tr>
                <th className="min-w-[240px] px-5 py-3">Tên bài kiểm tra</th>
                <th className="min-w-[160px] px-4 py-3">Khóa học</th>
                <th className="min-w-[140px] px-4 py-3">Bài học liên quan</th>
                <th className="whitespace-nowrap px-4 py-3 text-center">Số câu hỏi</th>
                <th className="whitespace-nowrap px-4 py-3 text-center">Thời lượng</th>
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
                      <div className="h-4 w-48 rounded bg-slate-200/80" />
                      <div className="mt-1.5 h-3 w-32 rounded bg-slate-200/60" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-32 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="h-4 w-28 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-4 w-12 rounded bg-slate-200/70" />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="mx-auto h-4 w-16 rounded bg-slate-200/70" />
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
              ) : filteredQuizzes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="font-heading text-sm font-semibold text-slate-800">
                      {hasActiveFilters
                        ? "Không tìm thấy bài kiểm tra nào phù hợp"
                        : "Chưa có bài kiểm tra trắc nghiệm nào"}
                    </p>
                    <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
                      {hasActiveFilters
                        ? "Thử thay đổi bộ lọc hoặc nhấn Đặt lại để xem toàn bộ danh sách bài kiểm tra."
                        : "Khởi tạo bài kiểm tra mới theo 3 bước: nhập thông tin đề thi, chọn các câu hỏi chính thức đã duyệt từ ngân hàng và xuất bản cho học viên."}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {hasActiveFilters && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleClearFilters}
                        >
                          Đặt lại bộ lọc
                        </AdminButton>
                      )}
                      <Link
                        href="/admin/quizzes/new"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-800"
                      >
                        <IconPlus className="h-4 w-4" />
                        <span>Tạo bài kiểm tra mới</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedQuizzes.map((quiz) => {
                  const badge = getQuizStatusBadge(quiz.status);
                  const hasAttempts = quiz.attemptCount > 0;
                  const canPublish = quiz.questionCount > 0;

                  return (
                    <tr key={quiz.quizId} className="transition-colors hover:bg-blue-50/40">
                      <td className="max-w-[320px] px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenDetail(quiz.quizId)}
                          className="text-left"
                        >
                          <p className="line-clamp-1 text-sm font-semibold text-slate-900 transition hover:text-blue-700">
                            {quiz.title}
                          </p>
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-mono text-slate-400">#{quiz.quizId}</span>
                          <span>·</span>
                          <span>Đạt ≥ {quiz.passScore}%</span>
                          <span>·</span>
                          <span>{quiz.attemptCount} lượt nộp</span>
                          {quiz.isRequiredForCertificate && (
                            <AdminBadge variant="indigo">Bắt buộc CC</AdminBadge>
                          )}
                        </div>
                      </td>

                      <td className="max-w-[200px] px-4 py-3.5">
                        <p className="line-clamp-2 font-medium text-slate-800" title={quiz.courseTitle}>
                          {quiz.courseTitle}
                        </p>
                      </td>

                      <td className="max-w-[180px] px-4 py-3.5">
                        {quiz.lessonTitle ? (
                          <p className="line-clamp-2 text-slate-700" title={quiz.lessonTitle}>
                            {quiz.lessonTitle}
                          </p>
                        ) : (
                          <span className="italic text-slate-400">Toàn khóa học</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center tabular-nums">
                        {quiz.questionCount === 0 ? (
                          <AdminBadge variant="rose">0 câu</AdminBadge>
                        ) : (
                          <div>
                            <span className="font-bold text-blue-700">{quiz.questionCount} câu</span>
                            <p className="text-[11px] text-slate-400">{quiz.totalScore} điểm</p>
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-700 tabular-nums">
                        {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <AdminBadge variant={badge.variant} dot className="whitespace-nowrap">
                          {badge.label}
                        </AdminBadge>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 tabular-nums">
                        {formatDateTime(quiz.createdAt)}
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <AdminRowActionMenu
                          ariaLabel={`Thao tác với bài kiểm tra ${quiz.title}`}
                          disabled={busyId === quiz.quizId}
                          widthClass="w-56"
                        >
                          {(close) => (
                            <div className="space-y-0.5 text-left text-xs">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void handleOpenDetail(quiz.quizId);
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
                                  void handleOpenPreview(quiz.quizId);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                              >
                                <span>Xem trước (Học viên)</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void openEditQuizModal(quiz);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <span>Chỉnh sửa thông tin</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void openQuestionComposer(quiz.quizId);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                              >
                                <span>Soạn câu hỏi ({quiz.questionCount})</span>
                              </button>

                              <div className="my-1 border-t border-slate-100" />

                              {quiz.status !== "Published" ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={!canPublish}
                                  title={
                                    !canPublish
                                      ? "Bài kiểm tra cần ít nhất 1 câu hỏi đã duyệt trước khi xuất bản."
                                      : undefined
                                  }
                                  onClick={() => {
                                    close();
                                    void handleChangeStatus(quiz, "Published");
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-transparent"
                                >
                                  <span>Xuất bản bài kiểm tra</span>
                                  {!canPublish && (
                                    <span className="text-[10px] font-normal">Chưa có câu</span>
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    void handleChangeStatus(quiz, "Draft");
                                  }}
                                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-medium text-amber-700 transition hover:bg-amber-50"
                                >
                                  <span>Chuyển về bản nháp</span>
                                </button>
                              )}

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  setDeleteTarget(quiz);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50"
                              >
                                <span>
                                  {hasAttempts ? "Chuyển sang Lưu trữ" : "Xóa bài kiểm tra"}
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
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredQuizzes.length}
          itemLabel="bài kiểm tra"
          onPageChange={setPage}
        />
      </section>

      {/* Modal: Xem chi tiết bài kiểm tra */}
      <AdminModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailQuiz ? detailQuiz.title : "Chi tiết bài kiểm tra"}
        subtitle={
          detailQuiz
            ? `${detailQuiz.courseTitle}${detailQuiz.lessonTitle ? ` · ${detailQuiz.lessonTitle}` : ""}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          detailQuiz ? (
            <>
              <AdminButton type="button" variant="secondary" onClick={() => setDetailOpen(false)}>
                Đóng
              </AdminButton>
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => {
                  const target = detailQuiz;
                  setDetailOpen(false);
                  setPreviewQuiz(target);
                  setPreviewOpen(true);
                }}
              >
                Xem trước giao diện học viên
              </AdminButton>
              <AdminButton
                type="button"
                variant="primary"
                onClick={() => {
                  const id = detailQuiz.quizId;
                  setDetailOpen(false);
                  void openQuestionComposer(id);
                }}
              >
                Soạn câu hỏi ({detailQuiz.questionCount})
              </AdminButton>
            </>
          ) : null
        }
      >
        {loadingDetail || !detailQuiz ? (
          <div className="space-y-3 py-6">
            <div className="h-20 animate-pulse rounded-md bg-slate-100" />
            <div className="h-32 animate-pulse rounded-md bg-slate-100" />
          </div>
        ) : (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <AdminBadge variant={getQuizStatusBadge(detailQuiz.status).variant} dot>
                {getQuizStatusBadge(detailQuiz.status).label}
              </AdminBadge>
              {detailQuiz.isRequiredForCertificate && (
                <AdminBadge variant="indigo">Bắt buộc xét chứng chỉ</AdminBadge>
              )}
              <AdminBadge variant="neutral">
                {detailQuiz.durationMinutes
                  ? `Thời lượng: ${detailQuiz.durationMinutes} phút`
                  : "Không giới hạn thời lượng"}
              </AdminBadge>
              <AdminBadge variant="emerald">Điểm đạt ≥ {detailQuiz.passScore}%</AdminBadge>
              <AdminBadge variant="neutral">{detailQuiz.attemptCount} lượt làm bài</AdminBadge>
            </div>

            {detailQuiz.description && (
              <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700">
                {detailQuiz.description}
              </p>
            )}

            <div className="space-y-2.5">
              <p className="font-bold text-slate-900">
                Danh sách câu hỏi ({detailQuiz.questions.length} câu · Tổng {detailQuiz.totalScore}{" "}
                điểm)
              </p>
              {detailQuiz.questions.length === 0 ? (
                <p className="rounded-md border border-dashed border-slate-300 py-8 text-center text-slate-500">
                  Chưa có câu hỏi nào trong bài kiểm tra này.
                </p>
              ) : (
                detailQuiz.questions.map((q, idx) => (
                  <div
                    key={q.questionId}
                    className="rounded-md border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
                          Câu {idx + 1}
                        </span>
                        <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                        <AdminBadge variant={q.sourceType === "AI" ? "violet" : "sky"}>
                          {q.sourceType === "AI" ? "AI" : "Manual"}
                        </AdminBadge>
                      </div>
                      <span className="font-semibold text-slate-600">{q.score} điểm</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">{q.content}</p>
                    <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => {
                        const isCorrect = q.correctAnswer === key;
                        return (
                          <div
                            key={key}
                            className={`rounded-lg border px-2.5 py-1.5 ${
                              isCorrect
                                ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                                : "border-slate-200 bg-slate-50 text-slate-700"
                            }`}
                          >
                            <span className="mr-1 font-bold">{key}.</span>
                            {q.options[key]}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </AdminModal>

      {/* Modal: Xem trước giao diện học viên */}
      <QuizPreviewModal
        open={previewOpen}
        quiz={previewQuiz}
        loading={loadingPreview}
        onClose={() => setPreviewOpen(false)}
      />

      {/* Modal: Chỉnh sửa thông tin bài kiểm tra */}
      <AdminModal
        open={quizModalOpen}
        onClose={() => {
          if (!savingQuiz) setQuizModalOpen(false);
        }}
        title={`Chỉnh sửa bài kiểm tra #${editingQuizId ?? ""}`}
        subtitle="Cập nhật thông tin cấu hình của bài kiểm tra (dữ liệu snapshot các lượt thi trước đây vẫn được bảo toàn)."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveQuiz} className="space-y-4">
          {quizFormError && <AlertMessage variant="error" message={quizFormError} />}

          {editingQuizAttemptCount > 0 && (
            <AlertMessage
              variant="info"
              message={`Bài kiểm tra đã có ${editingQuizAttemptCount} lượt nộp của học viên. Các lượt thi cũ vẫn giữ nguyên snapshot điểm đạt và cấu hình tại thời điểm làm bài.`}
            />
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Khóa học *
              </label>
              <AdminSelect
                required
                value={quizForm.courseId}
                onChange={(e) => void handleQuizFormCourseChange(e.target.value)}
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
                Bài học liên quan (tùy chọn)
              </label>
              <AdminSelect
                value={quizForm.lessonId}
                onChange={(e) => setQuizForm((p) => ({ ...p, lessonId: e.target.value }))}
                disabled={!quizForm.courseId}
              >
                <option value="">-- Kiểm tra toàn khóa học --</option>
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
              Tên bài kiểm tra *
            </label>
            <AdminInput
              type="text"
              required
              value={quizForm.title}
              onChange={(e) => setQuizForm((p) => ({ ...p, title: e.target.value }))}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Mô tả</label>
            <textarea
              rows={2}
              value={quizForm.description}
              onChange={(e) => setQuizForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Thời lượng (phút)
              </label>
              <AdminInput
                type="number"
                min={1}
                max={300}
                value={quizForm.durationMinutes}
                onChange={(e) => setQuizForm((p) => ({ ...p, durationMinutes: e.target.value }))}
                placeholder="Trống = không giới hạn"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Điểm đạt (%) *
              </label>
              <AdminInput
                type="number"
                required
                min={0}
                max={100}
                step="0.5"
                value={quizForm.passScore}
                onChange={(e) => setQuizForm((p) => ({ ...p, passScore: e.target.value }))}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Trạng thái
              </label>
              <AdminSelect
                value={quizForm.status}
                onChange={(e) => setQuizForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="Draft">Bản nháp (Draft)</option>
                <option value="Published">Xuất bản (Published)</option>
                <option value="Archived">Lưu trữ (Archived)</option>
              </AdminSelect>
            </div>
          </div>

          <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={quizForm.isRequiredForCertificate}
                onChange={(e) =>
                  setQuizForm((p) => ({ ...p, isRequiredForCertificate: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Bắt buộc đạt bài kiểm tra này để xét cấp chứng chỉ</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={quizForm.showAnswersAfterSubmit}
                onChange={(e) =>
                  setQuizForm((p) => ({ ...p, showAnswersAfterSubmit: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Hiển thị đáp án đúng &amp; giải thích từ English Lab AI sau khi nộp bài</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingQuiz}
              onClick={() => setQuizModalOpen(false)}
            >
              Hủy
            </AdminButton>
            <AdminButton type="submit" variant="primary" loading={savingQuiz}>
              Lưu thay đổi
            </AdminButton>
          </div>
        </form>
      </AdminModal>

      {/* Modal: Question Picker & Quiz Composer */}
      <AdminModal
        open={composerQuiz !== null}
        onClose={() => {
          if (!savingComposer) setComposerQuiz(null);
        }}
        title={composerQuiz ? `Soạn câu hỏi: ${composerQuiz.title}` : ""}
        subtitle="Chỉ các câu hỏi chính thức đã duyệt (Active) trong bảng Questions mới xuất hiện để ghép vào đề thi."
        maxWidthClass="max-w-6xl"
        footer={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              disabled={savingComposer}
              onClick={() => setComposerQuiz(null)}
            >
              Đóng
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              loading={savingComposer}
              onClick={() => void handleSaveComposer()}
            >
              Lưu danh sách câu hỏi ({assignedQuestions.length})
            </AdminButton>
          </>
        }
      >
        {composerQuiz && (
          <div className="space-y-4">
            {composerError && <AlertMessage variant="error" message={composerError} />}

            {composerQuiz.attemptCount > 0 && (
              <AlertMessage
                variant="warning"
                message={`Lưu ý: Bài kiểm tra đã có ${composerQuiz.attemptCount} lượt làm bài của học viên. Thay đổi câu hỏi chỉ áp dụng cho các lượt làm bài mới, không ảnh hưởng snapshot lịch sử.`}
              />
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Left: Question Bank */}
              <div className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Ngân hàng câu hỏi chính thức ({filteredBankQuestions.length})
                </h3>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <AdminSearchInput
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    placeholder="Tìm câu hỏi..."
                  />
                  <AdminSelect
                    value={bankTopicFilter}
                    onChange={(e) => setBankTopicFilter(e.target.value)}
                    aria-label="Lọc chủ đề câu hỏi"
                  >
                    <option value="">Tất cả chủ đề</option>
                    {topicOptions.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={bankCourseOnly}
                    onChange={(e) => setBankCourseOnly(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>
                    Chỉ lọc câu hỏi gắn với khóa học &ldquo;{composerQuiz.courseTitle}&rdquo;
                  </span>
                </label>

                <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {filteredBankQuestions.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">
                      Không tìm thấy câu hỏi Active phù hợp.
                    </p>
                  ) : (
                    filteredBankQuestions.map((q) => {
                      const alreadyAdded = assignedIdSet.has(q.questionId);
                      return (
                        <div
                          key={q.questionId}
                          className="flex items-start justify-between gap-2.5 rounded-md border border-slate-200 bg-white p-3 transition hover:border-slate-300"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-mono font-bold text-slate-500">
                                #{q.questionId}
                              </span>
                              <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                              <AdminBadge variant="neutral">Đáp án: {q.correctAnswer}</AdminBadge>
                              {q.sourceType === "AI" && <AdminBadge variant="violet">AI</AdminBadge>}
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-800">
                              {q.content}
                            </p>
                          </div>

                          <AdminButton
                            type="button"
                            variant={alreadyAdded ? "secondary" : "primary"}
                            size="xs"
                            disabled={alreadyAdded}
                            onClick={() => addQuestionToAssigned(q)}
                            className="shrink-0"
                          >
                            {alreadyAdded ? (
                              <>
                                <IconCheck className="h-3 w-3 text-emerald-600" />
                                <span>Đã thêm</span>
                              </>
                            ) : (
                              "+ Thêm"
                            )}
                          </AdminButton>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Assigned Questions */}
              <div className="flex flex-col rounded-lg border border-blue-200 bg-blue-50/30 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Câu hỏi trong đề thi ({assignedQuestions.length})
                  </h3>
                  <AdminBadge variant="indigo">
                    Tổng điểm: {totalComposerScore.toFixed(2)}
                  </AdminBadge>
                </div>

                <div className="mt-3 max-h-[470px] space-y-2 overflow-y-auto pr-1">
                  {assignedQuestions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-blue-200 bg-white/70 px-4 py-12 text-center text-xs text-slate-500">
                      <p className="font-semibold text-slate-700">Chưa có câu hỏi nào trong đề</p>
                      <p className="mt-1">
                        Chọn câu hỏi từ Ngân hàng bên trái và bấm &ldquo;+ Thêm&rdquo; để ghép đề.
                      </p>
                    </div>
                  ) : (
                    assignedQuestions.map((item, idx) => (
                      <div
                        key={item.questionId}
                        className="rounded-md border border-slate-200 bg-white p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded-md bg-blue-700 px-1.5 py-0.5 font-bold text-white">
                                Câu {idx + 1}
                              </span>
                              <span className="font-mono text-slate-500">#{item.questionId}</span>
                              <AdminBadge variant="neutral">{item.topic}</AdminBadge>
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs font-medium text-slate-800">
                              {item.content}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              disabled={idx === 0}
                              onClick={() => moveAssignedQuestion(idx, -1)}
                              title="Di chuyển lên"
                              className="px-2"
                            >
                              ↑
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="secondary"
                              size="xs"
                              disabled={idx === assignedQuestions.length - 1}
                              onClick={() => moveAssignedQuestion(idx, 1)}
                              title="Di chuyển xuống"
                              className="px-2"
                            >
                              ↓
                            </AdminButton>
                            <AdminButton
                              type="button"
                              variant="dangerSoft"
                              size="xs"
                              onClick={() => removeAssignedQuestion(item.questionId)}
                            >
                              Gỡ
                            </AdminButton>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2 text-xs">
                          <span className="text-slate-500">Điểm câu này:</span>
                          <input
                            type="number"
                            min={0.25}
                            max={100}
                            step={0.25}
                            value={item.score}
                            onChange={(e) =>
                              updateAssignedScore(item.questionId, Number(e.target.value))
                            }
                            className="h-7 w-20 rounded-lg border border-slate-200 px-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </AdminModal>

      {/* Delete / Archive Confirmation Dialog */}
      <AdminConfirmDialog
        open={deleteTarget !== null}
        variant="danger"
        loading={busyId !== null}
        title={
          deleteTarget
            ? deleteTarget.attemptCount > 0
              ? `Chuyển bài kiểm tra "${deleteTarget.title}" sang Lưu trữ?`
              : `Xóa bài kiểm tra "${deleteTarget.title}"?`
            : ""
        }
        description={
          deleteTarget && deleteTarget.attemptCount > 0
            ? `Bài kiểm tra đã có ${deleteTarget.attemptCount} lượt nộp của học viên. Để bảo toàn dữ liệu lịch sử kiểm tra, hệ thống sẽ chuyển sang trạng thái Lưu trữ (Archived) thay vì xóa cứng.`
            : "Nếu chưa có lượt làm bài nào, bài kiểm tra sẽ bị xóa vĩnh viễn khỏi hệ thống."
        }
        confirmLabel={
          deleteTarget && deleteTarget.attemptCount > 0 ? "Chuyển sang Lưu trữ" : "Xóa bài kiểm tra"
        }
        onCancel={() => {
          if (busyId === null) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDeleteQuiz()}
      />
    </div>
  );
}
