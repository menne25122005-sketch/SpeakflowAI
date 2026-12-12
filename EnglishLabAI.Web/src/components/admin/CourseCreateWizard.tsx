"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminCardHeader,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminInput,
  AdminModal,
  AdminSelect,
  IconAlertTriangle,
  IconBookOpen,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconPlus,
  useAdminToast,
} from "@/components/admin";
import {
  DEFAULT_COURSE_LEVEL_OPTIONS,
  mergeCurrentOption,
  useCategoryOptions,
} from "@/hooks/useCategoryOptions";
import {
  formatCurrencyVnd,
  formatDuration,
  formatFileSize,
  formatTotalDurationLabel,
  getCourseStatusLabel,
  parseApiError,
  readVideoDurationSeconds,
} from "@/lib/format";
import { categoryService, courseService } from "@/services";
import type {
  AdminCourseContentResponse,
  AdminCourseDetailResponse,
  AdminLessonItemResponse,
  AdminSectionItemResponse,
  CategoryDetailItemResponse,
  ResourceType,
  VideoSourceType,
} from "@/types";

type WizardStep = 1 | 2 | 3;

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
  | { type: "deleteSection"; sectionId: number; title: string }
  | { type: "deleteLesson"; lessonId: number; title: string }
  | { type: "deleteResource"; resourceId: number; fileName: string }
  | null;

const WIZARD_STEPS: { step: WizardStep; title: string; subtitle: string }[] = [
  {
    step: 1,
    title: "Bước 1 – Thông tin cơ bản",
    subtitle: "Tên, slug, mô tả, mục tiêu, học phí & media",
  },
  {
    step: 2,
    title: "Bước 2 – Xây dựng nội dung",
    subtitle: "Chương học, bài giảng video, tài liệu & thứ tự",
  },
  {
    step: 3,
    title: "Bước 3 – Cấu hình & Xuất bản",
    subtitle: "Kiểm tra, xem trước, lưu nháp hoặc xuất bản",
  },
];

function slugifyVietnamese(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 200);
}

function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  return match ? match[1] : null;
}

