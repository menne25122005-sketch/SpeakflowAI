"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  formatDuration,
  formatFileSize,
  getCourseStatusLabel,
  parseApiError,
  readVideoDurationSeconds,
} from "@/lib/format";
import { courseService } from "@/services";
import type {
  AdminCourseContentResponse,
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

export default function AdminCourseContentPage() {
  const params = useParams<{ courseId: string }>();
  const router = useRouter();
  const courseId = Number(params?.courseId);

  const [content, setContent] = useState<AdminCourseContentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error" | "info";
    message: string;
    details?: string[];
  } | null>(null);

  const [sectionModal, setSectionModal] = useState<SectionModalState | null>(null);
  const [lessonModal, setLessonModal] = useState<LessonModalState | null>(null);
  const [resourceModal, setResourceModal] = useState<ResourceModalState | null>(null);
  const [autoDetectedDuration, setAutoDetectedDuration] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [cloning, setCloning] = useState(false);

  const loadContent = useCallback(async () => {
    if (!courseId || Number.isNaN(courseId)) return;
    setLoading(true);
    try {
      const data = await courseService.getCourseContent(courseId);
      setContent(data);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể tải nội dung chương trình học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  async function handleCloneCourse() {
    if (!content) return;
    if (
      !window.confirm(
        `Nhân bản khóa học "${content.courseTitle}" sang phiên bản bản nháp (Draft) mới để chỉnh sửa giáo trình?`,
      )
    ) {
      return;
    }
    setCloning(true);
    setFeedback(null);
    try {
      const cloned = await courseService.cloneCourse(content.courseId);
      router.push(`/admin/courses/${cloned.courseId}/content`);
    } catch (err) {
      const parsed = parseApiError(err, "Không thể nhân bản khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setCloning(false);
    }
  }

  async function handleChangeCourseStatus(newStatus: CourseStatus) {
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.changeCourseStatus(courseId, { status: newStatus });
      setFeedback({
        variant: "success",
        message:
          newStatus === "Published"
            ? "Đã xuất bản khóa học công khai."
            : "Đã ẩn khóa học khỏi danh mục công khai.",
      });
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thay đổi trạng thái khóa học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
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
        setFeedback({ variant: "success", message: "Đã thêm chương học mới." });
      } else if (sectionModal.sectionId) {
        await courseService.updateSection(sectionModal.sectionId, {
          title: sectionModal.title.trim(),
          sortOrder: sectionModal.sortOrder,
          isActive: sectionModal.isActive,
        });
        setFeedback({ variant: "success", message: "Đã cập nhật chương học." });
      }
      setSectionModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu chương học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSection(sectionId: number, title: string) {
    if (!window.confirm(`Xác nhận xóa chương "${title}" và toàn bộ bài học bên trong?`)) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteSection(sectionId);
      setFeedback({ variant: "success", message: `Đã xóa chương "${title}".` });
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa chương học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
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
        setFeedback({ variant: "success", message: "Đã thêm bài học mới thành công." });
      } else if (lessonModal.lessonId) {
        await courseService.updateLesson(lessonModal.lessonId, payload);
        setFeedback({ variant: "success", message: "Đã cập nhật bài học thành công." });
      }
      setLessonModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể lưu bài học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLesson(lessonId: number, title: string) {
    if (!window.confirm(`Xác nhận xóa bài học "${title}"?`)) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteLesson(lessonId);
      setFeedback({ variant: "success", message: `Đã xóa bài học "${title}".` });
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa bài học.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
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
      setFeedback({ variant: "success", message: "Đã đính kèm tài liệu vào bài học." });
      setResourceModal(null);
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể thêm tài liệu đính kèm.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteResource(resourceId: number, fileName: string) {
    if (!window.confirm(`Xác nhận xóa tài liệu "${fileName}"?`)) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await courseService.deleteLessonResource(resourceId);
      setFeedback({ variant: "success", message: `Đã xóa tài liệu "${fileName}".` });
      await loadContent();
    } catch (err) {
      const parsed = parseApiError(err, "Không thể xóa tài liệu.");
      setFeedback({ variant: "error", message: parsed.message, details: parsed.details });
    } finally {
      setSaving(false);
    }
  }

  if (loading && !content) {
    return <div className="h-96 animate-pulse rounded-2xl bg-white" />;
  }

  if (!content) {
    return (
      <div className="space-y-4">
        <AlertMessage variant="error" message="Không tìm thấy khóa học." />
        <Link href="/admin/courses" className="text-sm font-semibold text-indigo-700 hover:underline">
          ← Quay lại danh sách khóa học
        </Link>
      </div>
    );
  }

  const enrolledCount = content.enrolledCount ?? (content.hasEnrollments ? 1 : 0);
  const completedCount = content.completedCount ?? 0;
  const inProgressCount = content.inProgressCount ?? Math.max(0, enrolledCount - completedCount);
  const isEnrolledLocked = enrolledCount > 0;

  return (
    <div className="space-y-5">
      {/* Enrolled Course Structure Protection Banner */}
      {isEnrolledLocked && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950 shadow-2xs">
          <div className="space-y-1">
            <p className="font-bold text-amber-900">
              ⚠️ Bảo vệ khung chương trình khóa học đang có học viên
            </p>
            <p className="text-xs leading-relaxed text-amber-900">
              Khóa học này đã có <strong>{enrolledCount}</strong> học viên đăng ký (
              <strong>{inProgressCount}</strong> đang học · <strong>{completedCount}</strong> đã hoàn thành). Để tránh ảnh hưởng tiến độ người học, hệ thống khóa thêm/xóa/sắp xếp lại chương &amp; bài học. Hãy bấm{" "}
              <strong>[Nhân bản sang phiên bản mới]</strong> để cập nhật giáo trình và ẩn bản cũ.
            </p>
          </div>
          <button
            type="button"
            disabled={cloning}
            onClick={() => void handleCloneCourse()}
            className="shrink-0 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-50"
          >
            {cloning ? "Đang nhân bản..." : "Nhân bản sang phiên bản mới"}
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{content.courseTitle}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                content.courseStatus === "Published"
                  ? "bg-emerald-100 text-emerald-800"
                  : content.courseStatus === "Hidden"
                    ? "bg-slate-200 text-slate-700"
                    : "bg-amber-100 text-amber-800"
              }`}
            >
              {getCourseStatusLabel(content.courseStatus)}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Số bài học hoạt động tính vào tiến độ:{" "}
            <strong className="text-indigo-700">{content.activeCountedLessonsCount}</strong>
            {isEnrolledLocked && (
              <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                {enrolledCount} học viên đã đăng ký (khóa thêm/xóa chương &amp; bài)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isEnrolledLocked}
            title={
              isEnrolledLocked
                ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                : undefined
            }
            onClick={openCreateSection}
            className="rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            + Thêm chương
          </button>
          {content.sections.length > 0 && (
            <button
              type="button"
              disabled={isEnrolledLocked}
              title={
                isEnrolledLocked
                  ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                  : undefined
              }
              onClick={() => openCreateLesson(content.sections[0].sectionId)}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              + Thêm bài học
            </button>
          )}
          <button
            type="button"
            disabled={cloning}
            onClick={() => void handleCloneCourse()}
            className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
          >
            {cloning ? "Đang nhân bản..." : "Nhân bản phiên bản mới"}
          </button>
          {content.courseStatus !== "Published" ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleChangeCourseStatus("Published")}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Xuất bản khóa học
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleChangeCourseStatus("Hidden")}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              Ẩn khóa học
            </button>
          )}
          <Link
            href={`/admin/courses/${content.courseId}/edit`}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Sửa khóa học
          </Link>
          <Link
            href="/admin/courses"
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Danh sách
          </Link>
        </div>
      </div>

      {feedback && (
        <AlertMessage
          variant={feedback.variant}
          message={feedback.message}
          details={feedback.details}
          onClose={() => setFeedback(null)}
        />
      )}

      {content.activeCountedLessonsCount === 0 && content.courseStatus !== "Published" && (
        <AlertMessage
          variant="warning"
          message="Khóa học cần có ít nhất 1 bài học đang hoạt động (thuộc chương đang hoạt động) và được tính vào tiến độ mới có thể xuất bản công khai."
        />
      )}

      {/* Sections & Lessons Tree */}
      {content.sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <p className="text-sm text-slate-600">Khóa học chưa có chương học nào.</p>
          <button
            type="button"
            onClick={openCreateSection}
            className="mt-3 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            + Tạo chương đầu tiên
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {content.sections.map((section) => (
            <section
              key={section.sectionId}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-900 px-2 py-0.5 text-xs font-bold text-white">
                    Chương {section.sortOrder}
                  </span>
                  <h2 className="text-sm font-bold text-slate-900">{section.title}</h2>
                  {!section.isActive && (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      Đang ẩn
                    </span>
                  )}
                  {section.hasProgressRecords && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                      Đã khóa cấu trúc
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={isEnrolledLocked}
                    title={
                      isEnrolledLocked
                        ? "Khóa học đã có học viên đăng ký. Vui lòng nhân bản sang phiên bản mới."
                        : undefined
                    }
                    onClick={() => openCreateLesson(section.sectionId)}
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    + Bài học
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditSection(section)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Sửa chương
                  </button>
                  {!section.hasProgressRecords && !isEnrolledLocked && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteSection(section.sectionId, section.title)}
                      className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>

              {section.lessons.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-500">
                  Chưa có bài học nào trong chương này.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {section.lessons.map((lesson) => (
                    <div key={lesson.lessonId} className="space-y-2.5 px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-xs font-semibold text-slate-400">
                            #{lesson.sortOrder}
                          </span>
                          <span className="font-semibold text-slate-900">{lesson.title}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {lesson.videoSourceType}
                          </span>
                          <span className="text-xs text-slate-500">
                            ({formatDuration(lesson.durationSeconds)})
                          </span>
                          {lesson.isPreview && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                              Preview
                            </span>
                          )}
                          {lesson.isCountedForProgress && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Tính tiến độ
                            </span>
                          )}
                          {!lesson.isActive && (
                            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                              Ẩn
                            </span>
                          )}
                          {lesson.hasProgressRecords && (
                            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                              Có tiến độ HV
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <Link
                            href={`/learn/${content.courseId}/${lesson.lessonId}`}
                            target="_blank"
                            className="rounded-lg border border-sky-200 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                          >
                            Xem thử
                          </Link>
                          <button
                            type="button"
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
                            className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            + Tài liệu ({lesson.resourceCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditLesson(lesson.lessonId)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Sửa
                          </button>
                          {!lesson.hasProgressRecords && !isEnrolledLocked && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteLesson(lesson.lessonId, lesson.title)}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Resources List */}
                      {lesson.resources.length > 0 && (
                        <div className="ml-4 border-l-2 border-indigo-100 pl-3">
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Tài liệu đính kèm
                          </p>
                          <ul className="space-y-1">
                            {lesson.resources.map((res) => (
                              <li
                                key={res.resourceId}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                    {res.resourceType}
                                  </span>
                                  <a
                                    href={res.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-indigo-700 hover:underline"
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
                                  onClick={() => handleDeleteResource(res.resourceId, res.fileName)}
                                  className="text-xs font-semibold text-rose-600 hover:underline"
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
            </section>
          ))}
        </div>
      )}

      {/* ==================== MODAL: SECTION ==================== */}
      {sectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {sectionModal.mode === "create" ? "Thêm chương học mới" : "Chỉnh sửa chương học"}
            </h2>
            <form onSubmit={handleSaveSection} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên chương *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={sectionModal.title}
                  onChange={(e) => setSectionModal({ ...sectionModal, title: e.target.value })}
                  placeholder="Ví dụ: Chương 1 - Phát âm chuẩn nền tảng"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Thứ tự sắp xếp *
                </label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  required
                  disabled={isEnrolledLocked}
                  value={sectionModal.sortOrder}
                  onChange={(e) =>
                    setSectionModal({ ...sectionModal, sortOrder: Number(e.target.value) || 1 })
                  }
                  className="w-32 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500 disabled:bg-slate-100"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={sectionModal.isActive}
                  onChange={(e) => setSectionModal({ ...sectionModal, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-700"
                />
                <span>Đang hoạt động (hiển thị với học viên mới)</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSectionModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Lưu chương"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: LESSON ==================== */}
      {lessonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <div className="my-6 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {lessonModal.mode === "create"
                ? "Thêm bài học mới"
                : `Chỉnh sửa bài học #${lessonModal.lessonId}`}
            </h2>

            {lessonModal.isStructureLocked && (
              <AlertMessage
                variant="info"
                className="mt-3"
                message="Bài học đã có dữ liệu tiến độ của học viên. Hệ thống khóa cố định Chương và cờ Tính vào tiến độ theo quy tắc bảo toàn snapshot v2.0 Final."
              />
            )}

            <form onSubmit={handleSaveLesson} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Chương *</label>
                  <select
                    disabled={lessonModal.isStructureLocked || isEnrolledLocked}
                    value={lessonModal.sectionId}
                    onChange={(e) =>
                      setLessonModal({ ...lessonModal, sectionId: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    {content.sections.map((s) => (
                      <option key={s.sectionId} value={s.sectionId}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nguồn video *
                  </label>
                  <select
                    value={lessonModal.videoSourceType}
                    onChange={(e) =>
                      setLessonModal({
                        ...lessonModal,
                        videoSourceType: e.target.value as VideoSourceType,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Upload">Tải lên MP4 cục bộ (≤ 200 MB)</option>
                    <option value="YouTube">Nhúng link YouTube</option>
                    <option value="ExternalUrl">URL MP4 trực tiếp</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên bài học *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={lessonModal.title}
                  onChange={(e) => setLessonModal({ ...lessonModal, title: e.target.value })}
                  placeholder="Ví dụ: Bài 1 - Cấu trúc thì Hiện tại đơn"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {lessonModal.videoSourceType === "Upload" ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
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
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
                  />
                  {lessonModal.videoFile && (
                    <p className="mt-1 text-xs text-indigo-700">
                      Đã chọn: {lessonModal.videoFile.name} ({formatFileSize(lessonModal.videoFile.size)})
                      {autoDetectedDuration
                        ? ` · Tự nhận diện thời lượng: ${formatDuration(autoDetectedDuration)} (${autoDetectedDuration}s)`
                        : ""}
                    </p>
                  )}
                  {lessonModal.mode === "edit" && lessonModal.videoUrl && !lessonModal.videoFile && (
                    <p className="mt-1 text-xs text-slate-500">
                      File hiện tại: <code>{lessonModal.videoUrl}</code>
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Đường dẫn video ({lessonModal.videoSourceType}) *
                  </label>
                  <input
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
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thời lượng (giây)
                  </label>
                  <input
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
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Thứ tự sắp xếp *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    required
                    disabled={isEnrolledLocked}
                    value={lessonModal.sortOrder}
                    onChange={(e) =>
                      setLessonModal({ ...lessonModal, sortOrder: Number(e.target.value) || 1 })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mô tả bài học
                </label>
                <textarea
                  rows={2}
                  value={lessonModal.description}
                  onChange={(e) => setLessonModal({ ...lessonModal, description: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nội dung bài giảng / Transcript (nguồn cho AI sinh câu hỏi GĐ 5)
                </label>
                <textarea
                  rows={3}
                  value={lessonModal.transcriptText}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, transcriptText: e.target.value })
                  }
                  placeholder="Dán nội dung bài giảng hoặc phụ đề tiếng Anh..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-5 text-sm text-slate-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={lessonModal.isPreview}
                    onChange={(e) =>
                      setLessonModal({ ...lessonModal, isPreview: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Cho phép xem trước (Preview)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={lessonModal.isStructureLocked}
                    checked={lessonModal.isCountedForProgress}
                    onChange={(e) =>
                      setLessonModal({ ...lessonModal, isCountedForProgress: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Tính vào tiến độ</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={lessonModal.isActive}
                    onChange={(e) => setLessonModal({ ...lessonModal, isActive: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300"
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
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setLessonModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  {saving ? "Đang tải lên & lưu..." : "Lưu bài học"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RESOURCE ==================== */}
      {resourceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Đính kèm tài liệu</h2>
            <p className="mt-0.5 text-xs text-slate-500">Bài học: {resourceModal.lessonTitle}</p>

            <form onSubmit={handleSaveResource} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên hiển thị tài liệu *
                </label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={resourceModal.fileName}
                  onChange={(e) => setResourceModal({ ...resourceModal, fileName: e.target.value })}
                  placeholder="Ví dụ: Slide bài giảng Chương 1.pdf"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Loại tài liệu *
                </label>
                <select
                  value={resourceModal.resourceType}
                  onChange={(e) =>
                    setResourceModal({
                      ...resourceModal,
                      resourceType: e.target.value as ResourceType,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="PDF">PDF</option>
                  <option value="DOCX">DOCX</option>
                  <option value="PPTX">PPTX</option>
                  <option value="TXT">TXT</option>
                  <option value="Link">Link URL ngoài</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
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
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Hoặc nhập URL tài liệu (nếu không tải file)
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={resourceModal.externalUrl}
                  onChange={(e) =>
                    setResourceModal({ ...resourceModal, externalUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setResourceModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? "Đang tải lên..." : "Lưu tài liệu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
