"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminInput,
  AdminMetricStrip,
  AdminModal,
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
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import {
  ASSESSMENT_TYPE_OPTIONS,
  RESULT_DISPLAY_POLICY_OPTIONS,
  SESSION_STATE_OPTIONS,
  datetimeLocalToIsoUtc,
  getAssessmentTypeMeta,
  getSessionStateMeta,
  isoToDatetimeLocalValue,
} from "@/lib/examSession";
import { formatDateTime, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminExamSessionsKpiResponse,
  AdminLessonItemResponse,
  AdminQuizDetailResponse,
  AdminQuizListItemResponse,
  ExamAssessmentType,
  ExamResultDisplayPolicy,
  QuestionItemResponse,
} from "@/types";

interface ExamSessionFormState {
  courseId: string;
  lessonId: string;
  title: string;
  description: string;
  assessmentType: ExamAssessmentType;
  openAtLocal: string;
  closeAtLocal: string;
  durationMinutes: string;
  passScore: string;
  maxAttempts: string;
  shuffleQuestions: boolean;
  isRequiredForCertificate: boolean;
  resultDisplayPolicy: ExamResultDisplayPolicy;
  status: "Draft" | "Published" | "Archived";
}

const EMPTY_FORM: ExamSessionFormState = {
  courseId: "",
  lessonId: "",
  title: "",
  description: "",
  assessmentType: "Practice",
  openAtLocal: "",
  closeAtLocal: "",
  durationMinutes: "20",
  passScore: "70",
  maxAttempts: "0",
  shuffleQuestions: false,
  isRequiredForCertificate: true,
  resultDisplayPolicy: "FullWithAI",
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

const PAGE_SIZE = 10;

export default function AdminQuizzesPage() {
  const toast = useAdminToast();
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );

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

  // Unified Exam Session Config & Question Composer Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<"config" | "questions">("config");
  const [editingQuizId, setEditingQuizId] = useState<number | null>(null);
  const [editingDetail, setEditingDetail] = useState<AdminQuizDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [form, setForm] = useState<ExamSessionFormState>(EMPTY_FORM);
  const [modalLessons, setModalLessons] = useState<AdminLessonItemResponse[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Composer state inside Modal Tab 2
  const [composerMode, setComposerMode] = useState<"manual" | "autopick">("manual");
  const [bankQuestions, setBankQuestions] = useState<QuestionItemResponse[]>([]);
  const [loadingBank, setLoadingBank] = useState(false);
  const [assignedQuestions, setAssignedQuestions] = useState<AssignedQuestionDraft[]>([]);
  const [bankSearch, setBankSearch] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState("");
  const [bankCourseOnly, setBankCourseOnly] = useState(false);
  const [savingQuestions, setSavingQuestions] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Auto-pick matrix state
  const [matrixVocab, setMatrixVocab] = useState("5");
  const [matrixGrammar, setMatrixGrammar] = useState("5");
  const [matrixReading, setMatrixReading] = useState("5");
  const [matrixCourseOnly, setMatrixCourseOnly] = useState(false);
  const [matrixReplace, setMatrixReplace] = useState(true);
  const [autoPicking, setAutoPicking] = useState(false);

  // Busy row & Confirm dialogs
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminQuizListItemResponse | null>(null);

  const loadLessonsForCourse = useCallback(async (courseIdStr: string) => {
    const cid = Number(courseIdStr);
    if (!cid || Number.isNaN(cid)) {
      setModalLessons([]);
      return;
    }
    try {
      const content = await courseService.getCourseContent(cid);
      setModalLessons(content.sections.flatMap((s) => s.lessons));
    } catch {
      setModalLessons([]);
    }
  }, []);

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

  const loadApprovedBankQuestions = useCallback(async () => {
    setLoadingBank(true);
    try {
      const list = await quizService.getAdminQuestions({ status: "Active" });
      setBankQuestions(list);
    } catch {
      setBankQuestions([]);
    } finally {
      setLoadingBank(false);
    }
  }, []);

  function populateModalFromDetail(detail: AdminQuizDetailResponse) {
    setEditingQuizId(detail.quizId);
    setEditingDetail(detail);
    setForm({
      courseId: String(detail.courseId),
      lessonId: detail.lessonId ? String(detail.lessonId) : "",
      title: detail.title,
      description: detail.description ?? "",
      assessmentType: detail.assessmentType || "Practice",
      openAtLocal: isoToDatetimeLocalValue(detail.openAt),
      closeAtLocal: isoToDatetimeLocalValue(detail.closeAt),
      durationMinutes: detail.durationMinutes ? String(detail.durationMinutes) : "",
      passScore: String(detail.passScore),
      maxAttempts: String(detail.maxAttempts ?? 0),
      shuffleQuestions: Boolean(detail.shuffleQuestions),
      isRequiredForCertificate: Boolean(detail.isRequiredForCertificate),
      resultDisplayPolicy: detail.resultDisplayPolicy || "FullWithAI",
      status:
        detail.status === "Published" || detail.status === "Archived" ? detail.status : "Draft",
    });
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
    void loadLessonsForCourse(String(detail.courseId));
  }

  function openCreateModal() {
    setEditingQuizId(null);
    setEditingDetail(null);
    setForm({
      ...EMPTY_FORM,
      courseId: courseFilter || (courses[0] ? String(courses[0].courseId) : ""),
    });
    setAssignedQuestions([]);
    setConfigError(null);
    setComposerError(null);
    setModalTab("config");
    setComposerMode("manual");
    setModalOpen(true);
    const initialCourseId = courseFilter || (courses[0] ? String(courses[0].courseId) : "");
    if (initialCourseId) {
      void loadLessonsForCourse(initialCourseId);
    }
  }

  async function openEditModal(quizId: number, initialTab: "config" | "questions" = "config") {
    setModalOpen(true);
    setModalTab(initialTab);
    setConfigError(null);
    setComposerError(null);
    setComposerMode("manual");
    setLoadingDetail(true);
    try {
      const [detail] = await Promise.all([
        quizService.getAdminQuizDetail(quizId),
        loadApprovedBankQuestions(),
      ]);
      populateModalFromDetail(detail);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải chi tiết đợt đánh giá.").message);
      setModalOpen(false);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    if (savingConfig) return;

    const cid = Number(form.courseId);
    if (!cid || Number.isNaN(cid)) {
      setConfigError("Vui lòng chọn khóa học áp dụng.");
      return;
    }
    if (!form.title.trim()) {
      setConfigError("Vui lòng nhập tên đợt đánh giá.");
      return;
    }

    const openIso = datetimeLocalToIsoUtc(form.openAtLocal);
    const closeIso = datetimeLocalToIsoUtc(form.closeAtLocal);
    if (openIso && closeIso && new Date(closeIso).getTime() <= new Date(openIso).getTime()) {
      setConfigError("Thời gian đóng đợt thi phải lớn hơn thời gian mở đợt thi.");
      return;
    }

    const durationVal = form.durationMinutes.trim() ? Number(form.durationMinutes) : null;
    if (durationVal !== null && (Number.isNaN(durationVal) || durationVal < 1 || durationVal > 300)) {
      setConfigError("Thời lượng làm bài phải nằm trong khoảng 1 đến 300 phút.");
      return;
    }

    const passVal = Number(form.passScore);
    if (Number.isNaN(passVal) || passVal < 0 || passVal > 100) {
      setConfigError("Điểm đạt tối thiểu phải nằm trong khoảng 0 đến 100%.");
      return;
    }

    const maxAttVal = Number(form.maxAttempts || "0");
    if (Number.isNaN(maxAttVal) || maxAttVal < 0 || maxAttVal > 100) {
      setConfigError("Giới hạn số lượt thi phải từ 0 (không giới hạn) đến 100.");
      return;
    }

    setSavingConfig(true);
    setConfigError(null);

    try {
      const payload = {
        courseId: cid,
        lessonId: form.lessonId ? Number(form.lessonId) : null,
        title: form.title.trim(),
        description: form.description.trim() || null,
        durationMinutes: durationVal,
        passScore: passVal,
        isRequiredForCertificate: form.isRequiredForCertificate,
        showAnswersAfterSubmit: form.resultDisplayPolicy !== "ScoreOnly",
        status: form.status,
        assessmentType: form.assessmentType,
        openAt: openIso,
        closeAt: closeIso,
        maxAttempts: maxAttVal,
        shuffleQuestions: form.shuffleQuestions,
        resultDisplayPolicy: form.resultDisplayPolicy,
      };

      const saved = editingQuizId
        ? await quizService.updateAdminQuiz(editingQuizId, payload)
        : await quizService.createAdminQuiz(payload);

      populateModalFromDetail(saved);
      toast.success(
        editingQuizId
          ? "Đã cập nhật quy chế đợt đánh giá."
          : "Đã tạo đợt đánh giá mới. Bạn có thể chọn hoặc bốc đề câu hỏi ngay bên tab Dựng đề.",
      );
      if (!editingQuizId) {
        setModalTab("questions");
        void loadApprovedBankQuestions();
      }
      await fetchSessions();
    } catch (err) {
      setConfigError(parseApiError(err, "Không thể lưu quy chế đợt đánh giá.").message);
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleSaveAssignedQuestions() {
    if (!editingQuizId || savingQuestions) return;
    setSavingQuestions(true);
    setComposerError(null);
    try {
      const updated = await quizService.syncAdminQuizQuestions(editingQuizId, {
        questions: assignedQuestions.map((q, idx) => ({
          questionId: q.questionId,
          score: q.score > 0 ? q.score : 1,
          sortOrder: idx + 1,
        })),
      });
      populateModalFromDetail(updated);
      toast.success(`Đã lưu danh sách ${updated.questionCount} câu hỏi cho đợt đánh giá.`);
      await fetchSessions();
    } catch (err) {
      setComposerError(parseApiError(err, "Không thể lưu danh sách câu hỏi.").message);
    } finally {
      setSavingQuestions(false);
    }
  }

  async function handleAutoPickQuestions() {
    if (!editingQuizId || autoPicking) return;
    const vocab = Math.max(0, Number(matrixVocab) || 0);
    const grammar = Math.max(0, Number(matrixGrammar) || 0);
    const reading = Math.max(0, Number(matrixReading) || 0);

    if (vocab + grammar + reading <= 0) {
      setComposerError("Vui lòng nhập ít nhất 1 câu hỏi cần bốc theo chủ đề.");
      return;
    }

    setAutoPicking(true);
    setComposerError(null);
    try {
      const updated = await quizService.autoPickAdminQuizQuestions(editingQuizId, {
        courseId: matrixCourseOnly && editingDetail ? editingDetail.courseId : null,
        vocabularyCount: vocab,
        grammarCount: grammar,
        readingCount: reading,
        replaceExisting: matrixReplace,
      });
      populateModalFromDetail(updated);
      toast.success(`Đã bốc tự động thành công! Đề hiện có ${updated.questionCount} câu hỏi đã duyệt.`);
      await fetchSessions();
    } catch (err) {
      setComposerError(parseApiError(err, "Không thể bốc đề tự động.").message);
    } finally {
      setAutoPicking(false);
    }
  }

  async function handleCloneSession(quizId: number, openModalAfter = false) {
    setBusyId(quizId);
    try {
      const cloned = await quizService.cloneAdminQuiz(quizId);
      toast.success(`Đã nhân bản thành đợt mới: "${cloned.title}" (Bản nháp).`);
      await fetchSessions();
      if (openModalAfter) {
        populateModalFromDetail(cloned);
        setModalTab("config");
        setConfigError(null);
        setComposerError(null);
        void loadApprovedBankQuestions();
      }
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

  const assignedIdSet = useMemo(
    () => new Set(assignedQuestions.map((q) => q.questionId)),
    [assignedQuestions],
  );

  const filteredBankQuestions = useMemo(() => {
    const kw = bankSearch.trim().toLowerCase();
    return bankQuestions.filter((q) => {
      if (bankCourseOnly && editingDetail && q.sourceCourseId !== editingDetail.courseId) {
        return false;
      }
      if (bankTopicFilter && q.topic.toLowerCase() !== bankTopicFilter.toLowerCase()) {
        return false;
      }
      if (kw && !q.content.toLowerCase().includes(kw) && !q.topic.toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    });
  }, [bankQuestions, bankCourseOnly, editingDetail, bankTopicFilter, bankSearch]);

  function toggleBankQuestion(q: QuestionItemResponse) {
    if (editingDetail && editingDetail.attemptCount > 0) return;
    setAssignedQuestions((prev) => {
      if (prev.some((x) => x.questionId === q.questionId)) {
        return prev.filter((x) => x.questionId !== q.questionId);
      }
      return [
        ...prev,
        {
          questionId: q.questionId,
          topic: q.topic,
          content: q.content,
          correctAnswer: q.correctAnswer,
          sourceType: q.sourceType,
          score: 1,
        },
      ];
    });
  }

  const isLockedByAttempts = Boolean(editingDetail && editingDetail.attemptCount > 0);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Quản lý Đợt thi & Đánh giá"
        description="Thiết lập quy chế, lịch mở–đóng, bốc đề từ ngân hàng câu hỏi đã duyệt và theo dõi bảng điểm theo từng đợt thi."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => void fetchSessions()}
            >
              Làm mới
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              onClick={openCreateModal}
            >
              <IconPlus className="h-4 w-4" />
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
              placeholder="Tìm tên đợt thi hoặc khóa học..."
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
                <th className="px-4 py-3">Đợt đánh giá &amp; Khóa học</th>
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
                  <tr
                    key={item.quizId}
                    className="transition-colors hover:bg-white/60"
                  >
                    <td className="px-4 py-3.5 text-center text-xs font-semibold text-slate-600 tabular-nums">
                      {stt}
                    </td>

                    <td className="max-w-[300px] px-4 py-3.5">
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
                        {item.courseTitle}
                        {item.lessonTitle ? ` · ${item.lessonTitle}` : ""}
                      </p>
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
                        {item.maxAttempts > 0 ? `Tối đa ${item.maxAttempts} lượt` : "Không giới hạn lượt"}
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
                          onClick={() => void openEditModal(item.quizId, "config")}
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
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  void openEditModal(item.quizId, "config");
                                }}
                                className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Soạn đề &amp; Quy chế
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  void handleCloneSession(item.quizId, false);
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

      {/* Modal Soạn đề & Quy chế Đợt đánh giá */}
      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingQuizId ? `Cấu hình đợt đánh giá: ${form.title || `#${editingQuizId}`}` : "Tạo đợt đánh giá mới"}
        subtitle="Thiết lập quy chế thi, chính sách hiển thị kết quả và chọn hoặc bốc tự động câu hỏi đã duyệt."
        maxWidthClass="max-w-4xl"
        footer={
          modalTab === "config" ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AdminButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Đóng
              </AdminButton>
              <AdminButton
                type="submit"
                form="exam-session-config-form"
                variant="primary"
                loading={savingConfig}
              >
                {editingQuizId ? "Lưu quy chế" : "Tạo đợt & Sang dựng đề"}
              </AdminButton>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AdminButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Đóng
              </AdminButton>
              {composerMode === "manual" && (
                <AdminButton
                  type="button"
                  variant="primary"
                  disabled={isLockedByAttempts}
                  loading={savingQuestions}
                  onClick={() => void handleSaveAssignedQuestions()}
                >
                  Lưu danh sách câu hỏi ({assignedQuestions.length})
                </AdminButton>
              )}
            </div>
          )
        }
      >
        {loadingDetail ? (
          <div className="space-y-3 py-6">
            <div className="h-10 animate-pulse rounded-md bg-slate-200/70" />
            <div className="h-44 animate-pulse rounded-md bg-slate-200/70" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Integrity Protection Banner when attemptCount > 0 */}
            {isLockedByAttempts && editingDetail && (
              <div className="flex flex-col gap-3 rounded-md border-l-4 border-l-amber-700 bg-amber-50/90 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Đợt đánh giá đã có {editingDetail.attemptCount} lượt nộp bài ({editingDetail.participatedStudentCount} thí sinh).
                  </p>
                  <p className="text-amber-900">
                    Hệ thống khóa thay đổi câu hỏi, khóa học và điểm đạt để bảo toàn dữ liệu thi. Bạn vẫn có thể gia hạn thời gian đóng, đóng đợt sớm hoặc đổi chính sách hiển thị kết quả.
                  </p>
                </div>
                <AdminButton
                  type="button"
                  variant="secondary"
                  loading={busyId === editingDetail.quizId}
                  onClick={() => void handleCloneSession(editingDetail.quizId, true)}
                  className="shrink-0"
                >
                  Nhân bản sang đợt mới
                </AdminButton>
              </div>
            )}

            {/* Modal Internal 2-Tab Switcher */}
            <div
              role="tablist"
              aria-label="Khu vực cấu hình đợt đánh giá"
              className="flex flex-wrap gap-1.5 border-b border-slate-200/80 pb-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === "config"}
                onClick={() => setModalTab("config")}
                className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition ${
                  modalTab === "config"
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                1. Quy chế đợt thi
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modalTab === "questions"}
                disabled={!editingQuizId}
                onClick={() => {
                  setModalTab("questions");
                  if (bankQuestions.length === 0) {
                    void loadApprovedBankQuestions();
                  }
                }}
                className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  modalTab === "questions"
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                2. Dựng đề ({assignedQuestions.length} câu hỏi)
              </button>
            </div>

            {/* TAB 1: CONFIG FORM */}
            {modalTab === "config" && (
              <form
                id="exam-session-config-form"
                onSubmit={(e) => void handleSaveConfig(e)}
                className="space-y-4"
              >
                {configError && (
                  <AlertMessage
                    variant="error"
                    message={configError}
                    onClose={() => setConfigError(null)}
                  />
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Tên đợt đánh giá <span className="text-red-600">*</span>
                    </label>
                    <AdminInput
                      required
                      value={form.title}
                      onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="VD: Đánh giá cuối khóa IELTS 6.5 — Đợt tháng 12"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Loại đợt đánh giá
                    </label>
                    <AdminSelect
                      value={form.assessmentType}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          assessmentType: e.target.value as ExamAssessmentType,
                        }))
                      }
                    >
                      {ASSESSMENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </AdminSelect>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Trạng thái xuất bản
                    </label>
                    <AdminSelect
                      value={form.status}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          status: e.target.value as ExamSessionFormState["status"],
                        }))
                      }
                    >
                      <option value="Draft">Bản nháp (Chưa mở cho học viên)</option>
                      <option value="Published">Xuất bản (Mở theo lịch quy chế)</option>
                      <option value="Archived">Đã đóng / Lưu trữ</option>
                    </AdminSelect>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Khóa học <span className="text-red-600">*</span>
                    </label>
                    <AdminSelect
                      disabled={isLockedByAttempts}
                      value={form.courseId}
                      onChange={(e) => {
                        const nextCid = e.target.value;
                        setForm((p) => ({ ...p, courseId: nextCid, lessonId: "" }));
                        void loadLessonsForCourse(nextCid);
                      }}
                    >
                      <option value="">Chọn khóa học...</option>
                      {courses.map((c) => (
                        <option key={c.courseId} value={c.courseId}>
                          {c.title}
                        </option>
                      ))}
                    </AdminSelect>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Gắn theo bài học (tùy chọn)
                    </label>
                    <AdminSelect
                      value={form.lessonId}
                      onChange={(e) => setForm((p) => ({ ...p, lessonId: e.target.value }))}
                    >
                      <option value="">Áp dụng toàn khóa học</option>
                      {modalLessons.map((les) => (
                        <option key={les.lessonId} value={les.lessonId}>
                          {les.title}
                        </option>
                      ))}
                    </AdminSelect>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Thời điểm mở đợt thi (để trống = mở ngay)
                    </label>
                    <AdminInput
                      type="datetime-local"
                      value={form.openAtLocal}
                      onChange={(e) => setForm((p) => ({ ...p, openAtLocal: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Thời điểm đóng đợt thi (để trống = không giới hạn)
                    </label>
                    <AdminInput
                      type="datetime-local"
                      min={form.openAtLocal || undefined}
                      value={form.closeAtLocal}
                      onChange={(e) => setForm((p) => ({ ...p, closeAtLocal: e.target.value }))}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Thời lượng làm bài (phút, trống = không giới hạn)
                    </label>
                    <AdminInput
                      type="number"
                      min={1}
                      max={300}
                      value={form.durationMinutes}
                      onChange={(e) => setForm((p) => ({ ...p, durationMinutes: e.target.value }))}
                      placeholder="15"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Điểm đạt (%)
                      </label>
                      <AdminInput
                        type="number"
                        min={0}
                        max={100}
                        disabled={isLockedByAttempts}
                        value={form.passScore}
                        onChange={(e) => setForm((p) => ({ ...p, passScore: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Số lượt tối đa (0 = KGH)
                      </label>
                      <AdminInput
                        type="number"
                        min={0}
                        max={100}
                        value={form.maxAttempts}
                        onChange={(e) => setForm((p) => ({ ...p, maxAttempts: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Chính sách hiển thị sau khi học viên nộp bài
                    </label>
                    <AdminSelect
                      value={form.resultDisplayPolicy}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          resultDisplayPolicy: e.target.value as ExamResultDisplayPolicy,
                        }))
                      }
                    >
                      {RESULT_DISPLAY_POLICY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </AdminSelect>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {
                        RESULT_DISPLAY_POLICY_OPTIONS.find(
                          (o) => o.value === form.resultDisplayPolicy,
                        )?.hint
                      }
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Hướng dẫn / Mô tả đợt thi
                    </label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                      placeholder="Nhập lưu ý quy chế cho học viên trước khi vào làm bài..."
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                {/* Switches strip (flat border-t, no nested cards) */}
                <div className="grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-4 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={form.shuffleQuestions}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, shuffleQuestions: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span>
                      <strong className="block text-slate-900">Đảo thứ tự câu hỏi</strong>
                      <span className="text-slate-600">
                        Xáo trộn ngẫu nhiên thứ tự câu hỏi mỗi lần học viên bắt đầu lượt thi mới.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={form.isRequiredForCertificate}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, isRequiredForCertificate: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span>
                      <strong className="block text-slate-900">Bắt buộc để xét chứng chỉ</strong>
                      <span className="text-slate-600">
                        Học viên cần đạt điểm tối thiểu ở đợt này để đủ điều kiện nhận chứng chỉ khóa học.
                      </span>
                    </span>
                  </label>
                </div>
              </form>
            )}

            {/* TAB 2: QUESTION COMPOSER (MANUAL + AUTO-PICK MATRIX) */}
            {modalTab === "questions" && editingQuizId && (
              <div className="space-y-4">
                {composerError && (
                  <AlertMessage
                    variant="error"
                    message={composerError}
                    onClose={() => setComposerError(null)}
                  />
                )}

                {/* Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setComposerMode("manual")}
                      className={`h-8 rounded px-3 text-xs font-semibold transition ${
                        composerMode === "manual"
                          ? "bg-blue-700 text-white"
                          : "text-slate-700 hover:text-slate-900"
                      }`}
                    >
                      Chọn thủ công (Câu đã duyệt)
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode("autopick")}
                      className={`h-8 rounded px-3 text-xs font-semibold transition ${
                        composerMode === "autopick"
                          ? "bg-blue-700 text-white"
                          : "text-slate-700 hover:text-slate-900"
                      }`}
                    >
                      Bốc đề nhanh theo ma trận
                    </button>
                  </div>

                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    Đang gắn: <strong className="text-slate-900">{assignedQuestions.length} câu</strong>
                  </span>
                </div>

                {composerMode === "autopick" ? (
                  <div className="space-y-4 border-l-2 border-blue-700 bg-slate-50/85 p-4">
                    <div>
                      <h3 className="font-heading text-sm font-semibold text-slate-900">
                        Bốc đề tự động theo ma trận chủ đề (chỉ lấy câu hỏi đã duyệt chính thức)
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Hệ thống chọn ngẫu nhiên từ ngân hàng câu hỏi đang hoạt động (Active), tự động loại bỏ bản nháp chờ duyệt và câu hỏi bị từ chối.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Số câu Từ vựng (Vocabulary)
                        </label>
                        <AdminInput
                          type="number"
                          min={0}
                          max={100}
                          disabled={isLockedByAttempts}
                          value={matrixVocab}
                          onChange={(e) => setMatrixVocab(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Số câu Ngữ pháp (Grammar)
                        </label>
                        <AdminInput
                          type="number"
                          min={0}
                          max={100}
                          disabled={isLockedByAttempts}
                          value={matrixGrammar}
                          onChange={(e) => setMatrixGrammar(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Số câu Đọc hiểu (Reading)
                        </label>
                        <AdminInput
                          type="number"
                          min={0}
                          max={100}
                          disabled={isLockedByAttempts}
                          value={matrixReading}
                          onChange={(e) => setMatrixReading(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={isLockedByAttempts}
                          checked={matrixCourseOnly}
                          onChange={(e) => setMatrixCourseOnly(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700"
                        />
                        <span>Chỉ lấy câu hỏi gắn trong khóa học này</span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={isLockedByAttempts}
                          checked={matrixReplace}
                          onChange={(e) => setMatrixReplace(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700"
                        />
                        <span>Thay thế toàn bộ câu hỏi đang gắn trong đề</span>
                      </label>
                    </div>

                    <div className="flex justify-end">
                      <AdminButton
                        type="button"
                        variant="primary"
                        disabled={isLockedByAttempts}
                        loading={autoPicking}
                        onClick={() => void handleAutoPickQuestions()}
                      >
                        Bốc đề tự động ngay
                      </AdminButton>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    {/* Left: Approved Question Bank */}
                    <div className="space-y-2.5 lg:col-span-7">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <AdminSearchInput
                          value={bankSearch}
                          onChange={(e) => setBankSearch(e.target.value)}
                          onClear={() => setBankSearch("")}
                          placeholder="Tìm nội dung câu hỏi đã duyệt..."
                        />
                        <AdminSelect
                          value={bankTopicFilter}
                          onChange={(e) => setBankTopicFilter(e.target.value)}
                          aria-label="Lọc chủ đề ngân hàng câu hỏi"
                        >
                          <option value="">Tất cả chủ đề</option>
                          {topicOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </AdminSelect>
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={bankCourseOnly}
                          onChange={(e) => setBankCourseOnly(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700"
                        />
                        <span>Chỉ hiện câu hỏi thuộc khóa học của đợt này</span>
                      </label>

                      <div className="max-h-72 divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white/80">
                        {loadingBank ? (
                          <div className="p-4 text-xs text-slate-500">Đang tải ngân hàng câu hỏi...</div>
                        ) : filteredBankQuestions.length === 0 ? (
                          <div className="p-4 text-xs text-slate-500">
                            Không có câu hỏi đã duyệt nào khớp bộ lọc.
                          </div>
                        ) : (
                          filteredBankQuestions.map((q) => {
                            const checked = assignedIdSet.has(q.questionId);
                            return (
                              <label
                                key={q.questionId}
                                className={`flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-xs transition hover:bg-blue-50/40 ${
                                  isLockedByAttempts ? "cursor-not-allowed opacity-60" : ""
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={isLockedByAttempts}
                                  checked={checked}
                                  onChange={() => toggleBankQuestion(q)}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                      {q.topic}
                                    </span>
                                    <span className="text-[11px] font-medium text-emerald-700">
                                      Đáp án: {q.correctAnswer}
                                    </span>
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-slate-900">{q.content}</p>
                                </div>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Right: Assigned Questions */}
                    <div className="space-y-2 lg:col-span-5">
                      <p className="text-xs font-semibold text-slate-800">
                        Câu hỏi trong đề ({assignedQuestions.length})
                      </p>
                      <div className="max-h-80 divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white/80">
                        {assignedQuestions.length === 0 ? (
                          <div className="p-4 text-xs text-slate-500">
                            Chưa có câu hỏi nào. Hãy tích chọn bên trái hoặc chuyển sang tab Bốc đề theo ma trận.
                          </div>
                        ) : (
                          assignedQuestions.map((item, idx) => (
                            <div
                              key={item.questionId}
                              className="flex items-start justify-between gap-2 px-3 py-2.5 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-blue-700">Câu {idx + 1}</span>{" "}
                                <span className="text-[11px] text-slate-500">({item.topic})</span>
                                <p className="mt-0.5 line-clamp-2 text-slate-800">{item.content}</p>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0.5}
                                  max={100}
                                  step={0.5}
                                  disabled={isLockedByAttempts}
                                  aria-label={`Điểm câu ${idx + 1}`}
                                  value={item.score}
                                  onChange={(e) => {
                                    const val = Math.max(0.5, Number(e.target.value) || 1);
                                    setAssignedQuestions((prev) =>
                                      prev.map((x) =>
                                        x.questionId === item.questionId ? { ...x, score: val } : x,
                                      ),
                                    );
                                  }}
                                  className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 text-center text-xs tabular-nums"
                                />
                                {!isLockedByAttempts && (
                                  <button
                                    type="button"
                                    aria-label={`Gỡ câu ${idx + 1}`}
                                    onClick={() =>
                                      setAssignedQuestions((prev) =>
                                        prev.filter((x) => x.questionId !== item.questionId),
                                      )
                                    }
                                    className="rounded px-1.5 py-1 font-semibold text-red-600 hover:bg-red-50"
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </AdminModal>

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
