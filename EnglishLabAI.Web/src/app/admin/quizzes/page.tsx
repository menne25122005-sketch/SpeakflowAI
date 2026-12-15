"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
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
  AdminQuizCourseSummaryItem,
  AdminQuizDetailResponse,
  AdminQuizLessonSummaryItem,
  AdminQuizListItemResponse,
  AdminQuizOverviewResponse,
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
  const router = useRouter();
  const toast = useAdminToast();
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );
  const [activeTab, setActiveTab] = useState<"courses" | "quizzes" | "submissions">("courses");
  const [overview, setOverview] = useState<AdminQuizOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const [courses, setCourses] = useState<AdminCourseListItemResponse[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<AdminQuizListItemResponse[]>([]);
  const [quizzes, setQuizzes] = useState<AdminQuizListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tab 1 (Chiều sâu: Khóa học -> Bài học -> Đề của bài)
  const [courseTabSearch, setCourseTabSearch] = useState("");
  const [courseTabPage, setCourseTabPage] = useState(1);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<number | "course-wide" | null>(null);
  const [lessonTabSearch, setLessonTabSearch] = useState("");
  const [lessonTabPage, setLessonTabPage] = useState(1);
  const [lessonQuizPage, setLessonQuizPage] = useState(1);
  const [fallbackLessonsByCourse, setFallbackLessonsByCourse] = useState<
    Record<number, AdminQuizLessonSummaryItem[]>
  >({});
  const [loadingCourseLessons, setLoadingCourseLessons] = useState(false);

  // Tab 2 (Danh sách đề) filters & pagination
  const [courseFilter, setCourseFilter] = useState("");
  const [lessonFilter, setLessonFilter] = useState("");
  const [filterLessons, setFilterLessons] = useState<AdminLessonItemResponse[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [dateRange, setDateRange] = useState<"" | "today" | "7d" | "30d">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Tab 3 (Bài đã nộp gần nhất) filters & pagination
  const [subSearch, setSubSearch] = useState("");
  const [subCourseFilter, setSubCourseFilter] = useState("");
  const [subResultFilter, setSubResultFilter] = useState("");
  const [subPage, setSubPage] = useState(1);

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

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await quizService.getAdminQuizOverview();
      setOverview(data);
    } catch {
      // Giữ graceful fallback từ danh sách bài kiểm tra nếu backend chưa tải lại endpoint mới
      setOverview(null);
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadOverview]);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const hasApiFilters = Boolean(courseFilter || lessonFilter || statusFilter || search.trim());
      const [filtered, all] = await Promise.all([
        quizService.getAdminQuizzes({
          courseId: courseFilter ? Number(courseFilter) : undefined,
          lessonId: lessonFilter ? Number(lessonFilter) : undefined,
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
  }, [courseFilter, lessonFilter, statusFilter, search]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([loadOverview(), loadQuizzes()]);
  }, [loadOverview, loadQuizzes]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadQuizzes();
    }, search.trim() ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [loadQuizzes, search]);

  // Real statistics from API (overview ưu tiên, fallback allQuizzes)
  const stats = useMemo(() => {
    const total = overview?.totalQuizCount ?? allQuizzes.length;
    const published =
      overview?.publishedQuizCount ?? allQuizzes.filter((q) => q.status === "Published").length;
    const draft = overview?.draftQuizCount ?? allQuizzes.filter((q) => q.status === "Draft").length;
    const submitted =
      overview?.submittedAttemptCount ??
      allQuizzes.reduce((acc, q) => acc + (q.attemptCount || 0), 0);
    const inProgress = overview?.inProgressAttemptCount ?? 0;
    const passed = overview?.passedAttemptCount ?? 0;
    const passRate = submitted > 0 ? Math.round((passed / submitted) * 100) : 0;
    const avgScore = overview?.averageScorePercent ?? 0;
    return {
      approvedQuestions: overview?.approvedQuestionCount ?? null,
      pendingDrafts: overview?.pendingDraftQuestionCount ?? 0,
      total,
      published,
      draft,
      submitted,
      inProgress,
      passed,
      passRate,
      avgScore,
    };
  }, [overview, allQuizzes]);

  // Tab 1: Course breakdown rows (fallback từ courses + allQuizzes nếu overview chưa có)
  const courseRows = useMemo<AdminQuizCourseSummaryItem[]>(() => {
    if (overview?.courses) return overview.courses;
    return courses.map((c) => {
      const cQuizzes = allQuizzes.filter((q) => q.courseId === c.courseId);
      const cachedLessons = fallbackLessonsByCourse[c.courseId] ?? [];
      return {
        courseId: c.courseId,
        courseTitle: c.title,
        courseLevel: c.level,
        courseStatus: c.status,
        lessonCount: c.lessonCount ?? cachedLessons.length,
        approvedQuestionCount: 0,
        pendingDraftQuestionCount: 0,
        publishedQuizCount: cQuizzes.filter((q) => q.status === "Published").length,
        draftQuizCount: cQuizzes.filter((q) => q.status === "Draft").length,
        totalQuizCount: cQuizzes.length,
        submittedAttemptCount: cQuizzes.reduce((acc, q) => acc + (q.attemptCount || 0), 0),
        passedAttemptCount: 0,
        averageScorePercent: null,
        lessons: cachedLessons,
      };
    });
  }, [overview, courses, allQuizzes, fallbackLessonsByCourse]);

  const selectedCourse = useMemo(
    () => (selectedCourseId ? courseRows.find((c) => c.courseId === selectedCourseId) ?? null : null),
    [courseRows, selectedCourseId],
  );

  // Tự tải bài học của khóa nếu overview chưa trả lessons (fallback an toàn)
  useEffect(() => {
    if (!selectedCourseId) return;
    const fromOverview = overview?.courses?.find((c) => c.courseId === selectedCourseId)?.lessons;
    if (fromOverview && fromOverview.length > 0) return;
    if (fallbackLessonsByCourse[selectedCourseId]) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingCourseLessons(true);
      try {
        const content = await courseService.getCourseContent(selectedCourseId);
        if (cancelled) return;
        const mapped: AdminQuizLessonSummaryItem[] = content.sections.flatMap((sec) =>
          sec.lessons.map((les) => {
            const lQuizzes = allQuizzes.filter(
              (q) => q.courseId === selectedCourseId && q.lessonId === les.lessonId,
            );
            return {
              lessonId: les.lessonId,
              lessonTitle: les.title,
              sectionTitle: sec.title,
              sectionSortOrder: sec.sortOrder,
              lessonSortOrder: les.sortOrder,
              approvedQuestionCount: 0,
              pendingDraftQuestionCount: 0,
              publishedQuizCount: lQuizzes.filter((q) => q.status === "Published").length,
              draftQuizCount: lQuizzes.filter((q) => q.status === "Draft").length,
              totalQuizCount: lQuizzes.length,
              submittedAttemptCount: lQuizzes.reduce((acc, q) => acc + (q.attemptCount || 0), 0),
              passedAttemptCount: 0,
              averageScorePercent: null,
            };
          }),
        );
        setFallbackLessonsByCourse((prev) => ({ ...prev, [selectedCourseId]: mapped }));
      } catch {
        // Bỏ qua lỗi tải phụ
      } finally {
        if (!cancelled) setLoadingCourseLessons(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedCourseId, overview, fallbackLessonsByCourse, allQuizzes]);

  const currentCourseLessons = useMemo<AdminQuizLessonSummaryItem[]>(() => {
    if (!selectedCourse) return [];
    if (selectedCourse.lessons && selectedCourse.lessons.length > 0) return selectedCourse.lessons;
    return fallbackLessonsByCourse[selectedCourse.courseId] ?? [];
  }, [selectedCourse, fallbackLessonsByCourse]);

  const filteredCourseLessons = useMemo(() => {
    const kw = lessonTabSearch.trim().toLowerCase();
    if (!kw) return currentCourseLessons;
    return currentCourseLessons.filter(
      (l) =>
        l.lessonTitle.toLowerCase().includes(kw) || l.sectionTitle.toLowerCase().includes(kw),
    );
  }, [currentCourseLessons, lessonTabSearch]);

  const lessonTabTotalPages = Math.max(1, Math.ceil(filteredCourseLessons.length / PAGE_SIZE));
  const safeLessonTabPage = Math.min(lessonTabPage, lessonTabTotalPages);
  const pagedCourseLessons = useMemo(() => {
    const start = (safeLessonTabPage - 1) * PAGE_SIZE;
    return filteredCourseLessons.slice(start, start + PAGE_SIZE);
  }, [filteredCourseLessons, safeLessonTabPage]);

  const courseWideQuizzes = useMemo(() => {
    if (!selectedCourseId) return [];
    return allQuizzes.filter((q) => q.courseId === selectedCourseId && q.lessonId === null);
  }, [allQuizzes, selectedCourseId]);

  const selectedLesson = useMemo(() => {
    if (typeof selectedLessonId !== "number") return null;
    return currentCourseLessons.find((l) => l.lessonId === selectedLessonId) ?? null;
  }, [currentCourseLessons, selectedLessonId]);

  const drilledLessonQuizzes = useMemo(() => {
    if (!selectedCourseId || selectedLessonId === null) return [];
    if (selectedLessonId === "course-wide") {
      return allQuizzes.filter((q) => q.courseId === selectedCourseId && q.lessonId === null);
    }
    return allQuizzes.filter(
      (q) => q.courseId === selectedCourseId && q.lessonId === selectedLessonId,
    );
  }, [allQuizzes, selectedCourseId, selectedLessonId]);

  const lessonQuizTotalPages = Math.max(1, Math.ceil(drilledLessonQuizzes.length / PAGE_SIZE));
  const safeLessonQuizPage = Math.min(lessonQuizPage, lessonQuizTotalPages);
  const pagedLessonQuizzes = useMemo(() => {
    const start = (safeLessonQuizPage - 1) * PAGE_SIZE;
    return drilledLessonQuizzes.slice(start, start + PAGE_SIZE);
  }, [drilledLessonQuizzes, safeLessonQuizPage]);

  // Hỗ trợ phím Esc quay lùi tầng khoan sâu khi không có modal đang mở
  useEffect(() => {
    if (activeTab !== "courses" || selectedCourseId === null) return;
    function handleEscBack(e: globalThis.KeyboardEvent) {
      if (e.isComposing || e.key !== "Escape") return;
      if (detailOpen || previewOpen || quizModalOpen || composerQuiz || deleteTarget) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (selectedLessonId !== null) {
        setSelectedLessonId(null);
        setLessonQuizPage(1);
      } else {
        setSelectedCourseId(null);
        setLessonTabSearch("");
        setLessonTabPage(1);
      }
    }
    window.addEventListener("keydown", handleEscBack);
    return () => window.removeEventListener("keydown", handleEscBack);
  }, [
    activeTab,
    selectedCourseId,
    selectedLessonId,
    detailOpen,
    previewOpen,
    quizModalOpen,
    composerQuiz,
    deleteTarget,
  ]);

  function openCourseLessons(courseId: number) {
    setSelectedCourseId(courseId);
    setSelectedLessonId(null);
    setLessonTabSearch("");
    setLessonTabPage(1);
    setActiveTab("courses");
  }

  function openLessonQuizzes(courseId: number, lessonId: number | "course-wide") {
    setSelectedCourseId(courseId);
    setSelectedLessonId(lessonId);
    setLessonQuizPage(1);
    setActiveTab("courses");
  }

  async function handleTab2CourseFilterChange(nextCourseId: string) {
    setCourseFilter(nextCourseId);
    setLessonFilter("");
    setPage(1);
    if (!nextCourseId) {
      setFilterLessons([]);
      return;
    }
    const loaded = await loadLessonsForCourse(nextCourseId);
    setFilterLessons(loaded);
  }

  const filteredCourseRows = useMemo(() => {
    const kw = courseTabSearch.trim().toLowerCase();
    if (!kw) return courseRows;
    return courseRows.filter(
      (r) =>
        r.courseTitle.toLowerCase().includes(kw) || r.courseLevel.toLowerCase().includes(kw),
    );
  }, [courseRows, courseTabSearch]);

  const courseTabTotalPages = Math.max(1, Math.ceil(filteredCourseRows.length / PAGE_SIZE));
  const safeCourseTabPage = Math.min(courseTabPage, courseTabTotalPages);
  const pagedCourseRows = useMemo(() => {
    const start = (safeCourseTabPage - 1) * PAGE_SIZE;
    return filteredCourseRows.slice(start, start + PAGE_SIZE);
  }, [filteredCourseRows, safeCourseTabPage]);

  // Tab 3: Recent submissions
  const allRecentSubmissions = useMemo(() => overview?.recentSubmissions ?? [], [overview]);
  const filteredSubmissions = useMemo(() => {
    const kw = subSearch.trim().toLowerCase();
    return allRecentSubmissions.filter((item) => {
      if (subCourseFilter && String(item.courseId) !== subCourseFilter) return false;
      if (subResultFilter) {
        if (subResultFilter === "InProgress" && item.status !== "InProgress") return false;
        if (
          (subResultFilter === "Passed" || subResultFilter === "Failed") &&
          item.resultStatus !== subResultFilter
        ) {
          return false;
        }
      }
      if (kw) {
        const hay =
          `${item.studentName} ${item.studentEmail} ${item.quizTitle} ${item.courseTitle}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [allRecentSubmissions, subSearch, subCourseFilter, subResultFilter]);

  const subTotalPages = Math.max(1, Math.ceil(filteredSubmissions.length / PAGE_SIZE));
  const safeSubPage = Math.min(subPage, subTotalPages);
  const pagedSubmissions = useMemo(() => {
    const start = (safeSubPage - 1) * PAGE_SIZE;
    return filteredSubmissions.slice(start, start + PAGE_SIZE);
  }, [filteredSubmissions, safeSubPage]);

  const hasSubFilters = Boolean(subSearch.trim() || subCourseFilter || subResultFilter);

  function openCourseQuizzes(courseId: number, status = "") {
    setCourseFilter(String(courseId));
    setLessonFilter("");
    setStatusFilter(status);
    setSearch("");
    setDateRange("");
    setPage(1);
    setActiveTab("quizzes");
    void loadLessonsForCourse(String(courseId)).then((loaded) => setFilterLessons(loaded));
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing) return;
    const order: Array<"courses" | "quizzes" | "submissions"> = [
      "courses",
      "quizzes",
      "submissions",
    ];
    const currentIdx = order.indexOf(activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(order[(currentIdx + 1) % order.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(order[(currentIdx - 1 + order.length) % order.length]);
    }
  }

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

  const hasActiveFilters = Boolean(
    search.trim() || courseFilter || lessonFilter || statusFilter || dateRange,
  );

  function handleClearFilters() {
    setSearch("");
    setCourseFilter("");
    setLessonFilter("");
    setFilterLessons([]);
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
      await handleRefreshAll();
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
      await handleRefreshAll();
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
      await handleRefreshAll();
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
      await handleRefreshAll();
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
        description="Ngân hàng câu hỏi, đề kiểm tra và kết quả làm bài theo từng khóa học trên toàn hệ thống."
        actions={
          <>
            <AdminButton
              type="button"
              variant="secondary"
              size="md"
              loading={loading || loadingOverview}
              onClick={() => void handleRefreshAll()}
            >
              Làm mới
            </AdminButton>
            <Link
              href="/admin/quizzes/new"
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              <IconPlus className="h-4 w-4" />
              <span>Tạo bài kiểm tra mới</span>
            </Link>
          </>
        }
      />

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Dải thống kê chiều sâu 4 cột phẳng 1 khối (100% dữ liệu thực từ API) */}
      <AdminMetricStrip
        ariaLabel="Tổng quan đánh giá và bài kiểm tra trắc nghiệm"
        items={[
          {
            label: "Câu hỏi đã duyệt",
            value:
              loadingOverview && stats.approvedQuestions === null
                ? "—"
                : (stats.approvedQuestions ?? 0),
            subtext: `${stats.pendingDrafts.toLocaleString("vi-VN")} câu AI chờ duyệt`,
            tone: "blue",
            onClick: () => router.push("/admin/questions"),
          },
          {
            label: "Đề đã xuất bản",
            value: loading && loadingOverview ? "—" : stats.published,
            subtext: `${stats.draft.toLocaleString("vi-VN")} đề bản nháp · Tổng ${stats.total}`,
            tone: "emerald",
            onClick: () => setActiveTab("quizzes"),
          },
          {
            label: "Bài đã nộp",
            value: loading && loadingOverview ? "—" : stats.submitted,
            subtext:
              stats.inProgress > 0
                ? `${stats.inProgress.toLocaleString("vi-VN")} bài đang làm dở`
                : "Tổng lượt hoàn thành nộp bài",
            tone: "amber",
            onClick: () => setActiveTab("submissions"),
          },
          {
            label: "Tỷ lệ đạt & Điểm TB",
            value:
              loadingOverview && !overview
                ? "—"
                : stats.submitted > 0
                  ? `${stats.passRate}%`
                  : "0%",
            subtext:
              stats.submitted > 0
                ? `Điểm TB ${stats.avgScore.toFixed(1)}% · ${stats.passed} lượt đạt`
                : "Chưa có lượt nộp bài",
            tone: "slate",
            onClick: () => setActiveTab("submissions"),
          },
        ]}
      />

      {/* Khối dữ liệu thống nhất với 3 góc nhìn chuyên sâu */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {/* Thanh Segmented Tabs + Chú thích ngữ cảnh */}
        <div className="flex flex-col gap-2.5 border-b border-slate-200/75 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="Chế độ xem bài kiểm tra trắc nghiệm"
              onKeyDown={handleTabKeyDown}
              className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200/80 bg-slate-100/75 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "courses"}
                onClick={() => setActiveTab("courses")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  activeTab === "courses"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Theo khóa học</span>
                <span
                  className={`tabular-nums ${
                    activeTab === "courses" ? "text-blue-700" : "text-slate-400"
                  }`}
                >
                  · {courseRows.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "quizzes"}
                onClick={() => setActiveTab("quizzes")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  activeTab === "quizzes"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Danh sách đề</span>
                <span
                  className={`tabular-nums ${
                    activeTab === "quizzes" ? "text-blue-700" : "text-slate-400"
                  }`}
                >
                  · {allQuizzes.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "submissions"}
                onClick={() => setActiveTab("submissions")}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  activeTab === "submissions"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>Bài đã nộp gần nhất</span>
                <span
                  className={`tabular-nums ${
                    activeTab === "submissions" ? "text-blue-700" : "text-slate-400"
                  }`}
                >
                  · {allRecentSubmissions.length}
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-500">
              {activeTab === "courses"
                ? selectedLessonId !== null
                  ? "Danh sách đề kiểm tra thuộc đúng bài học đang chọn (nhấn Esc để quay lại)."
                  : selectedCourseId !== null
                    ? "Chọn một bài học để xem đề hoặc mở ngân hàng câu hỏi của riêng bài đó (nhấn Esc để quay lại)."
                    : "Bấm vào khóa học để khoan sâu theo từng bài học, câu hỏi và đề kiểm tra."
                : activeTab === "quizzes"
                  ? "Soạn câu hỏi từ ngân hàng chính thức, xem trước và xuất bản đề."
                  : "Hiển thị tối đa 50 lượt làm bài gần nhất của học viên."}
            </p>
          </div>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: KHOAN SÂU 3 TẦNG (KHÓA HỌC -> BÀI HỌC -> ĐỀ CỦA BÀI)       */}
        {/* ================================================================= */}
        {activeTab === "courses" && selectedCourseId === null && (
          <>
            <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
              <AdminSearchInput
                className="w-full sm:max-w-sm"
                value={courseTabSearch}
                onChange={(e) => {
                  setCourseTabSearch(e.target.value);
                  setCourseTabPage(1);
                }}
                onClear={() => {
                  setCourseTabSearch("");
                  setCourseTabPage(1);
                }}
                placeholder="Tìm theo tên hoặc trình độ khóa học..."
                aria-label="Tìm khóa học"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="w-14 whitespace-nowrap px-4 py-3 text-center">STT</th>
                    <th className="min-w-[240px] px-4 py-3">Khóa học</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Câu hỏi đã duyệt</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Đề đã xuất bản</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Bài đã nộp</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Điểm TB</th>
                    <th className="w-[150px] whitespace-nowrap px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loadingOverview && courseRows.length === 0 ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-4 w-5 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-52 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-24 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-12 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-16 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-12 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-12 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="ml-auto h-8 w-28 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : pagedCourseRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          Chưa có khóa học nào phù hợp
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Thử thay đổi từ khóa tìm kiếm hoặc tạo khóa học trước khi biên soạn bài kiểm tra.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    pagedCourseRows.map((row, idx) => {
                      const stt = (safeCourseTabPage - 1) * PAGE_SIZE + idx + 1;
                      const passRate =
                        row.submittedAttemptCount > 0
                          ? Math.round((row.passedAttemptCount / row.submittedAttemptCount) * 100)
                          : null;

                      return (
                        <tr
                          key={row.courseId}
                          onClick={() => openCourseLessons(row.courseId)}
                          className="cursor-pointer transition-colors hover:bg-blue-50/45"
                        >
                          <td className="whitespace-nowrap px-4 py-3.5 text-center font-medium text-slate-500 tabular-nums">
                            {stt}
                          </td>

                          <td className="max-w-[320px] px-4 py-3.5">
                            <p className="font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-700">
                              {row.courseTitle}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {row.courseLevel} · {row.lessonCount} bài học
                            </p>
                          </td>

                          <td
                            className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span className="text-sm font-bold text-slate-900">
                                {row.approvedQuestionCount.toLocaleString("vi-VN")}
                              </span>
                              {row.pendingDraftQuestionCount > 0 && (
                                <Link
                                  href={`/admin/questions?courseId=${row.courseId}&tab=drafts`}
                                  className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-200/80"
                                  title="Mở bản nháp AI chờ duyệt của khóa học này"
                                >
                                  {row.pendingDraftQuestionCount} chờ duyệt
                                </Link>
                              )}
                            </div>
                          </td>

                          <td
                            className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span className="text-sm font-bold text-slate-900">
                                {row.publishedQuizCount.toLocaleString("vi-VN")}
                              </span>
                              {row.draftQuizCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openCourseQuizzes(row.courseId, "Draft")}
                                  className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-200/80"
                                  title="Xem các đề bản nháp của khóa học này"
                                >
                                  {row.draftQuizCount} nháp
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                            <span className="text-sm font-semibold text-slate-900">
                              {row.submittedAttemptCount.toLocaleString("vi-VN")}
                            </span>
                            {passRate !== null && (
                              <p className="text-[11px] text-emerald-700">{passRate}% đạt</p>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                            {row.averageScorePercent !== null ? (
                              <span className="font-semibold text-slate-800">
                                {row.averageScorePercent.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td
                            className="whitespace-nowrap px-5 py-3.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openCourseLessons(row.courseId)}
                              className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-3 text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Xem bài học ({row.lessonCount})
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safeCourseTabPage}
              totalPages={courseTabTotalPages}
              totalItems={filteredCourseRows.length}
              itemLabel="khóa học"
              onPageChange={setCourseTabPage}
            />
          </>
        )}

        {/* CẤP 2: DANH SÁCH BÀI HỌC TRONG KHÓA ĐANG CHỌN */}
        {activeTab === "courses" && selectedCourseId !== null && selectedLessonId === null && (
          <>
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/35 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
              <nav
                aria-label="Điều hướng phân cấp khóa học và bài học"
                className="flex flex-wrap items-center gap-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(null);
                    setLessonTabSearch("");
                    setLessonTabPage(1);
                  }}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Tất cả khóa học
                </button>
                <span aria-hidden="true" className="text-slate-400">
                  ›
                </span>
                <span className="font-heading font-semibold text-slate-900">
                  {selectedCourse?.courseTitle ?? `Khóa học #${selectedCourseId}`}
                </span>
                <span className="text-slate-500 tabular-nums">
                  ({currentCourseLessons.length} bài học)
                </span>
              </nav>

              <AdminSearchInput
                className="w-full sm:w-72"
                value={lessonTabSearch}
                onChange={(e) => {
                  setLessonTabSearch(e.target.value);
                  setLessonTabPage(1);
                }}
                onClear={() => {
                  setLessonTabSearch("");
                  setLessonTabPage(1);
                }}
                placeholder="Tìm tên bài học hoặc chương..."
                aria-label="Tìm bài học trong khóa"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="w-14 whitespace-nowrap px-4 py-3 text-center">STT</th>
                    <th className="min-w-[250px] px-4 py-3">Bài học</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Câu hỏi đã duyệt</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Đề đã xuất bản</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Bài đã nộp</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Điểm TB</th>
                    <th className="w-[176px] whitespace-nowrap px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loadingCourseLessons && currentCourseLessons.length === 0 ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-4 w-5 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-56 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-36 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-10 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-10 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-10 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-10 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="ml-auto h-8 w-32 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : pagedCourseLessons.length === 0 && courseWideQuizzes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          {lessonTabSearch.trim()
                            ? "Không tìm thấy bài học nào phù hợp"
                            : "Khóa học này chưa có bài học nào"}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {lessonTabSearch.trim()
                            ? "Thử nhập từ khóa khác hoặc xóa bộ lọc tìm kiếm."
                            : "Hãy thêm chương và bài học trong Quản lý khóa học trước khi gắn ngân hàng câu hỏi và đề kiểm tra."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    <>
                      {pagedCourseLessons.map((les, idx) => {
                        const stt = (safeLessonTabPage - 1) * PAGE_SIZE + idx + 1;
                        const passRate =
                          les.submittedAttemptCount > 0
                            ? Math.round((les.passedAttemptCount / les.submittedAttemptCount) * 100)
                            : null;

                        return (
                          <tr
                            key={les.lessonId}
                            onClick={() => openLessonQuizzes(selectedCourseId, les.lessonId)}
                            className="cursor-pointer transition-colors hover:bg-blue-50/45"
                          >
                            <td className="whitespace-nowrap px-4 py-3.5 text-center font-medium text-slate-500 tabular-nums">
                              {stt}
                            </td>

                            <td className="max-w-[340px] px-4 py-3.5">
                              <p className="font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-700">
                                {les.lessonTitle}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">{les.sectionTitle}</p>
                            </td>

                            <td
                              className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span className="text-sm font-bold text-slate-900">
                                  {les.approvedQuestionCount.toLocaleString("vi-VN")}
                                </span>
                                {les.pendingDraftQuestionCount > 0 && (
                                  <Link
                                    href={`/admin/questions?courseId=${selectedCourseId}&lessonId=${les.lessonId}&tab=drafts`}
                                    className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-200/80"
                                    title="Xem bản nháp AI chờ duyệt của bài học này"
                                  >
                                    {les.pendingDraftQuestionCount} chờ duyệt
                                  </Link>
                                )}
                              </div>
                            </td>

                            <td
                              className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span className="text-sm font-bold text-slate-900">
                                  {les.publishedQuizCount.toLocaleString("vi-VN")}
                                </span>
                                {les.draftQuizCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openLessonQuizzes(selectedCourseId, les.lessonId)}
                                    className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-200/80"
                                    title="Xem đề bản nháp của bài học này"
                                  >
                                    {les.draftQuizCount} nháp
                                  </button>
                                )}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                              <span className="text-sm font-semibold text-slate-900">
                                {les.submittedAttemptCount.toLocaleString("vi-VN")}
                              </span>
                              {passRate !== null && (
                                <p className="text-[11px] text-emerald-700">{passRate}% đạt</p>
                              )}
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                              {les.averageScorePercent !== null ? (
                                <span className="font-semibold text-slate-800">
                                  {les.averageScorePercent.toFixed(1)}%
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            <td
                              className="whitespace-nowrap px-5 py-3.5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Link
                                  href={`/admin/questions?courseId=${selectedCourseId}&lessonId=${les.lessonId}`}
                                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                >
                                  Ngân hàng
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => openLessonQuizzes(selectedCourseId, les.lessonId)}
                                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                >
                                  Đề ({les.totalQuizCount})
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {courseWideQuizzes.length > 0 && !lessonTabSearch.trim() && (
                        <tr
                          onClick={() => openLessonQuizzes(selectedCourseId, "course-wide")}
                          className="cursor-pointer bg-slate-50/50 transition-colors hover:bg-blue-50/45"
                        >
                          <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-400">
                            —
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900">
                              Đánh giá tổng kết toàn khóa học
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Các đề kiểm tra không gắn riêng một bài học cụ thể
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right text-slate-400">
                            —
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                            <span className="text-sm font-bold text-slate-900">
                              {courseWideQuizzes.filter((q) => q.status === "Published").length}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                            <span className="text-sm font-semibold text-slate-900">
                              {courseWideQuizzes.reduce((acc, q) => acc + (q.attemptCount || 0), 0)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right text-slate-400">
                            —
                          </td>
                          <td
                            className="whitespace-nowrap px-5 py-3.5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openLessonQuizzes(selectedCourseId, "course-wide")}
                              className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Đề ({courseWideQuizzes.length})
                            </button>
                          </td>
                        </tr>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safeLessonTabPage}
              totalPages={lessonTabTotalPages}
              totalItems={filteredCourseLessons.length}
              itemLabel="bài học"
              onPageChange={setLessonTabPage}
            />
          </>
        )}

        {/* CẤP 3: DANH SÁCH ĐỀ KIỂM TRA CỦA CHÍNH BÀI HỌC ĐANG CHỌN */}
        {activeTab === "courses" && selectedCourseId !== null && selectedLessonId !== null && (
          <>
            <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/35 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
              <nav
                aria-label="Điều hướng đến đề kiểm tra của bài học"
                className="flex flex-wrap items-center gap-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourseId(null);
                    setSelectedLessonId(null);
                  }}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Tất cả khóa học
                </button>
                <span aria-hidden="true" className="text-slate-400">
                  ›
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLessonId(null);
                    setLessonQuizPage(1);
                  }}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white/90 px-2.5 font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  {selectedCourse?.courseTitle ?? `Khóa #${selectedCourseId}`}
                </button>
                <span aria-hidden="true" className="text-slate-400">
                  ›
                </span>
                <span className="font-heading font-semibold text-blue-700">
                  {selectedLessonId === "course-wide"
                    ? "Đánh giá tổng kết toàn khóa"
                    : (selectedLesson?.lessonTitle ?? `Bài học #${selectedLessonId}`)}
                </span>
              </nav>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {typeof selectedLessonId === "number" && (
                  <Link
                    href={`/admin/questions?courseId=${selectedCourseId}&lessonId=${selectedLessonId}`}
                    className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/90 px-3 text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    Ngân hàng bài này
                  </Link>
                )}
                <Link
                  href={
                    typeof selectedLessonId === "number"
                      ? `/admin/quizzes/new?courseId=${selectedCourseId}&lessonId=${selectedLessonId}`
                      : `/admin/quizzes/new?courseId=${selectedCourseId}`
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>Tạo đề cho bài này</span>
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="w-14 whitespace-nowrap px-4 py-3 text-center">STT</th>
                    <th className="min-w-[260px] px-4 py-3">Tên bài kiểm tra</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Số câu hỏi</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Thời lượng</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Lượt nộp</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Trạng thái</th>
                    <th className="whitespace-nowrap px-4 py-3">Ngày tạo</th>
                    <th className="w-20 whitespace-nowrap px-4 py-3 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {pagedLessonQuizzes.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          Bài học này chưa có đề kiểm tra nào
                        </p>
                        <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
                          Tạo đề kiểm tra mới gắn trực tiếp vào bài học này và chọn câu hỏi đã duyệt từ ngân hàng câu hỏi.
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                          {typeof selectedLessonId === "number" && (
                            <Link
                              href={`/admin/questions?courseId=${selectedCourseId}&lessonId=${selectedLessonId}`}
                              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              Mở ngân hàng câu hỏi bài này
                            </Link>
                          )}
                          <Link
                            href={
                              typeof selectedLessonId === "number"
                                ? `/admin/quizzes/new?courseId=${selectedCourseId}&lessonId=${selectedLessonId}`
                                : `/admin/quizzes/new?courseId=${selectedCourseId}`
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-800"
                          >
                            <IconPlus className="h-4 w-4" />
                            <span>Tạo đề cho bài này</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    pagedLessonQuizzes.map((quiz, idx) => {
                      const stt = (safeLessonQuizPage - 1) * PAGE_SIZE + idx + 1;
                      const badge = getQuizStatusBadge(quiz.status);
                      const hasAttempts = quiz.attemptCount > 0;
                      const canPublish = quiz.questionCount > 0;

                      return (
                        <tr key={quiz.quizId} className="transition-colors hover:bg-blue-50/40">
                          <td className="whitespace-nowrap px-4 py-3.5 text-center font-medium text-slate-500 tabular-nums">
                            {stt}
                          </td>
                          <td className="max-w-[340px] px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenDetail(quiz.quizId)}
                              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              <p className="font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-700">
                                {quiz.title}
                              </p>
                            </button>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              <span>Đạt ≥ {quiz.passScore}%</span>
                              {quiz.isRequiredForCertificate && (
                                <AdminBadge variant="indigo">Bắt buộc CC</AdminBadge>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-center tabular-nums">
                            {quiz.questionCount === 0 ? (
                              <AdminBadge variant="rose">0 câu</AdminBadge>
                            ) : (
                              <div>
                                <span className="font-bold text-blue-700">
                                  {quiz.questionCount} câu
                                </span>
                                <p className="text-[11px] text-slate-400">{quiz.totalScore} điểm</p>
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-center text-slate-700 tabular-nums">
                            {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-center font-semibold text-slate-800 tabular-nums">
                            {quiz.attemptCount}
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
                                    disabled={hasAttempts}
                                    onClick={() => {
                                      close();
                                      void openQuestionComposer(quiz.quizId);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
                                  >
                                    <span>Soạn câu hỏi ({quiz.questionCount})</span>
                                    {hasAttempts && (
                                      <span className="text-[10px] font-normal">Đã khóa</span>
                                    )}
                                  </button>
                                  <div className="my-1 border-t border-slate-200/80" />
                                  {quiz.status !== "Published" ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={!canPublish}
                                      onClick={() => {
                                        close();
                                        void handleChangeStatus(quiz, "Published");
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-400"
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
              page={safeLessonQuizPage}
              totalPages={lessonQuizTotalPages}
              totalItems={drilledLessonQuizzes.length}
              itemLabel="bài kiểm tra"
              onPageChange={setLessonQuizPage}
            />
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 2: DANH SÁCH BÀI KIỂM TRA CHI TIẾT                            */}
        {/* ================================================================= */}
        {activeTab === "quizzes" && (
          <>
            <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
              <AdminSearchInput
                className="flex-1 sm:min-w-[200px]"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo tên bài kiểm tra..."
              />
              <AdminSelect
                aria-label="Lọc theo khóa học"
                className="sm:w-48"
                value={courseFilter}
                onChange={(e) => void handleTab2CourseFilterChange(e.target.value)}
              >
                <option value="">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.title}
                  </option>
                ))}
              </AdminSelect>
              <AdminSelect
                aria-label="Lọc theo bài học"
                className="sm:w-48"
                value={lessonFilter}
                disabled={!courseFilter}
                onChange={(e) => {
                  setLessonFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">
                  {courseFilter ? "Tất cả bài học" : "Chọn khóa để lọc bài"}
                </option>
                {filterLessons.map((les) => (
                  <option key={les.lessonId} value={les.lessonId}>
                    {les.title}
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
          </>
        )}

        {/* ================================================================= */}
        {/* TAB 3: BÀI ĐÃ NỘP GẦN NHẤT                                        */}
        {/* ================================================================= */}
        {activeTab === "submissions" && (
          <>
            <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
              <AdminSearchInput
                className="flex-1 sm:min-w-[220px]"
                value={subSearch}
                onChange={(e) => {
                  setSubSearch(e.target.value);
                  setSubPage(1);
                }}
                onClear={() => {
                  setSubSearch("");
                  setSubPage(1);
                }}
                placeholder="Tìm tên/email học viên, tên bài kiểm tra..."
                aria-label="Tìm lượt làm bài"
              />
              <AdminSelect
                aria-label="Lọc bài nộp theo khóa học"
                className="sm:w-52"
                value={subCourseFilter}
                onChange={(e) => {
                  setSubCourseFilter(e.target.value);
                  setSubPage(1);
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
                aria-label="Lọc theo kết quả làm bài"
                className="sm:w-44"
                value={subResultFilter}
                onChange={(e) => {
                  setSubResultFilter(e.target.value);
                  setSubPage(1);
                }}
              >
                <option value="">Tất cả kết quả</option>
                <option value="Passed">Đạt</option>
                <option value="Failed">Chưa đạt</option>
                <option value="InProgress">Đang làm</option>
              </AdminSelect>
              {hasSubFilters && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setSubSearch("");
                    setSubCourseFilter("");
                    setSubResultFilter("");
                    setSubPage(1);
                  }}
                >
                  Đặt lại
                </AdminButton>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">
                  <tr>
                    <th className="w-14 whitespace-nowrap px-4 py-3 text-center">STT</th>
                    <th className="min-w-[180px] px-4 py-3">Học viên</th>
                    <th className="min-w-[230px] px-4 py-3">Bài kiểm tra & Khóa học</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Điểm số</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Kết quả</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 bg-white/35">
                  {loadingOverview && allRecentSubmissions.length === 0 ? (
                    Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        <td className="px-4 py-3.5 text-center">
                          <div className="mx-auto h-4 w-5 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-36 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-44 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="h-4 w-48 rounded bg-slate-200/80" />
                          <div className="mt-1.5 h-3 w-36 rounded bg-slate-200/60" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto h-4 w-16 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="mx-auto h-5 w-16 rounded bg-slate-200/70" />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="ml-auto h-4 w-24 rounded bg-slate-200/70" />
                        </td>
                      </tr>
                    ))
                  ) : pagedSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          {hasSubFilters
                            ? "Không tìm thấy lượt làm bài nào phù hợp"
                            : "Chưa có bài kiểm tra nào được học viên nộp"}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          {hasSubFilters
                            ? "Thử thay đổi bộ lọc khóa học, kết quả hoặc từ khóa tìm kiếm."
                            : "Khi học viên làm và nộp bài kiểm tra trắc nghiệm, lịch sử điểm số sẽ hiển thị tại đây."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    pagedSubmissions.map((item, idx) => {
                      const stt = (safeSubPage - 1) * PAGE_SIZE + idx + 1;
                      const isInProgress = item.status === "InProgress";
                      const isPassed = item.resultStatus === "Passed";

                      return (
                        <tr key={item.attemptId} className="transition-colors hover:bg-blue-50/40">
                          <td className="whitespace-nowrap px-4 py-3.5 text-center font-medium text-slate-500 tabular-nums">
                            {stt}
                          </td>

                          <td className="px-4 py-3.5">
                            <Link
                              href={`/admin/users/${item.userId}`}
                              className="font-semibold text-slate-900 transition-colors hover:text-blue-700"
                            >
                              {item.studentName}
                            </Link>
                            <p className="text-[11px] text-slate-500">{item.studentEmail}</p>
                          </td>

                          <td className="max-w-[300px] px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenDetail(item.quizId)}
                              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              <p className="font-semibold leading-snug text-slate-900 transition-colors hover:text-blue-700">
                                {item.quizTitle}
                              </p>
                            </button>
                            <p className="mt-0.5 text-[11px] text-slate-500">{item.courseTitle}</p>
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums">
                            {isInProgress ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <div>
                                <span className="text-sm font-bold text-slate-900">
                                  {item.scorePercent.toFixed(1)}%
                                </span>
                                <p className="text-[11px] text-slate-500">
                                  {item.totalScore}/{item.maxScore} điểm · Đạt ≥ {item.passScore}%
                                </p>
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-center">
                            {isInProgress ? (
                              <AdminBadge variant="amber" dot>
                                Đang làm
                              </AdminBadge>
                            ) : isPassed ? (
                              <AdminBadge variant="emerald" dot>
                                Đạt
                              </AdminBadge>
                            ) : (
                              <AdminBadge variant="rose" dot>
                                Chưa đạt
                              </AdminBadge>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-5 py-3.5 text-right text-slate-600 tabular-nums">
                            {formatDateTime(item.submittedAt ?? item.startedAt)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={safeSubPage}
              totalPages={subTotalPages}
              totalItems={filteredSubmissions.length}
              itemLabel="lượt làm bài"
              onPageChange={setSubPage}
            />
          </>
        )}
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
