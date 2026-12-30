"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminConfirmDialog,
  AdminCourseStudentsTab,
  AdminEmptyState,
  AdminExamSessionModal,
  AdminInput,
  AdminLessonQuestionPickerModal,
  AdminModal,
  AdminRowActionMenu,
  AdminSelect,
  AdminTableSkeleton,
  IconAlertTriangle,
  IconBookOpen,
  IconCopy,
  IconExternalLink,
  IconPlus,
  useAdminToast,
  type AdminBadgeVariant,
  type PickerLessonOption,
} from "@/components/admin";
import { getAssessmentTypeMeta, getSessionStateMeta } from "@/lib/examSession";
import {
  formatDateTime,
  formatDuration,
  formatFileSize,
  formatLessonTitle,
  getCourseStatusLabel,
  parseApiError,
  readVideoDurationSeconds,
} from "@/lib/format";
import { courseService, quizService } from "@/services";
import type {
  AdminCourseContentResponse,
  AdminQuizListItemResponse,
  CourseStatus,
  ResourceType,
  VideoSourceType,
} from "@/types";

interface SectionModalState {
  mode: "create" | "edit";
  sectionId?: number;
  title: string;
  sortOrder: number;
  isActive: boolean;
}

interface LessonModalState {
  mode: "create" | "edit";
  lessonId?: number;
  sectionId: number;
  title: string;
  description: string;
  objectives: string;
  transcriptText: string;
  videoSourceType: VideoSourceType;
  videoUrl: string;
  videoFile: File | null;
  durationSeconds: number;
  sortOrder: number;
  isPreview: boolean;
  isCountedForProgress: boolean;
  isActive: boolean;
  isStructureLocked: boolean;
}

interface ResourceModalState {
  lessonId: number;
  lessonTitle: string;
  fileName: string;
  resourceType: ResourceType;
  externalUrl: string;
  resourceFile: File | null;
}

type ConfirmDialogState =
  | { type: "clone" }
  | { type: "deleteSection"; sectionId: number; title: string }
  | { type: "deleteLesson"; lessonId: number; title: string }
  | { type: "deleteResource"; resourceId: number; fileName: string }
  | { type: "deleteExamSession"; quizId: number; title: string }
  | null;

interface ExamModalTriggerState {
  open: boolean;
  quizId: number | null;
  initialTab: "config" | "questions";
  defaultSectionId: number | null;
}

function getCourseStatusVariant(status: string): AdminBadgeVariant {
  if (status === "Published") return "emerald";
  if (status === "Hidden") return "neutral";
  return "amber";
}

type CourseContentTab = "curriculum" | "students";