export function CourseCreateWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useAdminToast();
  const initialProgramDetailId = searchParams?.get("programDetailId") ?? "";

  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [courseDetail, setCourseDetail] = useState<AdminCourseDetailResponse | null>(null);
  const [courseContent, setCourseContent] = useState<AdminCourseContentResponse | null>(null);

  // ==================== STEP 1 FORM STATE ====================
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [objectives, setObjectives] = useState("");
  const [level, setLevel] = useState<string>("Beginner");
  const { options: rawLevelOptions } = useCategoryOptions(
    "COURSE_LEVEL",
    DEFAULT_COURSE_LEVEL_OPTIONS,
  );
  const levelOptions = mergeCurrentOption(rawLevelOptions, level);
  const [programDetailId, setProgramDetailId] = useState<string>(initialProgramDetailId);
  const [programs, setPrograms] = useState<CategoryDetailItemResponse[]>([]);
  const [price, setPrice] = useState("0");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState<string | null>(null);
  const [previewVideoType, setPreviewVideoType] = useState<VideoSourceType | "">("");
  const [previewVideoUrl, setPreviewVideoUrl] = useState("");
  const [previewVideoFile, setPreviewVideoFile] = useState<File | null>(null);
  const [savingStep1, setSavingStep1] = useState(false);
  const [step1Error, setStep1Error] = useState<{ message: string; details: string[] } | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    categoryService
      .getPublicDetailsByCode("COURSE_PROGRAM")
      .then((items) => {
        if (active) setPrograms(items);
      })
      .catch(() => {
        // Không làm gián đoạn wizard nếu chưa cấu hình chương trình học
      });
    return () => {
      active = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // ==================== STEP 2 CONTENT STATE ====================
  const [loadingContent, setLoadingContent] = useState(false);
  const [contentError, setContentError] = useState<{ message: string; details?: string[] } | null>(
    null,
  );
  const [sectionModal, setSectionModal] = useState<SectionModalState | null>(null);
  const [lessonModal, setLessonModal] = useState<LessonModalState | null>(null);
  const [resourceModal, setResourceModal] = useState<ResourceModalState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(null);
  const [autoDetectedDuration, setAutoDetectedDuration] = useState<number | null>(null);
  const [savingContent, setSavingContent] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  // ==================== STEP 3 PUBLISH & PREVIEW STATE ====================
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<{ message: string; details?: string[] } | null>(
    null,
  );

  async function refreshCourseData(targetCourseId: number) {
    setLoadingContent(true);
    setContentError(null);
    try {
      const [detail, content] = await Promise.all([
        courseService.getAdminCourseDetail(targetCourseId),
        courseService.getCourseContent(targetCourseId),
      ]);
      setCourseDetail(detail);
      setCourseContent(content);
      setThumbnailUrl(detail.thumbnailUrl ?? "");
      if (detail.previewVideoUrl) {
        setPreviewVideoUrl(detail.previewVideoUrl);
      }
      if (detail.previewVideoType) {
        setPreviewVideoType(detail.previewVideoType);
      }
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải nội dung khóa học.");
      setContentError({ message: parsed.message, details: parsed.details });
    } finally {
      setLoadingContent(false);
    }
  }

  // ==================== STEP 1 HANDLERS ====================

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle);
    if (!slugTouched) {
      setSlug(slugifyVietnamese(nextTitle));
    }
  }

  function handleThumbnailFileChange(file: File | null) {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setThumbnailFile(file);
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextUrl;
      setThumbnailPreviewUrl(nextUrl);
    } else {
      setThumbnailPreviewUrl(null);
    }
  }

  async function handleSaveStep1(e: FormEvent) {
    e.preventDefault();
    setSavingStep1(true);
    setStep1Error(null);

    const payload = {
      title: title.trim(),
      slug: slug.trim() || null,
      description: description.trim() || null,
      objectives: objectives.trim() || null,
      level,
      programDetailId: programDetailId ? Number(programDetailId) : null,
      price: Math.max(0, Number(price) || 0),
      thumbnailUrl: thumbnailUrl || null,
      thumbnailFile,
      previewVideoType: previewVideoType || null,
      previewVideoUrl:
        previewVideoType === "Upload"
          ? courseDetail?.previewVideoType === "Upload"
            ? courseDetail.previewVideoUrl
            : null
          : previewVideoUrl.trim() || null,
      previewVideoFile: previewVideoType === "Upload" ? previewVideoFile : null,
      status: (courseDetail?.status ?? "Draft") as "Draft" | "Published" | "Hidden",
    };

    try {
      let saved: AdminCourseDetailResponse;
      if (!courseId) {
        saved = await courseService.createCourse(payload);
        setCourseId(saved.courseId);
        toast.success(`Đã lưu thông tin khóa học "${saved.title}". Tiếp tục xây dựng nội dung.`);
      } else {
        saved = await courseService.updateCourse(courseId, payload);
        toast.success("Đã cập nhật thông tin cơ bản khóa học.");
      }

      setCourseDetail(saved);
      setSlug(saved.slug);
      setSlugTouched(true);
      setThumbnailUrl(saved.thumbnailUrl ?? "");
      setThumbnailFile(null);
      setPreviewVideoFile(null);
      if (saved.previewVideoUrl) {
        setPreviewVideoUrl(saved.previewVideoUrl);
      }

      await refreshCourseData(saved.courseId);
      setCurrentStep(2);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu thông tin cơ bản của khóa học.");
      setStep1Error(parsed);
      toast.error(parsed.message);
    } finally {
      setSavingStep1(false);
    }
  }

  // ==================== STEP 2: SECTION HANDLERS ====================

  function openCreateSection() {
    const nextOrder = courseContent
      ? courseContent.sections.reduce((max, s) => Math.max(max, s.sortOrder), 0) + 1
      : 1;
    setSectionModal({ mode: "create", title: "", sortOrder: nextOrder, isActive: true });
  }

  function openEditSection(section: AdminSectionItemResponse) {
    setSectionModal({
      mode: "edit",
      sectionId: section.sectionId,
      title: section.title,
      sortOrder: section.sortOrder,
      isActive: section.isActive,
    });
  }

  async function handleSaveSection(e: FormEvent) {
    e.preventDefault();
    if (!sectionModal || !courseId) return;
    setSavingContent(true);
    setContentError(null);
    try {
      if (sectionModal.mode === "create") {
        await courseService.createSection(courseId, {
          title: sectionModal.title.trim(),
          sortOrder: Math.max(1, Number(sectionModal.sortOrder) || 1),
          isActive: sectionModal.isActive,
        });
        toast.success("Đã thêm chương học mới.");
      } else if (sectionModal.sectionId) {
        await courseService.updateSection(sectionModal.sectionId, {
          title: sectionModal.title.trim(),
          sortOrder: Math.max(1, Number(sectionModal.sortOrder) || 1),
          isActive: sectionModal.isActive,
        });
        toast.success("Đã cập nhật chương học.");
      }
      setSectionModal(null);
      await refreshCourseData(courseId);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu chương học.");
      setContentError(parsed);
      toast.error(parsed.message);
    } finally {
      setSavingContent(false);
    }
  }

  async function handleMoveSection(index: number, direction: -1 | 1) {
    if (!courseContent || !courseId) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= courseContent.sections.length) return;

    const current = courseContent.sections[index];
    const neighbor = courseContent.sections[targetIndex];
    const newCurrentOrder = neighbor.sortOrder === current.sortOrder ? targetIndex + 1 : neighbor.sortOrder;
    const newNeighborOrder = neighbor.sortOrder === current.sortOrder ? index + 1 : current.sortOrder;

    setBusyActionKey(`sec-move-${current.sectionId}`);
    try {
      await Promise.all([
        courseService.updateSection(current.sectionId, {
          title: current.title,
          sortOrder: newCurrentOrder,
          isActive: current.isActive,
        }),
        courseService.updateSection(neighbor.sectionId, {
          title: neighbor.title,
          sortOrder: newNeighborOrder,
          isActive: neighbor.isActive,
        }),
      ]);
      await refreshCourseData(courseId);
      toast.success("Đã cập nhật thứ tự chương học.");
    } catch (err) {
      toast.error(parseApiError(err, "Không thể thay đổi thứ tự chương học.").message);
    } finally {
      setBusyActionKey(null);
    }
  }

  // ==================== STEP 2: LESSON HANDLERS ====================

  function openCreateLesson(sectionId: number) {
    const sec = courseContent?.sections.find((s) => s.sectionId === sectionId);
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
    });
  }

  async function openEditLesson(lessonId: number) {
    setAutoDetectedDuration(null);
    setContentError(null);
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
      });
    } catch (err) {
      toast.error(parseApiError(err, "Không thể tải thông tin bài học.").message);
    }
  }

  async function handleSelectLessonVideoFile(file: File | null) {
    setAutoDetectedDuration(null);
    setLessonModal((prev) => (prev ? { ...prev, videoFile: file } : prev));
    if (!file) return;

    const detected = await readVideoDurationSeconds(file);
    if (detected && detected > 0) {
      setLessonModal((prev) => {
        if (!prev || prev.videoFile !== file) return prev;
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
    if (!lessonModal || !courseId) return;
    setSavingContent(true);
    setContentError(null);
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
      await refreshCourseData(courseId);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu bài học.");
      setContentError(parsed);
      toast.error(parsed.message);
    } finally {
      setSavingContent(false);
    }
  }

  async function handleToggleLessonPreview(lesson: AdminLessonItemResponse) {
    if (!courseId) return;
    setBusyActionKey(`lesson-preview-${lesson.lessonId}`);
    try {
      const detail = await courseService.getLesson(lesson.lessonId);
      await courseService.updateLesson(lesson.lessonId, {
        sectionId: detail.sectionId,
        title: detail.title,
        description: detail.description,
        objectives: detail.objectives ?? null,
        transcriptText: detail.transcriptText,
        videoSourceType: detail.videoSourceType,
        videoUrl: detail.videoUrl,
        videoFile: null,
        durationSeconds: detail.durationSeconds,
        sortOrder: detail.sortOrder,
        isPreview: !detail.isPreview,
        isCountedForProgress: detail.isCountedForProgress,
        isActive: detail.isActive,
      });
      await refreshCourseData(courseId);
      toast.success(
        !detail.isPreview
          ? `Đã bật xem thử miễn phí cho "${lesson.title}".`
          : `Đã tắt xem thử miễn phí cho "${lesson.title}".`,
      );
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật trạng thái xem thử.").message);
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleMoveLesson(
    section: AdminSectionItemResponse,
    lessonIndex: number,
    direction: -1 | 1,
  ) {
    if (!courseId) return;
    const targetIndex = lessonIndex + direction;
    if (targetIndex < 0 || targetIndex >= section.lessons.length) return;

    const current = section.lessons[lessonIndex];
    const neighbor = section.lessons[targetIndex];
    const newCurrentOrder =
      neighbor.sortOrder === current.sortOrder ? targetIndex + 1 : neighbor.sortOrder;
    const newNeighborOrder =
      neighbor.sortOrder === current.sortOrder ? lessonIndex + 1 : current.sortOrder;

    setBusyActionKey(`lesson-move-${current.lessonId}`);
    try {
      const [currentDetail, neighborDetail] = await Promise.all([
        courseService.getLesson(current.lessonId),
        courseService.getLesson(neighbor.lessonId),
      ]);
      await Promise.all([
        courseService.updateLesson(current.lessonId, {
          sectionId: currentDetail.sectionId,
          title: currentDetail.title,
          description: currentDetail.description,
          objectives: currentDetail.objectives ?? null,
          transcriptText: currentDetail.transcriptText,
          videoSourceType: currentDetail.videoSourceType,
          videoUrl: currentDetail.videoUrl,
          videoFile: null,
          durationSeconds: currentDetail.durationSeconds,
          sortOrder: newCurrentOrder,
          isPreview: currentDetail.isPreview,
          isCountedForProgress: currentDetail.isCountedForProgress,
          isActive: currentDetail.isActive,
        }),
        courseService.updateLesson(neighbor.lessonId, {
          sectionId: neighborDetail.sectionId,
          title: neighborDetail.title,
          description: neighborDetail.description,
          objectives: neighborDetail.objectives ?? null,
          transcriptText: neighborDetail.transcriptText,
          videoSourceType: neighborDetail.videoSourceType,
          videoUrl: neighborDetail.videoUrl,
          videoFile: null,
          durationSeconds: neighborDetail.durationSeconds,
          sortOrder: newNeighborOrder,
          isPreview: neighborDetail.isPreview,
          isCountedForProgress: neighborDetail.isCountedForProgress,
          isActive: neighborDetail.isActive,
        }),
      ]);
      await refreshCourseData(courseId);
      toast.success("Đã cập nhật thứ tự bài học.");
    } catch (err) {
      toast.error(parseApiError(err, "Không thể thay đổi thứ tự bài học.").message);
    } finally {
      setBusyActionKey(null);
    }
  }

  // ==================== STEP 2: RESOURCE & DELETE HANDLERS ====================

  async function handleSaveResource(e: FormEvent) {
    e.preventDefault();
    if (!resourceModal || !courseId) return;
    setSavingContent(true);
    setContentError(null);
    try {
      await courseService.addLessonResource(resourceModal.lessonId, {
        fileName: resourceModal.fileName.trim(),
        resourceType: resourceModal.resourceType,
        externalUrl: resourceModal.externalUrl.trim() || null,
        resourceFile: resourceModal.resourceFile,
      });
      toast.success("Đã thêm tài liệu đính kèm vào bài học.");
      setResourceModal(null);
      await refreshCourseData(courseId);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thêm tài liệu đính kèm.");
      setContentError(parsed);
      toast.error(parsed.message);
    } finally {
      setSavingContent(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmState || !courseId) return;
    setSavingContent(true);
    setContentError(null);
    try {
      if (confirmState.type === "deleteSection") {
        await courseService.deleteSection(confirmState.sectionId);
        toast.success(`Đã xóa chương "${confirmState.title}".`);
      } else if (confirmState.type === "deleteLesson") {
        await courseService.deleteLesson(confirmState.lessonId);
        toast.success(`Đã xóa bài học "${confirmState.title}".`);
      } else if (confirmState.type === "deleteResource") {
        await courseService.deleteLessonResource(confirmState.resourceId);
        toast.success(`Đã xóa tài liệu "${confirmState.fileName}".`);
      }
      setConfirmState(null);
      await refreshCourseData(courseId);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thực hiện thao tác xóa.");
      setContentError(parsed);
      toast.error(parsed.message);
    } finally {
      setSavingContent(false);
    }
  }

  // ==================== STEP 3: STATS & PUBLISH HANDLERS ====================

  const contentStats = useMemo(() => {
    const sections = courseContent?.sections ?? [];
    let totalLessons = 0;
    let previewLessons = 0;
    let totalResources = 0;
    let totalDurationSeconds = 0;

    for (const sec of sections) {
      for (const lesson of sec.lessons) {
        totalLessons += 1;
        if (lesson.isPreview) previewLessons += 1;
        totalResources += lesson.resourceCount;
        totalDurationSeconds += lesson.durationSeconds || 0;
      }
    }

    return {
      sectionCount: sections.length,
      totalLessons,
      activeCountedLessons: courseContent?.activeCountedLessonsCount ?? 0,
      previewLessons,
      totalResources,
      totalDurationSeconds,
    };
  }, [courseContent]);

  const objectiveLines = useMemo(
    () =>
      (courseDetail?.objectives ?? objectives)
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    [courseDetail, objectives],
  );

  const canPublish = contentStats.activeCountedLessons > 0;
  const displayThumb = thumbnailPreviewUrl || courseDetail?.thumbnailUrl || thumbnailUrl || null;
  const previewYouTubeId = extractYouTubeId(
    courseDetail?.previewVideoUrl || previewVideoUrl || null,
  );

  async function handleSaveDraftAndFinish() {
    if (!courseId) return;
    setPublishing(true);
    setPublishError(null);
    try {
      if (courseDetail?.status !== "Draft") {
        await courseService.changeCourseStatus(courseId, { status: "Draft" });
      }
      toast.success(`Đã lưu khóa học "${courseDetail?.title ?? title}" ở trạng thái Bản nháp.`);
      router.push("/admin/courses");
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu bản nháp khóa học.");
      setPublishError(parsed);
      toast.error(parsed.message);
    } finally {
      setPublishing(false);
    }
  }

  async function handlePublishCourse() {
    if (!courseId) return;
    setPublishing(true);
    setPublishError(null);
    try {
      await courseService.changeCourseStatus(courseId, { status: "Published" });
      toast.success(`Đã xuất bản công khai khóa học "${courseDetail?.title ?? title}"!`);
      router.push("/admin/courses");
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xuất bản khóa học.");
      setPublishError(parsed);
      toast.error(parsed.message);
    } finally {
      setPublishing(false);
    }
  }

  function handleStepperClick(step: WizardStep) {
    if (step === 1) {
      setCurrentStep(1);
      return;
    }
    if (!courseId) {
      toast.warning("Vui lòng hoàn thành và lưu Bước 1 – Thông tin cơ bản trước.");
      return;
    }
    setCurrentStep(step);
  }

  return (
    <div className="space-y-6">
      {/* ==================== STEPPER BAR ==================== */}
      <AdminCard className="p-4 sm:p-5">
        <ol className="grid gap-3 md:grid-cols-3">
          {WIZARD_STEPS.map((item) => {
            const isActive = currentStep === item.step;
            const isDone =
              (item.step === 1 && courseId !== null && currentStep > 1) ||
              (item.step === 2 && courseId !== null && currentStep > 2);
            const isLocked = item.step > 1 && courseId === null;

            return (
              <li key={item.step}>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleStepperClick(item.step)}
                  className={`flex w-full items-start gap-3 rounded-md border p-3.5 text-left transition ${
                    isActive
                      ? "border-blue-700 bg-blue-50/70"
                      : isDone
                        ? "border-emerald-200 bg-emerald-50/50 hover:border-emerald-300"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                  } disabled:cursor-not-allowed disabled:opacity-55`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isActive
                        ? "bg-blue-700 text-white"
                        : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {isDone ? <IconCheck className="h-4 w-4" /> : item.step}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold ${
                        isActive
                          ? "text-blue-800"
                          : isDone
                            ? "text-emerald-900"
                            : "text-slate-700"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{item.subtitle}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </AdminCard>

      {/* ==================== STEP 1: THÔNG TIN CƠ BẢN ==================== */}
      {currentStep === 1 && (
        <AdminCard className="overflow-hidden">
          <AdminCardHeader
            title="Bước 1 – Thông tin cơ bản"
            subtitle="Nhập tên khóa học, đường dẫn URL, mô tả, mục tiêu học tập, trình độ, giá bán, ảnh thumbnail và video giới thiệu."
            action={
              courseId ? (
                <AdminBadge variant="indigo">Đang chỉnh sửa bản nháp #{courseId}</AdminBadge>
              ) : (
                <AdminBadge variant="amber">Bản nháp mới</AdminBadge>
              )
            }
          />

          <form onSubmit={handleSaveStep1} className="space-y-6 p-6">
            {step1Error && (
              <AlertMessage
                variant="error"
                message={step1Error.message}
                details={step1Error.details}
                onClose={() => setStep1Error(null)}
              />
            )}

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Left 2 cols */}
              <div className="space-y-4 lg:col-span-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Tên khóa học *
                  </label>
                  <AdminInput
                    type="text"
                    required
                    minLength={3}
                    maxLength={200}
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="Ví dụ: Tiếng Anh Giao Tiếp Thực Chiến A1-A2"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Slug URL</label>
                    <button
                      type="button"
                      onClick={() => {
                        setSlug(slugifyVietnamese(title));
                        setSlugTouched(false);
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Tạo tự động từ tên khóa học
                    </button>
                  </div>
                  <div className="flex items-center overflow-hidden rounded-md border border-slate-200 bg-white focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-700/15">
                    <span className="border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                      /courses/
                    </span>
                    <input
                      type="text"
                      maxLength={220}
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value);
                        setSlugTouched(true);
                      }}
                      placeholder="tieng-anh-giao-tiep-thuc-chien"
                      className="h-10 w-full px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mô tả khóa học
                  </label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Mô tả tổng quan nội dung, đối tượng phù hợp và giá trị khóa học mang lại..."
                    className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mục tiêu học tập (mỗi mục tiêu 1 dòng)
                  </label>
                  <textarea
                    rows={4}
                    value={objectives}
                    onChange={(e) => setObjectives(e.target.value)}
                    placeholder={
                      "Nắm vững 44 âm IPA chuẩn quốc tế\nPhản xạ giao tiếp tự tin trong môi trường công sở\nHoàn thành bài kiểm tra cuối khóa đạt từ 80% trở lên"
                    }
                    className="w-full rounded-md border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>

              {/* Right 1 col */}
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Chương trình học
                  </label>
                  <AdminSelect
                    value={programDetailId}
                    onChange={(e) => setProgramDetailId(e.target.value)}
                  >
                    <option value="">-- Chưa gắn chương trình học --</option>
                    {programs.map((prog) => (
                      <option key={prog.categoryDetailId} value={prog.categoryDetailId}>
                        {prog.name}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Trình độ *
                  </label>
                  <AdminSelect value={level} onChange={(e) => setLevel(e.target.value)}>
                    {levelOptions.map((lv) => (
                      <option key={lv.value} value={lv.value}>
                        {lv.label}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Giá bán (VNĐ) *
                  </label>
                  <AdminInput
                    type="number"
                    min={0}
                    max={100000000}
                    step={1000}
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Hiển thị:{" "}
                    <strong className="text-slate-800">
                      {formatCurrencyVnd(Number(price) || 0)}
                    </strong>{" "}
                    (nhập 0 nếu khóa học miễn phí).
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Ảnh thumbnail (.jpg, .png, .webp ≤ 5 MB)
                  </label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={(e) => handleThumbnailFileChange(e.target.files?.[0] ?? null)}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                  />
                  {displayThumb ? (
                    <div className="mt-2.5 overflow-hidden rounded-md border border-slate-200">
                      <img
                        src={displayThumb}
                        alt="Xem trước ảnh thumbnail"
                        className="h-32 w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="mt-2.5 flex h-28 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                      Chưa chọn ảnh thumbnail
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Preview Video */}
            <div className="border-t border-slate-200 pt-5">
              <h3 className="mb-3 text-sm font-bold text-slate-900">
                Video giới thiệu khóa học (tùy chọn)
              </h3>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nguồn video giới thiệu
                  </label>
                  <AdminSelect
                    value={previewVideoType}
                    onChange={(e) => setPreviewVideoType(e.target.value as VideoSourceType | "")}
                  >
                    <option value="">-- Không sử dụng --</option>
                    <option value="YouTube">Link YouTube</option>
                    <option value="ExternalUrl">URL MP4 trực tiếp</option>
                    <option value="Upload">Tải lên MP4 cục bộ (≤ 200 MB)</option>
                  </AdminSelect>
                </div>

                {previewVideoType === "Upload" ? (
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Tệp video MP4 giới thiệu
                    </label>
                    <input
                      type="file"
                      accept=".mp4"
                      onChange={(e) => setPreviewVideoFile(e.target.files?.[0] ?? null)}
                      className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                    />
                    {previewVideoFile && (
                      <p className="mt-1 text-xs font-medium text-blue-700">
                        Đã chọn: {previewVideoFile.name} ({formatFileSize(previewVideoFile.size)})
                      </p>
                    )}
                    {!previewVideoFile &&
                      courseDetail?.previewVideoType === "Upload" &&
                      courseDetail.previewVideoUrl && (
                        <p className="mt-1 text-xs text-slate-500">
                          Video hiện tại:{" "}
                          <code className="rounded bg-slate-100 px-1.5 py-0.5">
                            {courseDetail.previewVideoUrl}
                          </code>
                        </p>
                      )}
                  </div>
                ) : previewVideoType ? (
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Đường dẫn video ({previewVideoType})
                    </label>
                    <AdminInput
                      type="url"
                      maxLength={500}
                      value={previewVideoUrl}
                      onChange={(e) => setPreviewVideoUrl(e.target.value)}
                      placeholder={
                        previewVideoType === "YouTube"
                          ? "https://www.youtube.com/watch?v=..."
                          : "https://.../preview.mp4"
                      }
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {savingStep1 && (thumbnailFile || previewVideoFile) && (
              <AlertMessage
                variant="info"
                message="Đang tải tệp ảnh/video lên máy chủ, vui lòng chờ và không đóng trình duyệt..."
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => router.push("/admin/courses")}
              >
                Hủy
              </AdminButton>

              <AdminButton type="submit" variant="primary" size="md" loading={savingStep1}>
                <span>
                  {courseId
                    ? "Lưu cập nhật & Sang Bước 2"
                    : "Lưu & Sang Bước 2 – Xây dựng nội dung"}
                </span>
                <IconChevronRight className="h-4 w-4" />
              </AdminButton>
            </div>
          </form>
        </AdminCard>
      )}

      {/* ==================== STEP 2: XÂY DỰNG NỘI DUNG ==================== */}
      {currentStep === 2 && courseId && (
        <div className="space-y-5">
          <AdminCard className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Bước 2 – Xây dựng nội dung: {courseDetail?.title ?? title}
                  </h2>
                  <AdminBadge variant="amber" dot>
                    {getCourseStatusLabel(courseDetail?.status ?? "Draft")}
                  </AdminBadge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Thêm chương học, tải lên bài học video MP4/YouTube, đính kèm tài liệu PDF, sắp xếp thứ tự bằng nút ↑/↓ và bật bài học xem thử miễn phí.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <AdminButton type="button" variant="primary" size="sm" onClick={openCreateSection}>
                  <IconPlus className="h-4 w-4" />
                  <span>Thêm chương học</span>
                </AdminButton>
                {courseContent && courseContent.sections.length > 0 && (
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openCreateLesson(courseContent.sections[0].sectionId)}
                  >
                    <IconPlus className="h-4 w-4 text-blue-700" />
                    <span>Thêm bài học</span>
                  </AdminButton>
                )}
              </div>
            </div>

            {/* Quick Summary Pills */}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Chương học</p>
                <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                  {contentStats.sectionCount}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Bài học video</p>
                <p className="mt-0.5 text-lg font-bold text-blue-700 tabular-nums">
                  {contentStats.totalLessons}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Bài xem thử miễn phí</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">
                  {contentStats.previewLessons}
                </p>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500">Tài liệu đính kèm</p>
                <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                  {contentStats.totalResources}
                </p>
              </div>
            </div>
          </AdminCard>

          {contentError && (
            <AlertMessage
              variant="error"
              message={contentError.message}
              details={contentError.details}
              onClose={() => setContentError(null)}
            />
          )}

          {loadingContent && !courseContent ? (
            <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white" />
          ) : !courseContent || courseContent.sections.length === 0 ? (
            <AdminEmptyState
              icon={<IconBookOpen className="h-6 w-6" />}
              title="Chưa có chương học nào"
              description="Bắt đầu bằng cách tạo chương học đầu tiên, sau đó thêm bài học video và tài liệu PDF đính kèm."
              action={
                <AdminButton type="button" variant="primary" size="sm" onClick={openCreateSection}>
                  <IconPlus className="h-4 w-4" />
                  <span>Tạo chương học đầu tiên</span>
                </AdminButton>
              }
            />
          ) : (
            <div className="space-y-4">
              {courseContent.sections.map((section, secIdx) => (
                <AdminCard key={section.sectionId} className="overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-blue-700 px-2.5 py-0.5 text-xs font-bold text-white">
                        Chương {section.sortOrder}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                      <span className="text-xs text-slate-500">
                        ({section.lessons.length} bài học)
                      </span>
                      {!section.isActive && <AdminBadge variant="neutral">Đang ẩn</AdminBadge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={secIdx === 0 || busyActionKey !== null}
                        onClick={() => void handleMoveSection(secIdx, -1)}
                        title="Di chuyển chương lên"
                        className="px-2"
                      >
                        ↑
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={
                          secIdx === courseContent.sections.length - 1 || busyActionKey !== null
                        }
                        onClick={() => void handleMoveSection(secIdx, 1)}
                        title="Di chuyển chương xuống"
                        className="px-2"
                      >
                        ↓
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => openCreateLesson(section.sectionId)}
                      >
                        <IconPlus className="h-3.5 w-3.5 text-blue-700" />
                        <span>Thêm bài học</span>
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => openEditSection(section)}
                      >
                        Sửa
                      </AdminButton>
                      <AdminButton
                        type="button"
                        variant="dangerSoft"
                        size="xs"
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
                    </div>
                  </div>

                  {section.lessons.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-5 text-xs text-slate-500">
                      <span>Chưa có bài học nào trong chương này.</span>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => openCreateLesson(section.sectionId)}
                      >
                        <IconPlus className="h-3.5 w-3.5 text-blue-700" />
                        <span>Thêm bài học vào chương</span>
                      </AdminButton>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {section.lessons.map((lesson, lessonIdx) => (
                        <div
                          key={lesson.lessonId}
                          className="space-y-2.5 px-5 py-4 transition hover:bg-slate-50/50"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-mono text-xs font-semibold text-slate-400">
                                #{lesson.sortOrder}
                              </span>
                              <span className="font-semibold text-slate-900">{lesson.title}</span>
                              <AdminBadge variant="neutral">{lesson.videoSourceType}</AdminBadge>
                              <span className="text-xs text-slate-500 tabular-nums">
                                ({formatDuration(lesson.durationSeconds)})
                              </span>
                              {lesson.isPreview && (
                                <AdminBadge variant="indigo">Xem thử miễn phí</AdminBadge>
                              )}
                              {lesson.isCountedForProgress && (
                                <AdminBadge variant="emerald">Tính tiến độ</AdminBadge>
                              )}
                              {!lesson.isActive && <AdminBadge variant="neutral">Ẩn</AdminBadge>}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                disabled={lessonIdx === 0 || busyActionKey !== null}
                                onClick={() => void handleMoveLesson(section, lessonIdx, -1)}
                                title="Di chuyển bài học lên"
                                className="px-2"
                              >
                                ↑
                              </AdminButton>
                              <AdminButton
                                type="button"
                                variant="secondary"
                                size="xs"
                                disabled={
                                  lessonIdx === section.lessons.length - 1 || busyActionKey !== null
                                }
                                onClick={() => void handleMoveLesson(section, lessonIdx, 1)}
                                title="Di chuyển bài học xuống"
                                className="px-2"
                              >
                                ↓
                              </AdminButton>
                              <AdminButton
                                type="button"
                                variant={lesson.isPreview ? "primary" : "secondary"}
                                size="xs"
                                loading={busyActionKey === `lesson-preview-${lesson.lessonId}`}
                                onClick={() => void handleToggleLessonPreview(lesson)}
                                title="Bật / tắt cho phép học viên xem thử miễn phí"
                              >
                                {lesson.isPreview ? "Đang xem thử" : "Cho xem thử"}
                              </AdminButton>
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
                              <AdminButton
                                type="button"
                                variant="dangerSoft"
                                size="xs"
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
                            </div>
                          </div>

                          {/* Resources */}
                          {lesson.resources.length > 0 && (
                            <div className="ml-4 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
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
                                      onClick={() =>
                                        setConfirmState({
                                          type: "deleteResource",
                                          resourceId: res.resourceId,
                                          fileName: res.fileName,
                                        })
                                      }
                                      className="text-xs font-semibold text-red-600 hover:underline"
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
                </AdminCard>
              ))}
            </div>
          )}

          {/* Step 2 Navigation Footer */}
          <AdminCard className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setCurrentStep(1)}
              >
                <IconChevronLeft className="h-4 w-4" />
                <span>Quay lại Bước 1</span>
              </AdminButton>

              <AdminButton
                type="button"
                variant="primary"
                size="md"
                onClick={() => setCurrentStep(3)}
              >
                <span>Sang Bước 3 – Cấu hình &amp; Xuất bản</span>
                <IconChevronRight className="h-4 w-4" />
              </AdminButton>
            </div>
          </AdminCard>
        </div>
      )}

      {/* ==================== STEP 3: CẤU HÌNH VÀ XUẤT BẢN ==================== */}
      {currentStep === 3 && courseId && (
        <div className="space-y-6">
          {publishError && (
            <AlertMessage
              variant="error"
              message={publishError.message}
              details={publishError.details}
              onClose={() => setPublishError(null)}
            />
          )}

          {/* Readiness Checklist */}
          <AdminCard className="overflow-hidden">
            <AdminCardHeader
              title="Kiểm tra sẵn sàng xuất bản"
              subtitle="Rà soát thông tin khóa học và nội dung bài học trước khi lưu bản nháp hoặc xuất bản công khai."
              action={
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  <IconExternalLink className="h-4 w-4 text-blue-700" />
                  <span>Xem trước khóa học</span>
                </AdminButton>
              }
            />

            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-start gap-3 rounded-md border border-emerald-200 bg-emerald-50/60 p-3.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <IconCheck className="h-3.5 w-3.5" />
                </span>
                <div className="text-xs">
                  <p className="font-bold text-emerald-950">Thông tin cơ bản</p>
                  <p className="mt-0.5 text-emerald-800">Đã lưu tên, trình độ &amp; học phí</p>
                </div>
              </div>

              <div
                className={`flex items-start gap-3 rounded-md border p-3.5 ${
                  contentStats.sectionCount > 0
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-amber-200 bg-amber-50/70"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${
                    contentStats.sectionCount > 0 ? "bg-emerald-600" : "bg-amber-500"
                  }`}
                >
                  {contentStats.sectionCount > 0 ? (
                    <IconCheck className="h-3.5 w-3.5" />
                  ) : (
                    <IconAlertTriangle className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="text-xs">
                  <p className="font-bold text-slate-900">Chương học</p>
                  <p className="mt-0.5 text-slate-600">
                    {contentStats.sectionCount > 0
                      ? `${contentStats.sectionCount} chương đã tạo`
                      : "Chưa có chương học nào"}
                  </p>
                </div>
              </div>

              <div
                className={`flex items-start gap-3 rounded-md border p-3.5 ${
                  canPublish
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-red-200 bg-red-50/70"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${
                    canPublish ? "bg-emerald-600" : "bg-red-600"
                  }`}
                >
                  {canPublish ? (
                    <IconCheck className="h-3.5 w-3.5" />
                  ) : (
                    <IconAlertTriangle className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="text-xs">
                  <p className="font-bold text-slate-900">Bài học tính tiến độ *</p>
                  <p className="mt-0.5 text-slate-600">
                    {canPublish
                      ? `${contentStats.activeCountedLessons} bài đạt điều kiện xuất bản`
                      : "Cần ít nhất 1 bài học hoạt động"}
                  </p>
                </div>
              </div>

              <div
                className={`flex items-start gap-3 rounded-md border p-3.5 ${
                  contentStats.previewLessons > 0 || courseDetail?.previewVideoUrl
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${
                    contentStats.previewLessons > 0 || courseDetail?.previewVideoUrl
                      ? "bg-emerald-600"
                      : "bg-slate-400"
                  }`}
                >
                  <IconCheck className="h-3.5 w-3.5" />
                </span>
                <div className="text-xs">
                  <p className="font-bold text-slate-900">Nội dung xem thử</p>
                  <p className="mt-0.5 text-slate-600">
                    {contentStats.previewLessons} bài học preview
                    {courseDetail?.previewVideoUrl ? " · Có video giới thiệu" : ""}
                  </p>
                </div>
              </div>
            </div>
          </AdminCard>

          {/* 2-Column Summary: Basic Info + Curriculum */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Course Info Review */}
            <AdminCard className="overflow-hidden lg:col-span-5">
              <AdminCardHeader
                title="1. Thông tin khóa học"
                action={
                  <AdminButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setCurrentStep(1)}
                  >
                    Chỉnh sửa
                  </AdminButton>
                }
              />
              <div className="space-y-4 p-5 text-xs">
                {displayThumb ? (
                  <img
                    src={displayThumb}
                    alt={courseDetail?.title ?? title}
                    className="h-40 w-full rounded-md border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-32 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                    Chưa có ảnh thumbnail
                  </div>
                )}

                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {courseDetail?.title ?? title}
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    /courses/{courseDetail?.slug ?? slug}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <AdminBadge variant="indigo">{courseDetail?.level ?? level}</AdminBadge>
                  <AdminBadge variant="emerald">
                    {formatCurrencyVnd(courseDetail?.price ?? (Number(price) || 0))}
                  </AdminBadge>
                  <AdminBadge variant="amber" dot>
                    {getCourseStatusLabel(courseDetail?.status ?? "Draft")}
                  </AdminBadge>
                </div>

                <div>
                  <p className="font-semibold text-slate-700">Mô tả khóa học</p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-600">
                    {(courseDetail?.description ?? description).trim() || "Chưa nhập mô tả."}
                  </p>
                </div>

                {objectiveLines.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-700">Mục tiêu học tập</p>
                    <ul className="mt-1.5 space-y-1 text-slate-600">
                      {objectiveLines.map((line, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </AdminCard>

            {/* Curriculum Review */}
            <AdminCard className="overflow-hidden lg:col-span-7">
              <AdminCardHeader
                title="2. Nội dung chương & bài học"
                subtitle={`${contentStats.sectionCount} chương · ${contentStats.totalLessons} bài học · ${formatTotalDurationLabel(contentStats.totalDurationSeconds)} · ${contentStats.totalResources} tài liệu`}
                action={
                  <AdminButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setCurrentStep(2)}
                  >
                    Chỉnh sửa nội dung
                  </AdminButton>
                }
              />

              <div className="divide-y divide-slate-100 p-5">
                {!courseContent || courseContent.sections.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Chưa có chương và bài học nào. Hãy quay lại Bước 2 để bổ sung nội dung trước khi xuất bản.
                  </p>
                ) : (
                  courseContent.sections.map((section) => (
                    <div key={section.sectionId} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900">
                          Chương {section.sortOrder}: {section.title}
                        </p>
                        <span className="text-[11px] text-slate-500">
                          {section.lessons.length} bài
                        </span>
                      </div>
                      {section.lessons.length > 0 && (
                        <ul className="mt-2 space-y-1.5 pl-3">
                          {section.lessons.map((lesson) => (
                            <li
                              key={lesson.lessonId}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[11px] text-slate-400">
                                  #{lesson.sortOrder}
                                </span>
                                <span className="font-medium text-slate-800">{lesson.title}</span>
                                {lesson.isPreview && (
                                  <AdminBadge variant="indigo">Xem thử miễn phí</AdminBadge>
                                )}
                                {lesson.resourceCount > 0 && (
                                  <AdminBadge variant="neutral">
                                    {lesson.resourceCount} tài liệu
                                  </AdminBadge>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {formatDuration(lesson.durationSeconds)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            </AdminCard>
          </div>

          {!canPublish && (
            <AlertMessage
              variant="warning"
              message="Khóa học chưa đủ điều kiện xuất bản công khai vì chưa có bài học đang hoạt động tính vào tiến độ. Bạn vẫn có thể Lưu bản nháp để tiếp tục hoàn thiện sau, hoặc quay lại Bước 2 để thêm bài học."
            />
          )}

          {/* Step 3 Action Bar */}
          <AdminCard className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AdminButton
                type="button"
                variant="secondary"
                size="md"
                disabled={publishing}
                onClick={() => setCurrentStep(2)}
              >
                <IconChevronLeft className="h-4 w-4" />
                <span>Quay lại Bước 2</span>
              </AdminButton>

              <div className="flex flex-wrap items-center gap-2.5">
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setPreviewOpen(true)}
                >
                  <IconExternalLink className="h-4 w-4 text-blue-700" />
                  <span>Xem trước khóa học</span>
                </AdminButton>

                <AdminButton
                  type="button"
                  variant="warning"
                  size="md"
                  loading={publishing}
                  onClick={() => void handleSaveDraftAndFinish()}
                >
                  Lưu bản nháp
                </AdminButton>

                <AdminButton
                  type="button"
                  variant="success"
                  size="md"
                  disabled={!canPublish}
                  loading={publishing}
                  onClick={() => void handlePublishCourse()}
                >
                  <IconCheck className="h-4 w-4" />
                  <span>Xuất bản khóa học</span>
                </AdminButton>
              </div>
            </div>
          </AdminCard>
        </div>
      )}

      {/* ==================== MODAL: COURSE PREVIEW ==================== */}
      <AdminModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Xem trước giao diện khóa học"
        subtitle="Mô phỏng cách học viên sẽ thấy khóa học này trên nền tảng English Lab AI sau khi xuất bản."
        maxWidthClass="max-w-4xl"
        footer={
          <AdminButton type="button" variant="primary" onClick={() => setPreviewOpen(false)}>
            Đóng xem trước
          </AdminButton>
        }
      >
        <div className="space-y-6">
          {/* Simulated Hero Banner */}
          <div className="grid gap-6 rounded-lg bg-slate-900 p-6 text-white md:grid-cols-12">
            <div className="space-y-3 md:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-700/20 px-2.5 py-0.5 text-xs font-semibold text-blue-200">
                  {courseDetail?.level ?? level}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-slate-200">
                  {contentStats.sectionCount} chương · {contentStats.totalLessons} bài học
                </span>
              </div>
              <h3 className="text-xl font-bold leading-snug">{courseDetail?.title ?? title}</h3>
              <p className="text-xs leading-relaxed text-slate-300">
                {(courseDetail?.description ?? description).trim() ||
                  "Chưa có mô tả chi tiết cho khóa học này."}
              </p>
              <div className="flex items-center gap-3 pt-2">
                <span className="text-2xl font-extrabold text-emerald-400">
                  {formatCurrencyVnd(courseDetail?.price ?? (Number(price) || 0))}
                </span>
                <span className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white opacity-90">
                  Đăng ký học ngay (Xem trước)
                </span>
              </div>
            </div>

            <div className="md:col-span-5">
              {previewYouTubeId ? (
                <div className="aspect-video overflow-hidden rounded-md border border-slate-700 bg-black">
                  <iframe
                    src={`https://www.youtube.com/embed/${previewYouTubeId}`}
                    title="Video giới thiệu khóa học"
                    className="h-full w-full"
                    allowFullScreen
                  />
                </div>
              ) : courseDetail?.previewVideoUrl &&
                (courseDetail.previewVideoType === "Upload" ||
                  courseDetail.previewVideoType === "ExternalUrl") ? (
                <video
                  src={courseDetail.previewVideoUrl}
                  controls
                  poster={displayThumb ?? undefined}
                  className="aspect-video w-full rounded-md border border-slate-700 bg-black object-cover"
                />
              ) : displayThumb ? (
                <img
                  src={displayThumb}
                  alt={courseDetail?.title ?? title}
                  className="aspect-video w-full rounded-md border border-slate-700 object-cover"
                />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-xs text-slate-400">
                  Chưa có ảnh / video giới thiệu
                </div>
              )}
            </div>
          </div>

          {objectiveLines.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
              <h4 className="text-sm font-bold text-slate-900">Bạn sẽ đạt được gì?</h4>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {objectiveLines.map((line, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-slate-700">
                    <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Nội dung chương trình học</h4>
            {!courseContent || courseContent.sections.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Chưa có chương học nào.
              </p>
            ) : (
              courseContent.sections.map((section) => (
                <div
                  key={section.sectionId}
                  className="overflow-hidden rounded-md border border-slate-200 bg-white"
                >
                  <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-900">
                    <span>
                      Chương {section.sortOrder}: {section.title}
                    </span>
                    <span className="font-normal text-slate-500">
                      {section.lessons.length} bài học
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {section.lessons.map((lesson) => (
                      <div
                        key={lesson.lessonId}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">{lesson.title}</span>
                          {lesson.isPreview ? (
                            <AdminBadge variant="indigo">Xem thử miễn phí</AdminBadge>
                          ) : (
                            <AdminBadge variant="neutral">Dành cho học viên</AdminBadge>
                          )}
                        </div>
                        <span className="text-slate-500 tabular-nums">
                          {formatDuration(lesson.durationSeconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </AdminModal>

      {/* ==================== MODAL: SECTION ==================== */}
      <AdminModal
        open={sectionModal !== null}
        onClose={() => {
          if (!savingContent) setSectionModal(null);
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
              <span>Đang hoạt động</span>
            </label>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={savingContent}
                onClick={() => setSectionModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="primary" loading={savingContent}>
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
          if (!savingContent) setLessonModal(null);
        }}
        title={
          lessonModal?.mode === "create"
            ? "Thêm bài học mới"
            : `Chỉnh sửa bài học #${lessonModal?.lessonId ?? ""}`
        }
        subtitle="Tải video MP4 cục bộ (tự động nhận diện thời lượng), nhúng YouTube hoặc URL ngoài và thiết lập xem thử miễn phí."
        maxWidthClass="max-w-2xl"
      >
        {lessonModal && courseContent && (
          <form onSubmit={handleSaveLesson} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Chương *
                </label>
                <AdminSelect
                  value={lessonModal.sectionId}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, sectionId: Number(e.target.value) })
                  }
                >
                  {courseContent.sections.map((s) => (
                    <option key={s.sectionId} value={s.sectionId}>
                      Chương {s.sortOrder}: {s.title}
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
                placeholder="Ví dụ: Bài 1 - Giới thiệu bảng phiên âm IPA"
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
                    File hiện tại:{" "}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5">
                      {lessonModal.videoUrl}
                    </code>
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
                placeholder={"VD: Phân biệt cách dùng thì Hiện tại đơn và Hiện tại tiếp diễn\nÁp dụng làm đúng ít nhất 80% câu hỏi Part 5 TOEIC"}
                className="w-full rounded-md border border-slate-200 bg-white/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nội dung bài học / Mô tả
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
                Transcript / Nội dung bài giảng (dùng cho Gemini AI sinh câu hỏi)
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

            <div className="flex flex-wrap gap-5 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={lessonModal.isPreview}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, isPreview: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Cho phép xem thử miễn phí (Preview)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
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

            {savingContent && lessonModal.videoFile && (
              <AlertMessage
                variant="info"
                message="Đang tải tệp video MP4 lên máy chủ (≤ 200 MB), vui lòng chờ trong giây lát..."
              />
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <AdminButton
                type="button"
                variant="secondary"
                disabled={savingContent}
                onClick={() => setLessonModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="primary" loading={savingContent}>
                {savingContent ? "Đang tải lên & lưu..." : "Lưu bài học"}
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== MODAL: RESOURCE ==================== */}
      <AdminModal
        open={resourceModal !== null}
        onClose={() => {
          if (!savingContent) setResourceModal(null);
        }}
        title="Thêm tài liệu PDF / Đính kèm"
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
                disabled={savingContent}
                onClick={() => setResourceModal(null)}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="success" loading={savingContent}>
                Lưu tài liệu
              </AdminButton>
            </div>
          </form>
        )}
      </AdminModal>

      {/* ==================== CONFIRM DELETE DIALOG ==================== */}
      <AdminConfirmDialog
        open={confirmState !== null}
        variant="danger"
        loading={savingContent}
        title={
          confirmState?.type === "deleteSection"
            ? `Xóa chương "${confirmState.title}"?`
            : confirmState?.type === "deleteLesson"
              ? `Xóa bài học "${confirmState.title}"?`
              : confirmState?.type === "deleteResource"
                ? `Xóa tài liệu "${confirmState.fileName}"?`
                : ""
        }
        description={
          confirmState?.type === "deleteSection"
            ? "Toàn bộ bài học và tài liệu trong chương này cũng sẽ bị xóa."
            : confirmState?.type === "deleteLesson"
              ? "Bài học và các tài liệu đính kèm bên trong sẽ bị xóa."
              : "Tài liệu đính kèm này sẽ bị gỡ khỏi bài học."
        }
        confirmLabel="Xác nhận xóa"
        onCancel={() => {
          if (!savingContent) setConfirmState(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
