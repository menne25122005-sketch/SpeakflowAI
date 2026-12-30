"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminButton,
  AdminDateTimePicker,
  AdminInput,
  AdminModal,
  AdminSearchInput,
  AdminSelect,
  useAdminToast,
} from "@/components/admin";
import {
  DEFAULT_QUESTION_TOPIC_OPTIONS,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import {
  ASSESSMENT_TYPE_OPTIONS,
  RESULT_DISPLAY_POLICY_OPTIONS,
  datetimeLocalToIsoUtc,
  describeMaxAttemptsRule,
  isoToDatetimeLocalValue,
} from "@/lib/examSession";
import { formatLessonTitle, formatSectionTitle, parseApiError } from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseListItemResponse,
  AdminQuizDetailResponse,
  AdminSectionItemResponse,
  ExamAssessmentType,
  ExamResultDisplayPolicy,
  QuestionItemResponse,
} from "@/types";

interface ExamSessionFormState {
  courseId: string;
  sectionId: string;
  sourceSectionIds: number[];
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

interface AssignedQuestionDraft {
  questionId: number;
  topic: string;
  content: string;
  correctAnswer: string;
  sourceType: string;
  score: number;
}

const EMPTY_COURSES: AdminCourseListItemResponse[] = [];

const EMPTY_FORM: ExamSessionFormState = {
  courseId: "",
  sectionId: "",
  sourceSectionIds: [],
  lessonId: "",
  title: "",
  description: "",
  assessmentType: "Progress",
  openAtLocal: "",
  closeAtLocal: "",
  durationMinutes: "20",
  passScore: "70",
  maxAttempts: "2",
  shuffleQuestions: false,
  isRequiredForCertificate: false,
  resultDisplayPolicy: "FullWithAI",
  status: "Draft",
};

export interface AdminExamSessionModalProps {
  open: boolean;
  onClose: () => void;
  quizId: number | null;
  initialTab?: "config" | "questions";
  defaultCourseId?: number | null;
  defaultSectionId?: number | null;
  lockedCourseId?: number | null;
  lockedCourseTitle?: string;
  courses?: AdminCourseListItemResponse[];
  preloadedSections?: AdminSectionItemResponse[];
  onSaved?: () => void | Promise<void>;
}

export function AdminExamSessionModal({
  open,
  onClose,
  quizId,
  initialTab = "config",
  defaultCourseId = null,
  defaultSectionId = null,
  lockedCourseId = null,
  lockedCourseTitle,
  courses = EMPTY_COURSES,
  preloadedSections,
  onSaved,
}: AdminExamSessionModalProps) {
  const toast = useAdminToast();
  const { options: topicOptions } = useCategoryOptions(
    "QUESTION_TOPIC",
    DEFAULT_QUESTION_TOPIC_OPTIONS,
  );

  const [modalTab, setModalTab] = useState<"config" | "questions">(initialTab);
  const [editingQuizId, setEditingQuizId] = useState<number | null>(quizId);
  const [editingDetail, setEditingDetail] = useState<AdminQuizDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [form, setForm] = useState<ExamSessionFormState>(EMPTY_FORM);
  const [sections, setSections] = useState<AdminSectionItemResponse[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  // Composer state (Tab 2)
  const [composerMode, setComposerMode] = useState<"manual" | "autopick">("manual");
  const [bankQuestions, setBankQuestions] = useState<QuestionItemResponse[]>([]);
  const [loadingBank, setLoadingBank] = useState(false);
  const [assignedQuestions, setAssignedQuestions] = useState<AssignedQuestionDraft[]>([]);
  const [bankSearch, setBankSearch] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState("");
  const [bankScope, setBankScope] = useState<"all" | "course" | "section">("course");
  const [composerSectionIds, setComposerSectionIds] = useState<number[]>([]);
  const [savingQuestions, setSavingQuestions] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Auto-pick matrix state
  const [matrixVocab, setMatrixVocab] = useState("5");
  const [matrixGrammar, setMatrixGrammar] = useState("5");
  const [matrixReading, setMatrixReading] = useState("5");
  const [matrixScope, setMatrixScope] = useState<"all" | "course" | "section">("course");
  const [matrixReplace, setMatrixReplace] = useState(true);
  const [autoPicking, setAutoPicking] = useState(false);
  const [cloning, setCloning] = useState(false);

  const loadSectionsForCourse = useCallback(
    async (courseIdStr: string) => {
      const cid = Number(courseIdStr);
      if (!cid || Number.isNaN(cid)) {
        setSections([]);
        return;
      }
      if (preloadedSections && lockedCourseId && cid === lockedCourseId) {
        setSections(preloadedSections);
        return;
      }
      try {
        const content = await courseService.getCourseContent(cid);
        setSections(content.sections);
      } catch {
        setSections([]);
      }
    },
    [lockedCourseId, preloadedSections],
  );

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

  const populateFromDetail = useCallback(
    (detail: AdminQuizDetailResponse) => {
      setEditingQuizId(detail.quizId);
      setEditingDetail(detail);
      const resolvedSources = detail.sectionId
        ? [detail.sectionId]
        : (detail.sourceSectionIds ?? []);
      setForm({
        courseId: String(detail.courseId),
        sectionId: detail.sectionId ? String(detail.sectionId) : "",
        sourceSectionIds: resolvedSources,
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
      setComposerSectionIds(resolvedSources);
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
      setBankScope(resolvedSources.length > 0 ? "section" : "course");
      setMatrixScope(resolvedSources.length > 0 ? "section" : "course");
      void loadSectionsForCourse(String(detail.courseId));
    },
    [loadSectionsForCourse],
  );

  const initDepsRef = useRef({
    courses,
    loadSectionsForCourse,
    loadApprovedBankQuestions,
    populateFromDetail,
    toast,
  });

  useEffect(() => {
    initDepsRef.current = {
      courses,
      loadSectionsForCourse,
      loadApprovedBankQuestions,
      populateFromDetail,
      toast,
    };
  }, [
    courses,
    loadSectionsForCourse,
    loadApprovedBankQuestions,
    populateFromDetail,
    toast,
  ]);

  // Sync modal state ONLY when opened or target quiz/course/section changes (never while typing)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const deps = initDepsRef.current;
      setModalTab(initialTab);
      setComposerMode("manual");
      setConfigError(null);
      setComposerError(null);
      setBankSearch("");
      setBankTopicFilter("");

      if (quizId) {
        setLoadingDetail(true);
        void Promise.all([
          quizService.getAdminQuizDetail(quizId),
          deps.loadApprovedBankQuestions(),
        ])
          .then(([detail]) => {
            if (!cancelled) {
              deps.populateFromDetail(detail);
            }
          })
          .catch((err) => {
            if (!cancelled) {
              const msg = parseApiError(err, "Không thể tải chi tiết đợt đánh giá.").message;
              setConfigError(msg);
              deps.toast.error(msg);
            }
          })
          .finally(() => {
            if (!cancelled) setLoadingDetail(false);
          });
      } else {
        const initCourseId =
          lockedCourseId ?? defaultCourseId ?? (deps.courses[0] ? deps.courses[0].courseId : null);
        const initCourseStr = initCourseId ? String(initCourseId) : "";
        const initSectionStr = defaultSectionId ? String(defaultSectionId) : "";
        const isSectionProgress = Boolean(defaultSectionId);
        setEditingQuizId(null);
        setEditingDetail(null);
        setAssignedQuestions([]);
        setComposerSectionIds(defaultSectionId ? [defaultSectionId] : []);
        setForm({
          ...EMPTY_FORM,
          courseId: initCourseStr,
          sectionId: initSectionStr,
          sourceSectionIds: defaultSectionId ? [defaultSectionId] : [],
          assessmentType: isSectionProgress ? "Progress" : "Final",
          durationMinutes: isSectionProgress ? "20" : "45",
          maxAttempts: isSectionProgress ? "2" : "1",
          isRequiredForCertificate: !isSectionProgress,
        });
        setBankScope(initSectionStr ? "section" : "course");
        setMatrixScope(initSectionStr ? "section" : "course");
        if (initCourseStr) {
          void deps.loadSectionsForCourse(initCourseStr);
        } else {
          setSections([]);
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    quizId,
    initialTab,
    lockedCourseId,
    defaultCourseId,
    defaultSectionId,
  ]);

  const isLockedByAttempts = Boolean(editingDetail && editingDetail.attemptCount > 0);
  const selectedSectionIdNum = form.sectionId ? Number(form.sectionId) : null;
  const selectedCourseIdNum = form.courseId ? Number(form.courseId) : null;

  const availableLessons = useMemo(() => {
    if (selectedSectionIdNum) {
      const target = sections.find((s) => s.sectionId === selectedSectionIdNum);
      return target ? target.lessons : [];
    }
    return sections.flatMap((s) => s.lessons);
  }, [sections, selectedSectionIdNum]);

  const assignedIdSet = useMemo(
    () => new Set(assignedQuestions.map((q) => q.questionId)),
    [assignedQuestions],
  );

  const filteredBankQuestions = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    const targetCourseId = editingDetail?.courseId ?? selectedCourseIdNum;
    const targetSectionId = editingDetail?.sectionId ?? selectedSectionIdNum;
    const activeSectionIds =
      composerSectionIds.length > 0
        ? composerSectionIds
        : targetSectionId
          ? [targetSectionId]
          : [];

    return bankQuestions.filter((q) => {
      if (bankTopicFilter && q.topic !== bankTopicFilter) return false;
      if (bankScope === "section" && activeSectionIds.length > 0) {
        if (!q.sourceSectionId || !activeSectionIds.includes(q.sourceSectionId)) {
          return false;
        }
      }
      if (bankScope === "course" && targetCourseId && q.sourceCourseId !== targetCourseId) {
        return false;
      }
      if (term && !q.content.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [
    bankQuestions,
    bankSearch,
    bankTopicFilter,
    bankScope,
    composerSectionIds,
    editingDetail,
    selectedCourseIdNum,
    selectedSectionIdNum,
  ]);

  function toggleBankQuestion(q: QuestionItemResponse) {
    if (isLockedByAttempts) return;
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

  async function handleSaveConfig(e?: FormEvent) {
    e?.preventDefault();
    setConfigError(null);

    const parsedCourseId = Number(form.courseId);
    if (!parsedCourseId) {
      setConfigError("Vui lòng chọn khóa học cho đợt đánh giá.");
      return;
    }
    if (!form.title.trim()) {
      setConfigError("Vui lòng nhập tên đợt đánh giá.");
      return;
    }

    const openIso = datetimeLocalToIsoUtc(form.openAtLocal);
    const closeIso = datetimeLocalToIsoUtc(form.closeAtLocal);
    if (openIso && closeIso && new Date(closeIso).getTime() <= new Date(openIso).getTime()) {
      setConfigError("Thời điểm đóng đợt thi phải lớn hơn thời điểm mở đợt thi.");
      return;
    }

    const durTrim = form.durationMinutes.trim();
    const durationMinutes = durTrim === "" ? null : Number(durTrim);

    setSavingConfig(true);
    try {
      const payload = {
        courseId: parsedCourseId,
        sectionId: form.sectionId ? Number(form.sectionId) : null,
        sourceSectionIds: form.sectionId ? [Number(form.sectionId)] : form.sourceSectionIds,
        lessonId: form.lessonId ? Number(form.lessonId) : null,
        title: form.title.trim(),
        description: form.description.trim() || null,
        durationMinutes: durationMinutes && !Number.isNaN(durationMinutes) ? durationMinutes : null,
        passScore: Math.min(100, Math.max(0, Number(form.passScore) || 70)),
        isRequiredForCertificate: form.isRequiredForCertificate,
        showAnswersAfterSubmit: form.resultDisplayPolicy !== "ScoreOnly",
        status: form.status,
        assessmentType: form.assessmentType,
        openAt: openIso,
        closeAt: closeIso,
        maxAttempts: Math.min(100, Math.max(0, Number(form.maxAttempts) || 0)),
        shuffleQuestions: form.shuffleQuestions,
        resultDisplayPolicy: form.resultDisplayPolicy,
      };

      let saved: AdminQuizDetailResponse;
      if (!editingQuizId) {
        saved = await quizService.createAdminQuiz(payload);
        toast.success(`Đã tạo đợt đánh giá "${saved.title}". Tiếp tục dựng đề ở bước 2.`);
        populateFromDetail(saved);
        if (bankQuestions.length === 0) {
          void loadApprovedBankQuestions();
        }
        setModalTab("questions");
        if (onSaved) {
          await onSaved();
        }
      } else {
        saved = await quizService.updateAdminQuiz(editingQuizId, payload);
        toast.success(`Đã cập nhật quy chế đợt "${saved.title}".`);
        if (onSaved) {
          await onSaved();
        }
        onClose();
      }
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu cấu hình đợt đánh giá.").message;
      setConfigError(msg);
      toast.error(msg);
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleSaveAssignedQuestions() {
    if (!editingQuizId || isLockedByAttempts) return;
    setSavingQuestions(true);
    setComposerError(null);
    try {
      const updated = await quizService.syncAdminQuizQuestions(editingQuizId, {
        questions: assignedQuestions.map((item, idx) => ({
          questionId: item.questionId,
          score: item.score > 0 ? item.score : 1,
          sortOrder: idx + 1,
        })),
      });
      toast.success(`Đã lưu ${updated.questionCount} câu hỏi cho đợt "${updated.title}".`);
      if (onSaved) {
        await onSaved();
      }
      onClose();
    } catch (err) {
      const msg = parseApiError(err, "Không thể lưu danh sách câu hỏi.").message;
      setComposerError(msg);
      toast.error(msg);
    } finally {
      setSavingQuestions(false);
    }
  }

  async function handleAutoPickQuestions() {
    if (!editingQuizId || isLockedByAttempts) return;
    setAutoPicking(true);
    setComposerError(null);
    try {
      const vocab = Math.max(0, Number(matrixVocab) || 0);
      const grammar = Math.max(0, Number(matrixGrammar) || 0);
      const reading = Math.max(0, Number(matrixReading) || 0);

      const targetCourseId = editingDetail?.courseId ?? selectedCourseIdNum;
      const targetSectionId = editingDetail?.sectionId ?? selectedSectionIdNum;
      const effectiveMatrixSectionIds =
        matrixScope === "section"
          ? composerSectionIds.length > 0
            ? composerSectionIds
            : targetSectionId
              ? [targetSectionId]
              : []
          : [];

      const updated = await quizService.autoPickAdminQuizQuestions(editingQuizId, {
        courseId: matrixScope === "course" ? targetCourseId : null,
        sectionId:
          effectiveMatrixSectionIds.length === 1 ? effectiveMatrixSectionIds[0] : null,
        sectionIds: effectiveMatrixSectionIds.length > 0 ? effectiveMatrixSectionIds : null,
        vocabularyCount: vocab,
        grammarCount: grammar,
        readingCount: reading,
        replaceExisting: matrixReplace,
      });
      populateFromDetail(updated);
      setComposerMode("manual");
      toast.success(
        `Đã bốc tự động thành công! Đề hiện có ${updated.questionCount} câu hỏi đã duyệt.`,
      );
      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      const msg = parseApiError(err, "Không thể bốc đề tự động.").message;
      setComposerError(msg);
      toast.error(msg);
    } finally {
      setAutoPicking(false);
    }
  }

  async function handleCloneSession() {
    if (!editingDetail) return;
    setCloning(true);
    try {
      const cloned = await quizService.cloneAdminQuiz(editingDetail.quizId);
      toast.success(`Đã nhân bản thành "${cloned.title}" (Bản nháp).`);
      populateFromDetail(cloned);
      setModalTab("config");
      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      toast.error(parseApiError(err, "Không thể nhân bản đợt đánh giá.").message);
    } finally {
      setCloning(false);
    }
  }

  const effectiveSectionIdForFilter = editingDetail?.sectionId ?? selectedSectionIdNum;

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={
        editingQuizId
          ? `Cấu hình đợt đánh giá: ${form.title || `#${editingQuizId}`}`
          : "Tạo đợt đánh giá mới"
      }
      subtitle="Thiết lập quy chế thi theo chương/khóa học, chính sách hiển thị kết quả và dựng đề từ ngân hàng câu hỏi đã duyệt."
      maxWidthClass="max-w-4xl"
      footer={
        modalTab === "config" ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AdminButton type="button" variant="secondary" onClick={onClose}>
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
            <AdminButton type="button" variant="secondary" onClick={onClose}>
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
                  Đợt đánh giá đã có {editingDetail.attemptCount} lượt nộp bài (
                  {editingDetail.participatedStudentCount} thí sinh).
                </p>
                <p className="text-amber-900">
                  Hệ thống khóa thay đổi câu hỏi, khóa học và điểm đạt để bảo toàn dữ liệu thi. Bạn
                  vẫn có thể gia hạn thời gian đóng, đóng đợt sớm hoặc đổi chính sách hiển thị kết
                  quả.
                </p>
              </div>
              <AdminButton
                type="button"
                variant="secondary"
                loading={cloning}
                onClick={() => void handleCloneSession()}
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
              className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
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
              className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-45 ${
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
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveConfig();
                }
              }}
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
                    autoFocus
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="VD: Đánh giá Chương 1 — Kiểm tra kiến thức trọng tâm"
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

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Khóa học <span className="text-red-600">*</span>
                  </label>
                  {lockedCourseId ? (
                    <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800">
                      {lockedCourseTitle || `Khóa học #${lockedCourseId}`}
                    </div>
                  ) : (
                    <AdminSelect
                      disabled={isLockedByAttempts}
                      value={form.courseId}
                      onChange={(e) => {
                        const nextCid = e.target.value;
                        setForm((p) => ({ ...p, courseId: nextCid, sectionId: "", lessonId: "" }));
                        void loadSectionsForCourse(nextCid);
                      }}
                    >
                      <option value="">Chọn khóa học...</option>
                      {courses.map((c) => (
                        <option key={c.courseId} value={c.courseId}>
                          {c.title}
                        </option>
                      ))}
                    </AdminSelect>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Phạm vi chương (Thi quá trình / Toàn khóa)
                  </label>
                  <AdminSelect
                    value={form.sectionId}
                    onChange={(e) => {
                      const nextSid = e.target.value;
                      setForm((p) => ({
                        ...p,
                        sectionId: nextSid,
                        sourceSectionIds: nextSid ? [Number(nextSid)] : p.sourceSectionIds,
                        lessonId: "",
                      }));
                    }}
                  >
                    <option value="">Toàn khóa học (Thi cuối khóa / Đầu vào)</option>
                    {sections.map((sec) => (
                      <option key={sec.sectionId} value={sec.sectionId}>
                        {formatSectionTitle(sec.sortOrder, sec.title)}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                {!form.sectionId && sections.length > 0 && (
                  <div className="sm:col-span-2">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        Chọn các chương tổng hợp câu hỏi cho đề toàn khóa (để trống = lấy tất cả {sections.length} chương)
                      </label>
                      {form.sourceSectionIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, sourceSectionIds: [] }))}
                          className="text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          Chọn tất cả chương
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {sections.map((sec) => {
                        const selected = form.sourceSectionIds.includes(sec.sectionId);
                        return (
                          <button
                            key={sec.sectionId}
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                sourceSectionIds: selected
                                  ? p.sourceSectionIds.filter((id) => id !== sec.sectionId)
                                  : [...p.sourceSectionIds, sec.sectionId],
                              }))
                            }
                            className={`inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                              selected
                                ? "border-blue-700 bg-blue-50 font-semibold text-blue-700"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {formatSectionTitle(sec.sortOrder, sec.title)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gắn theo bài học cụ thể (tùy chọn)
                  </label>
                  <AdminSelect
                    value={form.lessonId}
                    onChange={(e) => {
                      const nextLid = e.target.value;
                      if (!nextLid) {
                        setForm((p) => ({ ...p, lessonId: "" }));
                        return;
                      }
                      const parentSection = sections.find((sec) =>
                        sec.lessons.some((l) => String(l.lessonId) === nextLid),
                      );
                      setForm((p) => ({
                        ...p,
                        lessonId: nextLid,
                        sectionId: parentSection ? String(parentSection.sectionId) : p.sectionId,
                      }));
                    }}
                  >
                    <option value="">
                      {form.sectionId ? "Áp dụng toàn chương đã chọn" : "Không gắn bài học riêng"}
                    </option>
                    {availableLessons.map((les) => (
                      <option key={les.lessonId} value={les.lessonId}>
                        {formatLessonTitle(les.sortOrder, les.title)}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thời điểm mở đợt thi (để trống = mở ngay)
                  </label>
                  <AdminDateTimePicker
                    aria-label="Thời điểm mở đợt thi"
                    value={form.openAtLocal}
                    max={form.closeAtLocal || undefined}
                    maxExclusive
                    defaultTime="08:00"
                    onChange={(nextVal) => setForm((p) => ({ ...p, openAtLocal: nextVal }))}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thời điểm đóng đợt thi (để trống = không giới hạn)
                  </label>
                  <AdminDateTimePicker
                    aria-label="Thời điểm đóng đợt thi"
                    value={form.closeAtLocal}
                    min={form.openAtLocal || undefined}
                    minExclusive
                    defaultTime="23:59"
                    onChange={(nextVal) => setForm((p) => ({ ...p, closeAtLocal: nextVal }))}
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
                    placeholder="20"
                  />
                </div>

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

                {/* Cấu hình số lần được thi lại: Không giới hạn (vẫn lưu số lần) hoặc Giới hạn N lượt */}
                <div className="space-y-2.5 border-t border-slate-200/75 pt-3 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Quy chế số lần thi &amp; thi lại
                    </span>
                    <span className="text-[11px] font-medium text-blue-700">
                      {describeMaxAttemptsRule(Math.max(0, Number(form.maxAttempts) || 0))}
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Chế độ giới hạn số lần thi lại"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={(Number(form.maxAttempts) || 0) === 0}
                      onClick={() => setForm((p) => ({ ...p, maxAttempts: "0" }))}
                      className={`flex min-h-11 flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                        (Number(form.maxAttempts) || 0) === 0
                          ? "border-blue-700 bg-blue-50/90 text-blue-900"
                          : "border-slate-200 bg-white/80 text-slate-700 hover:bg-white"
                      }`}
                    >
                      <span className="text-xs font-semibold">
                        Không giới hạn lượt (Thi lại vô số lần)
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-600">
                        Vẫn lưu đầy đủ số lần thi (Lần 1, 2, 3...) &amp; bảng điểm từng lần.
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={(Number(form.maxAttempts) || 0) > 0}
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          maxAttempts: (Number(p.maxAttempts) || 0) > 0 ? p.maxAttempts : "2",
                        }))
                      }
                      className={`flex min-h-11 flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                        (Number(form.maxAttempts) || 0) > 0
                          ? "border-blue-700 bg-blue-50/90 text-blue-900"
                          : "border-slate-200 bg-white/80 text-slate-700 hover:bg-white"
                      }`}
                    >
                      <span className="text-xs font-semibold">Giới hạn số lượt tối đa</span>
                      <span className="mt-0.5 text-[11px] text-slate-600">
                        Học viên chỉ được thi tối đa N lượt rồi tự khóa nộp thêm.
                      </span>
                    </button>
                  </div>

                  {(Number(form.maxAttempts) || 0) > 0 && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="exam-max-attempts-input"
                          className="shrink-0 text-xs font-medium text-slate-700"
                        >
                          Tổng lượt tối đa:
                        </label>
                        <AdminInput
                          id="exam-max-attempts-input"
                          type="number"
                          min={1}
                          max={100}
                          className="w-24"
                          value={form.maxAttempts}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                            setForm((p) => ({ ...p, maxAttempts: String(val) }));
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { v: "1", label: "1 lượt (Không thi lại)" },
                          { v: "2", label: "2 lượt" },
                          { v: "3", label: "3 lượt" },
                          { v: "5", label: "5 lượt" },
                        ].map((preset) => {
                          const active = form.maxAttempts === preset.v;
                          return (
                            <button
                              key={preset.v}
                              type="button"
                              onClick={() => setForm((p) => ({ ...p, maxAttempts: preset.v }))}
                              className={`h-8 rounded border px-2.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                active
                                  ? "border-blue-700 bg-blue-700 text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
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
                      Học viên cần đạt điểm tối thiểu ở đợt này để đủ điều kiện nhận chứng chỉ khóa
                      học.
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
                      Hệ thống chọn ngẫu nhiên từ ngân hàng câu hỏi đang hoạt động (Active), tự động
                      loại bỏ bản nháp chờ duyệt và câu hỏi bị từ chối.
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

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nguồn câu hỏi để bốc
                      </label>
                      <AdminSelect
                        disabled={isLockedByAttempts}
                        value={matrixScope}
                        onChange={(e) =>
                          setMatrixScope(e.target.value as "all" | "course" | "section")
                        }
                      >
                        {(effectiveSectionIdForFilter || sections.length > 0) && (
                          <option value="section">
                            {effectiveSectionIdForFilter
                              ? "Chỉ câu hỏi thuộc chương này"
                              : `Theo các chương đã tick chọn (${composerSectionIds.length || "chưa chọn"})`}
                          </option>
                        )}
                        <option value="course">Toàn bộ câu hỏi thuộc khóa học này</option>
                        <option value="all">Toàn bộ ngân hàng câu hỏi đã duyệt</option>
                      </AdminSelect>
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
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
                  </div>

                  {matrixScope === "section" && !effectiveSectionIdForFilter && sections.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-700">
                        Tick chọn các chương cần bốc đề cho bài thi cuối khóa:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {sections.map((sec) => {
                          const picked = composerSectionIds.includes(sec.sectionId);
                          return (
                            <button
                              key={sec.sectionId}
                              type="button"
                              disabled={isLockedByAttempts}
                              onClick={() =>
                                setComposerSectionIds((prev) =>
                                  picked
                                    ? prev.filter((id) => id !== sec.sectionId)
                                    : [...prev, sec.sectionId],
                                )
                              }
                              className={`inline-flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition ${
                                picked
                                  ? "border-blue-700 bg-blue-700 font-semibold text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {formatSectionTitle(sec.sortOrder, sec.title)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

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

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(effectiveSectionIdForFilter || sections.length > 0) && (
                        <button
                          type="button"
                          onClick={() => setBankScope("section")}
                          className={`h-8 rounded-md px-2.5 text-xs font-semibold transition ${
                            bankScope === "section"
                              ? "bg-blue-700 text-white"
                              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {effectiveSectionIdForFilter
                            ? "Trong chương này"
                            : `Theo chương chọn (${composerSectionIds.length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setBankScope("course")}
                        className={`h-8 rounded-md px-2.5 text-xs font-semibold transition ${
                          bankScope === "course"
                            ? "bg-blue-700 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        Trong khóa học này
                      </button>
                      <button
                        type="button"
                        onClick={() => setBankScope("all")}
                        className={`h-8 rounded-md px-2.5 text-xs font-semibold transition ${
                          bankScope === "all"
                            ? "bg-blue-700 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        Tất cả ngân hàng
                      </button>
                    </div>

                    {bankScope === "section" && !effectiveSectionIdForFilter && sections.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {sections.map((sec) => {
                          const picked = composerSectionIds.includes(sec.sectionId);
                          return (
                            <button
                              key={sec.sectionId}
                              type="button"
                              onClick={() =>
                                setComposerSectionIds((prev) =>
                                  picked
                                    ? prev.filter((id) => id !== sec.sectionId)
                                    : [...prev, sec.sectionId],
                                )
                              }
                              className={`inline-flex h-7 items-center rounded border px-2 text-[11px] font-medium transition ${
                                picked
                                  ? "border-blue-700 bg-blue-50 font-semibold text-blue-700"
                                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              Chương {sec.sortOrder}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="max-h-72 divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white/80">
                      {loadingBank ? (
                        <div className="p-4 text-xs text-slate-500">
                          Đang tải ngân hàng câu hỏi...
                        </div>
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
                                  {q.sourceSectionTitle && (
                                    <span className="truncate text-[11px] font-medium text-blue-700">
                                      · {q.sourceSectionTitle}
                                    </span>
                                  )}
                                  {q.sourceLessonTitle && (
                                    <span className="truncate text-[11px] text-slate-500">
                                      → {q.sourceLessonTitle}
                                    </span>
                                  )}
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-800">
                        Câu hỏi trong đề ({assignedQuestions.length})
                      </p>
                      {assignedQuestions.length > 0 && (
                        <span className="text-xs font-medium text-slate-600 tabular-nums">
                          Tổng{" "}
                          <strong className="font-semibold text-blue-700">
                            {Number(
                              assignedQuestions.reduce((sum, x) => sum + (Number(x.score) || 0), 0).toFixed(2),
                            )}
                          </strong>{" "}
                          điểm
                        </span>
                      )}
                    </div>
                    <div className="max-h-80 divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white/80">
                      {assignedQuestions.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500">
                          Chưa có câu hỏi nào. Hãy tích chọn bên trái hoặc chuyển sang tab Bốc đề
                          theo ma trận.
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
                              <div
                                className={`inline-flex h-8 items-center overflow-hidden rounded-md border border-slate-200 bg-white transition-colors focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-700/15 ${
                                  isLockedByAttempts ? "bg-slate-100 opacity-75" : ""
                                }`}
                              >
                                <input
                                  type="number"
                                  min={0.5}
                                  max={100}
                                  step={0.5}
                                  disabled={isLockedByAttempts}
                                  aria-label={`Điểm câu ${idx + 1}`}
                                  title="Điểm của câu hỏi này trong đề"
                                  value={item.score}
                                  onChange={(e) => {
                                    const val = Math.max(0.5, Number(e.target.value) || 1);
                                    setAssignedQuestions((prev) =>
                                      prev.map((x) =>
                                        x.questionId === item.questionId ? { ...x, score: val } : x,
                                      ),
                                    );
                                  }}
                                  className="h-full w-12 bg-transparent px-1.5 text-center text-xs font-semibold text-slate-900 tabular-nums focus:outline-none disabled:cursor-not-allowed"
                                />
                                <span className="border-l border-slate-200 bg-slate-50/80 px-1.5 py-1 text-[11px] font-medium text-slate-500 select-none">
                                  điểm
                                </span>
                              </div>
                              {!isLockedByAttempts && (
                                <button
                                  type="button"
                                  aria-label={`Gỡ câu ${idx + 1}`}
                                  title={`Gỡ câu ${idx + 1}`}
                                  onClick={() =>
                                    setAssignedQuestions((prev) =>
                                      prev.filter((x) => x.questionId !== item.questionId),
                                    )
                                  }
                                  className="inline-flex h-8 w-7 items-center justify-center rounded-md font-semibold text-red-600 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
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
  );
}