function AdminCourseContentPageInner() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useAdminToast();
  const courseId = Number(params?.courseId);

  const tabParam = searchParams.get("tab");
  const activeTab: CourseContentTab = tabParam === "students" ? "students" : "curriculum";

  const handleSelectTab = useCallback(
    (nextTab: CourseContentTab) => {
      const nextUrl =
        nextTab === "students"
          ? `/admin/courses/${courseId}/content?tab=students`
          : `/admin/courses/${courseId}/content?tab=curriculum`;
      router.replace(nextUrl, { scroll: false });
    },
    [courseId, router],
  );

  const [content, setContent] = useState<AdminCourseContentResponse | null>(null);
  const [courseExams, setCourseExams] = useState<AdminQuizListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyExamId, setBusyExamId] = useState<number | null>(null);
  const [examModal, setExamModal] = useState<ExamModalTriggerState>({
    open: false,
    quizId: null,
    initialTab: "config",
    defaultSectionId: null,
  });
  const [questionPicker, setQuestionPicker] = useState<{
    open: boolean;
    lessonId: number | null;
  }>({ open: false, lessonId: null });
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error" | "info";
    message: string;
    details?: string[];
  } | null>(null);

  const [sectionModal, setSectionModal] = useState<SectionModalState | null>(null);
  const [lessonModal, setLessonModal] = useState<LessonModalState | null>(null);
  const [resourceModal, setResourceModal] = useState<ResourceModalState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(null);
  const [autoDetectedDuration, setAutoDetectedDuration] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [cloning, setCloning] = useState(false);

  const loadCourseExams = useCallback(async () => {
    if (!courseId || Number.isNaN(courseId)) return;
    try {
      const res = await quizService.getAdminQuizzes({ courseId });
      setCourseExams(res.items);
    } catch {
      // Không chặn trang nội dung bài học nếu tải phụ danh sách đợt thi gặp lỗi
    }
  }, [courseId]);

  const loadContent = useCallback(async () => {
    if (!courseId || Number.isNaN(courseId)) return;
    setLoading(true);
    try {
      const [data, examsRes] = await Promise.all([
        courseService.getCourseContent(courseId),
        quizService.getAdminQuizzes({ courseId }).catch(() => null),
      ]);
      setContent(data);
      if (examsRes) {
        setCourseExams(examsRes.items);
      }
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải nội dung chương trình học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadContent();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadContent]);

  async function executeCloneCourse() {
    if (!content) return;
    setCloning(true);
    setFeedback(null);
    try {
      const cloned = await courseService.cloneCourse(content.courseId);
      setConfirmState(null);
      toast.success(`Đã nhân bản thành công "${cloned.title}". Đang mở bản nháp mới...`);
      router.push(`/admin/courses/${cloned.courseId}/content`);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể nhân bản khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setCloning(false);
    }
  }

  async function handleChangeCourseStatus(newStatus: CourseStatus) {
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.changeCourseStatus(courseId, { status: newStatus });
      const msg =
        newStatus === "Published"
          ? "Đã xuất bản khóa học công khai."
          : "Đã ẩn khóa học khỏi danh mục công khai.";
      toast.success(msg);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thay đổi trạng thái khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  // ==================== SECTION ACTIONS ====================

  function openCreateSection() {
    const nextOrder = content
      ? content.sections.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1
      : 1;
    setSectionModal({ mode: "create", title: "", sortOrder: nextOrder, isActive: true });
  }

  function openEditSection(sec: {
    sectionId: number;
    title: string;
    sortOrder: number;
    isActive: boolean;
  }) {
    setSectionModal({
      mode: "edit",
      sectionId: sec.sectionId,
      title: sec.title,
      sortOrder: sec.sortOrder,
      isActive: sec.isActive,
    });
  }

  async function handleSaveSection(e: FormEvent) {
    e.preventDefault();
    if (!sectionModal) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (sectionModal.mode === "create") {
        await courseService.createSection(courseId, {
          title: sectionModal.title.trim(),
          sortOrder: sectionModal.sortOrder,
          isActive: sectionModal.isActive,
        });
        toast.success("Đã thêm chương học mới.");
      } else if (sectionModal.sectionId) {
        await courseService.updateSection(sectionModal.sectionId, {
          title: sectionModal.title.trim(),
          sortOrder: sectionModal.sortOrder,
          isActive: sectionModal.isActive,
        });
        toast.success("Đã cập nhật chương học.");
      }
      setSectionModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu chương học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  async function executeDeleteSection(sectionId: number, title: string) {
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteSection(sectionId);
      setConfirmState(null);
      toast.success(`Đã xóa chương "${title}".`);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa chương học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  // ==================== LESSON ACTIONS ====================

  function openCreateLesson(sectionId: number) {
    const sec = content?.sections.find((s) => s.sectionId === sectionId);
    const nextOrder = sec
      ? sec.lessons.reduce((max, l) => Math.max(max, l.sortOrder), 0) + 1
      : 1;
    setAutoDetectedDuration(null);
    setLessonModal({
      mode: "create",
      sectionId,
      title: "",
      description: "",
      objectives: "",
      transcriptText: "",
      videoSourceType: "Upload",
      videoUrl: "",
      videoFile: null,
      durationSeconds: 0,
      sortOrder: nextOrder,
      isPreview: false,
      isCountedForProgress: true,
      isActive: true,
      isStructureLocked: false,
    });
  }

  async function openEditLesson(lessonId: number) {
    setFeedback(null);
    setAutoDetectedDuration(null);
    try {
      const detail = await courseService.getLesson(lessonId);
      setLessonModal({
        mode: "edit",
        lessonId: detail.lessonId,
        sectionId: detail.sectionId,
        title: detail.title,
        description: detail.description ?? "",
        objectives: detail.objectives ?? "",
        transcriptText: detail.transcriptText ?? "",
        videoSourceType: detail.videoSourceType,
        videoUrl: detail.videoUrl ?? "",
        videoFile: null,
        durationSeconds: detail.durationSeconds,
        sortOrder: detail.sortOrder,
        isPreview: detail.isPreview,
        isCountedForProgress: detail.isCountedForProgress,
        isActive: detail.isActive,
        isStructureLocked: detail.isStructureLocked,
      });
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải thông tin bài học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    }
  }

  async function handleSelectLessonVideoFile(file: File | null) {
    setAutoDetectedDuration(null);
    setLessonModal((prev) => (prev ? { ...prev, videoFile: file } : prev));
    if (!file) {
      return;
    }

    const detected = await readVideoDurationSeconds(file);
    if (detected && detected > 0) {
      setLessonModal((prev) => {
        if (!prev || prev.videoFile !== file) {
          return prev;
        }
        // Chỉ tự điền nếu người dùng đang để thời lượng bằng 0
        if (prev.durationSeconds === 0) {
          setAutoDetectedDuration(detected);
          return { ...prev, durationSeconds: detected };
        }
        return prev;
      });
    }
  }

  async function handleSaveLesson(e: FormEvent) {
    e.preventDefault();
    if (!lessonModal) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        sectionId: lessonModal.sectionId,
        title: lessonModal.title.trim(),
        description: lessonModal.description.trim() || null,
        objectives: lessonModal.objectives.trim() || null,
        transcriptText: lessonModal.transcriptText.trim() || null,
        videoSourceType: lessonModal.videoSourceType,
        videoUrl:
          lessonModal.videoSourceType === "Upload"
            ? lessonModal.videoUrl || null
            : lessonModal.videoUrl.trim() || null,
        videoFile: lessonModal.videoSourceType === "Upload" ? lessonModal.videoFile : null,
        durationSeconds: Math.max(0, Number(lessonModal.durationSeconds) || 0),
        sortOrder: Math.max(1, Number(lessonModal.sortOrder) || 1),
        isPreview: lessonModal.isPreview,
        isCountedForProgress: lessonModal.isCountedForProgress,
        isActive: lessonModal.isActive,
      };

      if (lessonModal.mode === "create") {
        await courseService.createLesson(payload);
        toast.success("Đã thêm bài học mới thành công.");
      } else if (lessonModal.lessonId) {
        await courseService.updateLesson(lessonModal.lessonId, payload);
        toast.success("Đã cập nhật bài học thành công.");
      }
      setLessonModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu bài học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  async function executeDeleteLesson(lessonId: number, title: string) {
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteLesson(lessonId);
      setConfirmState(null);
      toast.success(`Đã xóa bài học "${title}".`);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa bài học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  // ==================== RESOURCE ACTIONS ====================

  async function handleSaveResource(e: FormEvent) {
    e.preventDefault();
    if (!resourceModal) return;
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.addLessonResource(resourceModal.lessonId, {
        fileName: resourceModal.fileName.trim(),
        resourceType: resourceModal.resourceType,
        externalUrl: resourceModal.externalUrl.trim() || null,
        resourceFile: resourceModal.resourceFile,
      });
      toast.success("Đã đính kèm tài liệu vào bài học.");
      setResourceModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thêm tài liệu đính kèm.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  async function executeDeleteResource(resourceId: number, fileName: string) {
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteLessonResource(resourceId);
      setConfirmState(null);
      toast.success(`Đã xóa tài liệu "${fileName}".`);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa tài liệu.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
      toast.error(parsed.message);
    } finally {
      setSaving(false);
    }
  }

  // ==================== EXAM SESSION ACTIONS ====================

  function openCreateExamForSection(sectionId: number | null) {
    setExamModal({
      open: true,
      quizId: null,
      initialTab: "config",
      defaultSectionId: sectionId,
    });
  }

  function openEditExam(quizId: number, tab: "config" | "questions" = "config") {
    setExamModal({
      open: true,
      quizId,
      initialTab: tab,
      defaultSectionId: null,
    });
  }

  async function handleQuickToggleExamStatus(item: AdminQuizListItemResponse) {
    const nextStatus = item.status === "Published" ? "Archived" : "Published";
    setBusyExamId(item.quizId);
    try {
      await quizService.changeAdminQuizStatus(item.quizId, nextStatus);
      toast.success(
        nextStatus === "Published"
          ? `Đã xuất bản đợt đánh giá "${item.title}".`
          : `Đã đóng (lưu trữ) đợt đánh giá "${item.title}".`,
      );
      await loadCourseExams();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể thay đổi trạng thái đợt đánh giá.").message);
    } finally {
      setBusyExamId(null);
    }
  }

  async function handleCloneExamSession(quizId: number) {
    setBusyExamId(quizId);
    try {
      const cloned = await quizService.cloneAdminQuiz(quizId);
      toast.success(`Đã nhân bản thành "${cloned.title}" (Bản nháp).`);
      await loadCourseExams();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể nhân bản đợt đánh giá.").message);
    } finally {
      setBusyExamId(null);
    }
  }

  async function executeDeleteExamSession(quizId: number, title: string) {
    setSaving(true);
    setBusyExamId(quizId);
    try {
      await quizService.deleteAdminQuiz(quizId);
      setConfirmState(null);
      toast.success(`Đã xóa đợt đánh giá "${title}".`);
      await loadCourseExams();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa đợt đánh giá.").message);
    } finally {
      setSaving(false);
      setBusyExamId(null);
    }
  }

  const { examsBySectionId, courseLevelExams } = useMemo(() => {
    const sectionIds = new Set((content?.sections ?? []).map((s) => s.sectionId));
    const grouped = new Map<number, AdminQuizListItemResponse[]>();
    const courseWide: AdminQuizListItemResponse[] = [];

    for (const exam of courseExams) {
      if (exam.sectionId && sectionIds.has(exam.sectionId)) {
        const list = grouped.get(exam.sectionId) ?? [];
        list.push(exam);
        grouped.set(exam.sectionId, list);
      } else {
        courseWide.push(exam);
      }
    }

    return { examsBySectionId: grouped, courseLevelExams: courseWide };
  }, [content?.sections, courseExams]);

  async function handleConfirmDialogAction() {
    if (!confirmState) return;
    if (confirmState.type === "clone") {
      await executeCloneCourse();
    } else if (confirmState.type === "deleteSection") {
      await executeDeleteSection(confirmState.sectionId, confirmState.title);
    } else if (confirmState.type === "deleteLesson") {
      await executeDeleteLesson(confirmState.lessonId, confirmState.title);
    } else if (confirmState.type === "deleteResource") {
      await executeDeleteResource(confirmState.resourceId, confirmState.fileName);
    } else if (confirmState.type === "deleteExamSession") {
      await executeDeleteExamSession(confirmState.quizId, confirmState.title);
    }
  }

  function renderExamSessionRow(item: AdminQuizListItemResponse) {
    const typeMeta = getAssessmentTypeMeta(item.assessmentType);
    const stateMeta = getSessionStateMeta(item.sessionState);
    const isBusy = busyExamId === item.quizId;

    return (
      <div
        key={item.quizId}
        className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-blue-50/35 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <AdminBadge variant={typeMeta.variant}>{typeMeta.label}</AdminBadge>
            <AdminBadge variant={stateMeta.variant} dot>
              {stateMeta.label}
            </AdminBadge>
            {item.isRequiredForCertificate && (
              <AdminBadge variant="amber">Bắt buộc chứng chỉ</AdminBadge>
            )}
            {!item.sectionId && (item.sourceSectionIds?.length ?? 0) > 0 && (
              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                Tổng hợp {item.sourceSectionIds!.length} chương
              </span>
            )}
            {item.lessonTitle && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                {/^\s*bài\s+\d+/i.test(item.lessonTitle)
                  ? item.lessonTitle
                  : `Bài: ${item.lessonTitle}`}
              </span>
            )}
          </div>

          <Link
            href={`/admin/quizzes/${item.quizId}/results`}
            className="font-heading block text-sm font-semibold text-slate-900 transition-colors hover:text-blue-700"
          >
            {item.title}
          </Link>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              <strong className="text-slate-900">{item.questionCount}</strong> câu hỏi
            </span>
            <span className="text-slate-300">·</span>
            <span>
              {item.durationMinutes ? `${item.durationMinutes} phút` : "Không giới hạn thời gian"}
            </span>
            <span className="text-slate-300">·</span>
            <span>Đạt ≥ {item.passScore}%</span>
            <span className="text-slate-300">·</span>
            <span>
              {item.maxAttempts > 0 ? `Tối đa ${item.maxAttempts} lượt` : "Không giới hạn lượt"}
            </span>
            <span className="text-slate-300">·</span>
            <span>
              <strong className="text-slate-900">{item.participatedStudentCount}</strong> thí sinh (
              {item.attemptCount} lượt)
              {item.participatedStudentCount > 0 ? ` · Đạt ${item.passRatePercent}%` : ""}
            </span>
          </div>

          {(item.openAt || item.closeAt) && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              Lịch mở: {item.openAt ? formatDateTime(item.openAt) : "Mở ngay"} · Đóng:{" "}
              {item.closeAt ? formatDateTime(item.closeAt) : "Không giới hạn"}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Link
            href={`/admin/quizzes/${item.quizId}/results`}
            className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white/85 px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-700/50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8"
          >
            Kết quả
          </Link>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => openEditExam(item.quizId, "questions")}
            className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white/85 px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8"
          >
            Soạn đề
          </button>

          <AdminRowActionMenu
            ariaLabel={`Thao tác đợt đánh giá ${item.title}`}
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
                  Xem kết quả &amp; Thí sinh
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    openEditExam(item.quizId, "config");
                  }}
                  className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sửa quy chế đợt thi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    openEditExam(item.quizId, "questions");
                  }}
                  className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                >
                  Dựng đề &amp; Bốc câu hỏi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    void handleCloneExamSession(item.quizId);
                  }}
                  className="block w-full px-3 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                >
                  Nhân bản sang đợt mới
                </button>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    void handleQuickToggleExamStatus(item);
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
                    setConfirmState({
                      type: "deleteExamSession",
                      quizId: item.quizId,
                      title: item.title,
                    });
                  }}
                  className="block w-full px-3 py-2 text-left font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Xóa đợt đánh giá
                </button>
              </div>
            )}
          </AdminRowActionMenu>
        </div>
      </div>
    );
  }

  if (loading && !content) {
    return <AdminTableSkeleton rows={5} columns={4} />;
  }

  if (!content) {
    return (
      <div className="space-y-4">
        <AlertMessage variant="error" message="Không tìm thấy khóa học." />
        <Link
          href="/admin/courses"
          className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Quay lại danh sách khóa học
        </Link>
      </div>
    );
  }

  const enrolledCount = content.enrolledCount ?? (content.hasEnrollments ? 1 : 0);
  const completedCount = content.completedCount ?? 0;
  const inProgressCount = content.inProgressCount ?? Math.max(0, enrolledCount - completedCount);
  const isEnrolledLocked = enrolledCount > 0;
  const totalCourseQuestions = content.sections.reduce(
    (sum, s) => sum + s.lessons.reduce((lSum, l) => lSum + (l.questionCount ?? 0), 0),
    0,
  );
  const pickerLessonOptions: PickerLessonOption[] = content.sections.flatMap((s) =>
    s.lessons.map((l) => ({
      lessonId: l.lessonId,
      lessonTitle: l.title,
      sectionTitle: s.title,
      sectionOrder: s.sortOrder,
      lessonOrder: l.sortOrder,
    })),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <AdminCard className="p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {content.courseTitle}
              </h1>
              <AdminBadge variant={getCourseStatusVariant(content.courseStatus)} dot>
                {getCourseStatusLabel(content.courseStatus)}
              </AdminBadge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>
                Số bài học tính tiến độ:{" "}
                <strong className="text-blue-700 tabular-nums">
                  {content.activeCountedLessonsCount}
                </strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Tổng số chương:{" "}
                <strong className="text-slate-900 tabular-nums">{content.sections.length}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Học viên đăng ký:{" "}
                <strong className="text-slate-900 tabular-nums">{enrolledCount}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Câu hỏi đã gắn:{" "}
                <strong className="text-amber-700 tabular-nums">{totalCourseQuestions}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Đợt thi &amp; đánh giá:{" "}
                <strong className="text-blue-700 tabular-nums">{courseExams.length}</strong>
              </span>
              {isEnrolledLocked && (
                <AdminBadge variant="amber">Khóa cấu trúc</AdminBadge>
              )}
            </div>
          </div>

          {/* Fixed course-level actions: luôn cố định 1 vị trí trên cả 2 tab */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              href="/admin/courses"
              className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white sm:h-9"
            >
              ← Danh sách
            </Link>
            <Link
              href={`/admin/courses/${content.courseId}/edit`}
              className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white sm:h-9"
            >
              Sửa khóa học
            </Link>
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              loading={cloning}
              onClick={() => setConfirmState({ type: "clone" })}
            >
              <IconCopy className="h-3.5 w-3.5 text-blue-700" />
              <span>Nhân bản</span>
            </AdminButton>
            {content.courseStatus !== "Published" ? (
              <AdminButton
                type="button"
                variant="success"
                size="sm"
                loading={saving}
                onClick={() => void handleChangeCourseStatus("Published")}
              >
                Xuất bản khóa học
              </AdminButton>
            ) : (
              <AdminButton
                type="button"
                variant="warning"
                size="sm"
                loading={saving}
                onClick={() => void handleChangeCourseStatus("Hidden")}
              >
                Ẩn khóa học
              </AdminButton>
            )}
          </div>
        </div>

        {/* 2-Tab Navigation Bar + Tab-specific actions (chiều cao cố định 0px shift) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/75 pt-4">
          <div
            role="tablist"
            aria-label="Phân khu quản lý khóa học"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                handleSelectTab(activeTab === "curriculum" ? "students" : "curriculum");
              }
            }}
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              id="course-tab-curriculum"
              aria-selected={activeTab === "curriculum"}
              aria-controls="course-panel-curriculum"
              onClick={() => handleSelectTab("curriculum")}
              className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === "curriculum"
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-white/75 text-slate-700 hover:bg-white hover:text-slate-900"
              }`}
            >
              <span>Nội dung bài học</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  activeTab === "curriculum"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {content.sections.length} chương
              </span>
            </button>

            <button
              type="button"
              role="tab"
              id="course-tab-students"
              aria-selected={activeTab === "students"}
              aria-controls="course-panel-students"
              onClick={() => handleSelectTab("students")}
              className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === "students"
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-white/75 text-slate-700 hover:bg-white hover:text-slate-900"
              }`}
            >
              <span>Học viên &amp; Thông báo</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  activeTab === "students"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {enrolledCount}
              </span>
            </button>
          </div>

          {activeTab === "curriculum" && (
            <div className="flex flex-wrap items-center gap-2">
              {pickerLessonOptions.length > 0 && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setQuestionPicker({
                      open: true,
                      lessonId: pickerLessonOptions[0].lessonId,
                    })
                  }
                >
                  <span>Chọn câu hỏi từ kho ({totalCourseQuestions})</span>
                </AdminButton>
              )}
              {content.sections.length > 0 && (
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isEnrolledLocked}
                  title={
                    isEnrolledLocked
                      ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                      : undefined
                  }
                  onClick={() => openCreateLesson(content.sections[0].sectionId)}
                >
                  <IconPlus className="h-3.5 w-3.5" />
                  <span>Thêm bài học</span>
                </AdminButton>
              )}
              <AdminButton
                type="button"
                variant="primary"
                size="sm"
                disabled={isEnrolledLocked}
                title={
                  isEnrolledLocked
                    ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                    : undefined
                }
                onClick={openCreateSection}
              >
                <IconPlus className="h-3.5 w-3.5" />
                <span>Thêm chương</span>
              </AdminButton>
            </div>
          )}
        </div>
      </AdminCard>

      {feedback && (
        <AlertMessage
          variant={feedback.variant}
          message={feedback.message}
          details={feedback.details}
          onClose={() => setFeedback(null)}
        />
      )}

      {activeTab === "students" ? (
        <div role="tabpanel" id="course-panel-students" aria-labelledby="course-tab-students">
          <AdminCourseStudentsTab
            courseId={content.courseId}
            courseTitle={content.courseTitle}
            onEnrollmentCountChange={() => void loadContent()}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="course-panel-curriculum"
          aria-labelledby="course-tab-curriculum"
          className="space-y-6"
        >
          {/* Enrolled Course Structure Protection Banner */}
          {isEnrolledLocked && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50/90 px-5 py-4 text-sm text-amber-950">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                  <IconAlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-amber-950">
                    Bảo vệ khung chương trình khóa học đang có học viên
                  </p>
                  <p className="text-xs leading-relaxed text-amber-900">
                    Khóa học này đã có <strong>{enrolledCount}</strong> học viên đăng ký (
                    <strong>{inProgressCount}</strong> đang học · <strong>{completedCount}</strong> đã hoàn thành). Để tránh ảnh hưởng tiến độ người học, hệ thống khóa thêm/xóa/sắp xếp lại chương &amp; bài học. Hãy bấm{" "}
                    <strong>Nhân bản sang phiên bản mới</strong> để cập nhật giáo trình và ẩn bản cũ.
                  </p>
                </div>
              </div>
              <AdminButton
                type="button"
                variant="primary"
                size="sm"
                loading={cloning}
                onClick={() => setConfirmState({ type: "clone" })}
              >
                <IconCopy className="h-4 w-4" />
                <span>Nhân bản sang phiên bản mới</span>
              </AdminButton>
            </div>
          )}

          {content.activeCountedLessonsCount === 0 && content.courseStatus !== "Published" && (
            <AlertMessage
              variant="warning"
              message="Khóa học cần có ít nhất 1 bài học đang hoạt động (thuộc chương đang hoạt động) và được tính vào tiến độ mới có thể xuất bản công khai."
            />
          )}

          {/* Sections & Lessons Tree */}
          {content.sections.length === 0 ? (
        <AdminEmptyState
          icon={<IconBookOpen className="h-6 w-6" />}
          title="Khóa học chưa có chương học nào"
          description="Hãy tạo chương học đầu tiên, sau đó tải lên video bài giảng và tài liệu đính kèm."
          action={
            <AdminButton type="button" variant="primary" size="sm" onClick={openCreateSection}>
              <IconPlus className="h-4 w-4" />
              <span>Tạo chương đầu tiên</span>
            </AdminButton>
          }
        />
      ) : (
        <div className="space-y-4">
          {content.sections.map((section) => {
            const sectionExams = examsBySectionId.get(section.sectionId) ?? [];
            return (
            <AdminCard key={section.sectionId} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-blue-700 px-2.5 py-0.5 text-xs font-bold text-white">
                    Chương {section.sortOrder}
                  </span>
                  <h2 className="font-heading text-sm font-bold text-slate-900">
                    {section.title.replace(/^\s*chương\s+\d+\s*[:.\-–—]\s*/i, "") || section.title}
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    ({section.lessons.length} bài · {sectionExams.length} đợt thi)
                  </span>
                  {!section.isActive && <AdminBadge variant="neutral">Đang ẩn</AdminBadge>}
                  {section.hasProgressRecords && (
                    <AdminBadge variant="indigo">Đã khóa cấu trúc</AdminBadge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    disabled={isEnrolledLocked}
                    title={
                      isEnrolledLocked
                        ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                        : undefined
                    }
                    onClick={() => openCreateLesson(section.sectionId)}
                  >
                    <IconPlus className="h-3.5 w-3.5 text-blue-700" />
                    <span>Bài học</span>
                  </AdminButton>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => openCreateExamForSection(section.sectionId)}
                  >
                    <IconPlus className="h-3.5 w-3.5 text-blue-700" />
                    <span>Thi quá trình</span>
                  </AdminButton>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => openEditSection(section)}
                  >
                    Sửa chương
                  </AdminButton>
                  {!section.hasProgressRecords && !isEnrolledLocked && (
                    <AdminButton
                      type="button"
                      variant="dangerSoft"
                      size="xs"
                      disabled={saving}
                      onClick={() =>
                        setConfirmState({
                          type: "deleteSection",
                          sectionId: section.sectionId,
                          title: section.title,
                        })
                      }
                    >
                      Xóa
                    </AdminButton>
                  )}
                </div>
              </div>

              {section.lessons.length === 0 ? (
                <div className="px-5 py-6 text-center text-xs text-slate-500">
                  Chưa có bài học nào trong chương này.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {section.lessons.map((lesson) => (
                    <div
                      key={lesson.lessonId}
                      className="space-y-3 px-5 py-4 transition hover:bg-slate-50/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold text-slate-900">
                            {formatLessonTitle(lesson.sortOrder, lesson.title)}
                          </span>
                          <AdminBadge variant="neutral">{lesson.videoSourceType}</AdminBadge>
                          <span className="text-xs text-slate-500 tabular-nums">
                            ({formatDuration(lesson.durationSeconds)})
                          </span>
                          {lesson.isPreview && <AdminBadge variant="indigo">Preview</AdminBadge>}
                          {lesson.isCountedForProgress && (
                            <AdminBadge variant="emerald">Tính tiến độ</AdminBadge>
                          )}
                          {!lesson.isActive && <AdminBadge variant="neutral">Ẩn</AdminBadge>}
                          {lesson.hasProgressRecords && (
                            <AdminBadge variant="sky">Có tiến độ HV</AdminBadge>
                          )}
                          <AdminBadge variant={(lesson.questionCount ?? 0) > 0 ? "amber" : "neutral"}>
                            {lesson.questionCount ?? 0} câu hỏi
                          </AdminBadge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="xs"
                            onClick={() =>
                              setQuestionPicker({
                                open: true,
                                lessonId: lesson.lessonId,
                              })
                            }
                          >
                            Chọn câu hỏi ({lesson.questionCount ?? 0})
                          </AdminButton>
                          <Link
                            href={`/learn/${content.courseId}/${lesson.lessonId}`}
                            target="_blank"
                            className="inline-flex h-9 items-center gap-1 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 sm:h-7"
                          >
                            <IconExternalLink className="h-3 w-3" />
                            <span>Xem thử</span>
                          </Link>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="xs"
                            onClick={() =>
                              setResourceModal({
                                lessonId: lesson.lessonId,
                                lessonTitle: lesson.title,
                                fileName: "",
                                resourceType: "PDF",
                                externalUrl: "",
                                resourceFile: null,
                              })
                            }
                          >
                            + Tài liệu ({lesson.resourceCount})
                          </AdminButton>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            size="xs"
                            onClick={() => void openEditLesson(lesson.lessonId)}
                          >
                            Sửa
                          </AdminButton>
                          {!lesson.hasProgressRecords && !isEnrolledLocked && (
                            <AdminButton
                              type="button"
                              variant="dangerSoft"
                              size="xs"
                              disabled={saving}
                              onClick={() =>
                                setConfirmState({
                                  type: "deleteLesson",
                                  lessonId: lesson.lessonId,
                                  title: lesson.title,
                                })
                              }
                            >
                              Xóa
                            </AdminButton>
                          )}
                        </div>
                      </div>

                      {/* Mục tiêu & nội dung ngắn của bài học */}
                      {(lesson.objectives || lesson.description) && (
                        <div className="ml-4 space-y-1 border-l-2 border-blue-700/30 pl-3 text-xs text-slate-700">
                          {lesson.objectives && (
                            <p className="line-clamp-2">
                              <strong className="text-slate-900">Mục tiêu đạt được:</strong>{" "}
                              {lesson.objectives.replace(/\n+/g, " · ")}
                            </p>
                          )}
                          {lesson.description && (
                            <p className="line-clamp-2">
                              <strong className="text-slate-900">Nội dung học:</strong>{" "}
                              {lesson.description}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Resources List */}
                      {lesson.resources.length > 0 && (
                        <div className="ml-4 rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Tài liệu đính kèm ({lesson.resources.length})
                          </p>
                          <ul className="space-y-1.5">
                            {lesson.resources.map((res) => (
                              <li
                                key={res.resourceId}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <AdminBadge variant="neutral">{res.resourceType}</AdminBadge>
                                  <a
                                    href={res.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-blue-700 hover:underline"
                                  >
                                    {res.fileName}
                                  </a>
                                  {res.fileSizeBytes && (
                                    <span className="text-slate-400">
                                      ({formatFileSize(res.fileSizeBytes)})
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    setConfirmState({
                                      type: "deleteResource",
                                      resourceId: res.resourceId,
                                      fileName: res.fileName,
                                    })
                                  }
                                  className="text-xs font-semibold text-red-600 transition hover:underline disabled:opacity-50"
                                >
                                  Xóa
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Khu vực Thi quá trình & Đánh giá gắn trực tiếp trong Chương (phẳng, không lồng card) */}
              <div className="border-t border-slate-200/80">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50/40 px-5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Thi quá trình &amp; Đánh giá chương
                    </span>
                    <span className="rounded bg-blue-100/80 px-1.5 py-0.5 text-[11px] font-bold text-blue-800 tabular-nums">
                      {sectionExams.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateExamForSection(section.sectionId)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-white/90 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    <IconPlus className="h-3.5 w-3.5" />
                    <span>Thêm thi quá trình</span>
                  </button>
                </div>

                {sectionExams.length === 0 ? (
                  <div className="bg-white/30 px-5 py-3 text-xs text-slate-500">
                    Chưa có bài thi quá trình nào gắn với chương này.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/70 bg-white/40">
                    {sectionExams.map((exam) => renderExamSessionRow(exam))}
                  </div>
                )}
              </div>
            </AdminCard>
            );
          })}

          {/* Khối Thi cuối khóa & Đánh giá chung toàn khóa */}
          <AdminCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  Toàn khóa
                </span>
                <h2 className="font-heading text-sm font-bold text-slate-900">
                  Thi cuối khóa &amp; Đánh giá toàn khóa
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  ({courseLevelExams.length} đợt)
                </span>
              </div>

              <AdminButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => openCreateExamForSection(null)}
              >
                <IconPlus className="h-3.5 w-3.5 text-blue-700" />
                <span>Thêm thi cuối khóa</span>
              </AdminButton>
            </div>

            {courseLevelExams.length === 0 ? (
              <div className="px-5 py-4 text-xs text-slate-500">
                Chưa có đợt thi cuối khóa (hoặc đánh giá đầu vào) cho toàn khóa học. Bạn có thể bấm{" "}
                <strong>Thêm thi cuối khóa</strong> để tổng hợp đề từ tất cả hoặc một số chương trong khóa.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 bg-white/40">
                {courseLevelExams.map((exam) => renderExamSessionRow(exam))}
              </div>
            )}
          </AdminCard>
        </div>
      )}
        </div>
      )}

      {/* ==================== MODAL: SECTION ==================== */}
      <AdminModal
        open={sectionModal !== null}
        onClose={() => {
          if (!saving) setSectionModal(null);
        }}
        title={sectionModal?.mode === "create" ? "Thêm chương học mới" : "Chỉnh sửa chương học"}
        maxWidthClass="max-w-lg"
      >
        {sectionModal && (
          <form onSubmit={handleSaveSection} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tên chương *
              </label>
              <AdminInput
                type="text"
                required
                maxLength={200}
                value={sectionModal.title}
                onChange={(e) => setSectionModal({ ...sectionModal, title: e.target.value })}
                placeholder="Ví dụ: Chương 1 - Phát âm chuẩn nền tảng"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Thứ tự sắp xếp *
              </label>
              <AdminInput
                type="number"
                min={1}
                max={9999}
                required
                disabled={isEnrolledLocked}
                value={sectionModal.sortOrder}
                onChange={(e) =>
                  setSectionModal({ ...sectionModal, sortOrder: Number(e.target.value) || 1 })
                }
                className="w-32"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={sectionModal.isActive}
                onChange={(e) => setSectionModal({ ...sectionModal, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <span>Đang hoạt động (hiển thị với học viên mới)</span>
            </label>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => setSectionModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="primary" loading={saving}>
                Lưu chương
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== MODAL: LESSON ==================== */}
      <AdminModal
        open={lessonModal !== null}
        onClose={() => {
          if (!saving) setLessonModal(null);
        }}
        title={
          lessonModal?.mode === "create"
            ? "Thêm bài học mới"
            : `Chỉnh sửa bài học #${lessonModal?.lessonId ?? ""}`
        }
        subtitle="Cấu hình video bài giảng (tải MP4 cục bộ, YouTube hoặc URL ngoài), thời lượng và transcript phục vụ AI."
        maxWidthClass="max-w-2xl"
      >
        {lessonModal && (
          <form onSubmit={handleSaveLesson} className="space-y-4">
            {lessonModal.isStructureLocked && (
              <AlertMessage
                variant="info"
                message="Bài học đã có dữ liệu tiến độ của học viên. Hệ thống khóa cố định Chương và cờ Tính vào tiến độ theo quy tắc bảo toàn snapshot v2.0 Final."
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Chương *
                </label>
                <AdminSelect
                  disabled={lessonModal.isStructureLocked || isEnrolledLocked}
                  value={lessonModal.sectionId}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, sectionId: Number(e.target.value) })
                  }
                >
                  {content.sections.map((s) => (
                    <option key={s.sectionId} value={s.sectionId}>
                      {s.title}
                    </option>
                  ))}
                </AdminSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Nguồn video *
                </label>
                <AdminSelect
                  value={lessonModal.videoSourceType}
                  onChange={(e) =>
                    setLessonModal({
                      ...lessonModal,
                      videoSourceType: e.target.value as VideoSourceType,
                    })
                  }
                >
                  <option value="Upload">Tải lên MP4 cục bộ (≤ 200 MB)</option>
                  <option value="YouTube">Nhúng link YouTube</option>
                  <option value="ExternalUrl">URL MP4 trực tiếp</option>
                </AdminSelect>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tên bài học *
              </label>
              <AdminInput
                type="text"
                required
                maxLength={200}
                value={lessonModal.title}
                onChange={(e) => setLessonModal({ ...lessonModal, title: e.target.value })}
                placeholder="Ví dụ: Bài 1 - Cấu trúc thì Hiện tại đơn"
              />
            </div>

            {lessonModal.videoSourceType === "Upload" ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tệp video MP4 (.mp4, tối đa 200 MB)
                  {lessonModal.mode === "create" ? " *" : ""}
                </label>
                <input
                  type="file"
                  accept=".mp4"
                  required={lessonModal.mode === "create"}
                  onChange={(e) => {
                    void handleSelectLessonVideoFile(e.target.files?.[0] ?? null);
                  }}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
                {lessonModal.videoFile && (
                  <p className="mt-1.5 text-xs font-medium text-blue-700">
                    Đã chọn: {lessonModal.videoFile.name} ({formatFileSize(lessonModal.videoFile.size)})
                    {autoDetectedDuration
                      ? ` · Tự nhận diện thời lượng: ${formatDuration(autoDetectedDuration)} (${autoDetectedDuration}s)`
                      : ""}
                  </p>
                )}
                {lessonModal.mode === "edit" && lessonModal.videoUrl && !lessonModal.videoFile && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    File hiện tại: <code className="rounded bg-slate-100 px-1.5 py-0.5">{lessonModal.videoUrl}</code>
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Đường dẫn video ({lessonModal.videoSourceType}) *
                </label>
                <AdminInput
                  type="url"
                  required
                  maxLength={500}
                  value={lessonModal.videoUrl}
                  onChange={(e) => setLessonModal({ ...lessonModal, videoUrl: e.target.value })}
                  placeholder={
                    lessonModal.videoSourceType === "YouTube"
                      ? "https://www.youtube.com/watch?v=..."
                      : "https://.../lesson.mp4"
                  }
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Thời lượng (giây)
                </label>
                <AdminInput
                  type="number"
                  min={0}
                  max={86400}
                  value={lessonModal.durationSeconds}
                  onChange={(e) =>
                    setLessonModal({
                      ...lessonModal,
                      durationSeconds: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Thứ tự sắp xếp *
                </label>
                <AdminInput
                  type="number"
                  min={1}
                  max={9999}
                  required
                  disabled={isEnrolledLocked}
                  value={lessonModal.sortOrder}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, sortOrder: Number(e.target.value) || 1 })
                  }
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Mục tiêu đạt được của bài học (mỗi mục tiêu 1 dòng)
              </label>
              <textarea
                rows={2}
                value={lessonModal.objectives}
                onChange={(e) => setLessonModal({ ...lessonModal, objectives: e.target.value })}
                placeholder={"VD: Nắm chắc cấu trúc câu hỏi Part 5 TOEIC\nGiải đúng 80% câu hỏi luyện tập cuối bài"}
                className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nội dung học / Mô tả bài học
              </label>
              <textarea
                rows={2}
                value={lessonModal.description}
                onChange={(e) => setLessonModal({ ...lessonModal, description: e.target.value })}
                className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nội dung bài giảng / Transcript (nguồn cho AI sinh câu hỏi)
              </label>
              <textarea
                rows={3}
                value={lessonModal.transcriptText}
                onChange={(e) =>
                  setLessonModal({ ...lessonModal, transcriptText: e.target.value })
                }
                placeholder="Dán nội dung bài giảng hoặc phụ đề tiếng Anh..."
                className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="flex flex-wrap gap-5 rounded-md border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={lessonModal.isPreview}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, isPreview: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Cho phép xem trước (Preview)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={lessonModal.isStructureLocked}
                  checked={lessonModal.isCountedForProgress}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, isCountedForProgress: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Tính vào tiến độ</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={lessonModal.isActive}
                  onChange={(e) => setLessonModal({ ...lessonModal, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Đang hoạt động</span>
              </label>
            </div>

            {saving && lessonModal.videoFile && (
              <AlertMessage
                variant="info"
                message="Đang tải tệp video MP4 dung lượng lớn lên máy chủ (≤ 200 MB), vui lòng chờ trong giây lát và không đóng trang..."
              />
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => setLessonModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="primary" loading={saving}>
                {saving ? "Đang tải lên & lưu..." : "Lưu bài học"}
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== MODAL: RESOURCE ==================== */}
      <AdminModal
        open={resourceModal !== null}
        onClose={() => {
          if (!saving) setResourceModal(null);
        }}
        title="Đính kèm tài liệu"
        subtitle={resourceModal ? `Bài học: ${resourceModal.lessonTitle}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {resourceModal && (
          <form onSubmit={handleSaveResource} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tên hiển thị tài liệu *
              </label>
              <AdminInput
                type="text"
                required
                maxLength={255}
                value={resourceModal.fileName}
                onChange={(e) => setResourceModal({ ...resourceModal, fileName: e.target.value })}
                placeholder="Ví dụ: Slide bài giảng Chương 1.pdf"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Loại tài liệu *
              </label>
              <AdminSelect
                value={resourceModal.resourceType}
                onChange={(e) =>
                  setResourceModal({
                    ...resourceModal,
                    resourceType: e.target.value as ResourceType,
                  })
                }
              >
                <option value="PDF">PDF</option>
                <option value="DOCX">DOCX</option>
                <option value="PPTX">PPTX</option>
                <option value="TXT">TXT</option>
                <option value="Link">Link URL ngoài</option>
              </AdminSelect>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Tải lên file tài liệu (.pdf, .docx, .pptx, .txt ≤ 25 MB)
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.doc,.pptx,.ppt,.txt"
                onChange={(e) =>
                  setResourceModal({
                    ...resourceModal,
                    resourceFile: e.target.files?.[0] ?? null,
                  })
                }
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Hoặc nhập URL tài liệu (nếu không tải file)
              </label>
              <AdminInput
                type="url"
                maxLength={500}
                value={resourceModal.externalUrl}
                onChange={(e) =>
                  setResourceModal({ ...resourceModal, externalUrl: e.target.value })
                }
                placeholder="https://..."
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={saving}
                onClick={() => setResourceModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="success" loading={saving}>
                {saving ? "Đang tải lên..." : "Lưu tài liệu"}
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== MODAL: EXAM SESSION (PER SECTION / COURSE) ==================== */}
      <AdminExamSessionModal
        open={examModal.open}
        onClose={() => setExamModal((prev) => ({ ...prev, open: false }))}
        quizId={examModal.quizId}
        initialTab={examModal.initialTab}
        lockedCourseId={content.courseId}
        lockedCourseTitle={content.courseTitle}
        defaultSectionId={examModal.defaultSectionId}
        preloadedSections={content.sections}
        onSaved={loadCourseExams}
      />

      {/* ==================== POPUP CHỌN CÂU HỎI TỪ NGÂN HÀNG ==================== */}
      <AdminLessonQuestionPickerModal
        open={questionPicker.open}
        courseId={content.courseId}
        courseTitle={content.courseTitle}
        lessons={pickerLessonOptions}
        initialLessonId={questionPicker.lessonId}
        onClose={() => setQuestionPicker((prev) => ({ ...prev, open: false }))}
        onSaved={loadContent}
      />

      {/* ==================== CONFIRMATION DIALOG ==================== */}
      <AdminConfirmDialog
        open={confirmState !== null}
        variant={confirmState?.type === "clone" ? "primary" : "danger"}
        loading={saving || cloning}
        title={
          confirmState?.type === "clone"
            ? "Nhân bản khóa học sang phiên bản mới?"
            : confirmState?.type === "deleteSection"
              ? `Xóa chương "${confirmState.title}"?`
              : confirmState?.type === "deleteLesson"
                ? `Xóa bài học "${confirmState.title}"?`
                : confirmState?.type === "deleteResource"
                  ? `Xóa tài liệu "${confirmState.fileName}"?`
                  : confirmState?.type === "deleteExamSession"
                    ? `Xóa đợt đánh giá "${confirmState.title}"?`
                    : ""
        }
        description={
          confirmState?.type === "clone"
            ? `Hệ thống sẽ sao chép toàn bộ chương và bài học của "${content.courseTitle}" sang một bản nháp (Draft) mới để bạn chỉnh sửa mà không ảnh hưởng học viên hiện tại.`
            : confirmState?.type === "deleteSection"
              ? "Toàn bộ bài học bên trong chương này cũng sẽ bị xóa khỏi khóa học."
              : confirmState?.type === "deleteLesson"
                ? "Bài học và các tài liệu đính kèm bên trong sẽ bị xóa."
                : confirmState?.type === "deleteResource"
                  ? "Tài liệu đính kèm này sẽ bị gỡ bỏ khỏi bài học."
                  : "Bạn có chắc chắn muốn xóa vĩnh viễn đợt đánh giá này? Thao tác không thể hoàn tác."
        }
        confirmLabel={
          confirmState?.type === "clone"
            ? "Nhân bản ngay"
            : confirmState?.type === "deleteSection"
              ? "Xóa chương"
              : confirmState?.type === "deleteLesson"
                ? "Xóa bài học"
                : confirmState?.type === "deleteResource"
                  ? "Xóa tài liệu"
                  : "Xóa vĩnh viễn"
        }
        onCancel={() => {
          if (!saving && !cloning) setConfirmState(null);
        }}
        onConfirm={() => void handleConfirmDialogAction()}
      />
    </div>
  );
}

export default function AdminCourseContentPage() {
  return (
    <Suspense fallback={<AdminTableSkeleton rows={5} columns={4} />}>
      <AdminCourseContentPageInner />
    </Suspense>
  );
}
