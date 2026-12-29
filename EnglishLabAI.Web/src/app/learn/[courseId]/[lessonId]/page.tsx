"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseCertificateStatusBox } from "@/components/CourseCertificateStatusBox";
import { CourseDiscussionPanel } from "@/components/CourseDiscussionPanel";
import {
  LESSON_COMPLETION_THRESHOLD_PERCENT,
  VideoLessonPlayer,
  type VideoProgressTick,
} from "@/components/VideoLessonPlayer";
import { useAuth } from "@/hooks/useAuth";
import {
  formatAttemptsSummary,
  getAssessmentTypeMeta,
  getSessionStateMeta,
} from "@/lib/examSession";
import {
  formatDateTime,
  formatDuration,
  formatFileSize,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { ApiError, learningService } from "@/services";
import type { LearnLessonResponse, LearnResourceResponse } from "@/types";

type ClassroomTabKey = "overview" | "resources" | "quizzes" | "discussion";

function getResourceFormatBadge(resource: LearnResourceResponse): {
  label: string;
  className: string;
  canPreviewInBrowser: boolean;
} {
  const type = (resource.resourceType || "").toUpperCase();
  const urlLower = (resource.fileUrl || "").toLowerCase();

  if (type === "PDF" || urlLower.endsWith(".pdf")) {
    return {
      label: "PDF",
      className: "border-red-200 bg-red-50 text-red-700",
      canPreviewInBrowser: true,
    };
  }
  if (type === "DOCX" || type === "DOC" || urlLower.endsWith(".docx") || urlLower.endsWith(".doc")) {
    return {
      label: "DOCX",
      className: "border-blue-200 bg-blue-50 text-blue-700",
      canPreviewInBrowser: false,
    };
  }
  if (type === "LINK" || /^https?:\/\//i.test(resource.fileUrl)) {
    return {
      label: "LINK",
      className: "border-amber-200 bg-amber-100 text-amber-800",
      canPreviewInBrowser: true,
    };
  }
  return {
    label: type || "FILE",
    className: "border-slate-200 bg-slate-100 text-slate-700",
    canPreviewInBrowser: false,
  };
}

export default function LearnLessonPage() {
  const params = useParams<{ courseId: string; lessonId: string }>();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const [discussionCount, setDiscussionCount] = useState<number | null>(null);
  const [videoFallbackMode, setVideoFallbackMode] = useState(false);
  const [underThresholdHint, setUnderThresholdHint] = useState<string | null>(null);
  const courseIdNum = Number(params?.courseId);
  const lessonIdNum = Number(params?.lessonId);

  const [lesson, setLesson] = useState<LearnLessonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [activeTab, setActiveTab] = useState<ClassroomTabKey>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedSectionIds, setExpandedSectionIds] = useState<Record<number, boolean>>({});

  const [savingHint, setSavingHint] = useState<string | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [newlyIssuedCertCode, setNewlyIssuedCertCode] = useState<string | null>(null);

  // Self-check lesson questions state
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});

  const lessonRef = useRef<LearnLessonResponse | null>(null);
  useEffect(() => {
    lessonRef.current = lesson;
  }, [lesson]);

  // Load lesson data cleanly without synchronous setState in effect
  useEffect(() => {
    let cancelled = false;
    let forbiddenRedirectTimer: number | null = null;

    if (!lessonIdNum || Number.isNaN(lessonIdNum)) {
      const t = window.setTimeout(() => {
        if (!cancelled) {
          setError("Mã bài học không hợp lệ.");
          setLoading(false);
        }
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }

    void learningService
      .watchLesson(lessonIdNum, Number.isFinite(courseIdNum) && courseIdNum > 0 ? courseIdNum : undefined)
      .then((data) => {
        if (cancelled) return;
        setLesson(data);
        setError(null);
        setForbidden(false);
        setSavingHint(null);
        setNewlyIssuedCertCode(null);
        setSelectedAnswers({});
        setCheckedQuestions({});
        setExpandedSectionIds((prev) => ({
          ...prev,
          [data.sectionId]: true,
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        const is403 = err instanceof ApiError && err.status === 403;
        setForbidden(is403);
        setError(parseApiError(err, "Không thể tải nội dung bài học.").message);
        if (is403 && Number.isFinite(courseIdNum) && courseIdNum > 0) {
          forbiddenRedirectTimer = window.setTimeout(() => {
            if (!cancelled) {
              router.replace(`/courses/${courseIdNum}`);
            }
          }, 2600);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (forbiddenRedirectTimer !== null) {
        window.clearTimeout(forbiddenRedirectTimer);
      }
    };
  }, [courseIdNum, lessonIdNum, router]);

  // Esc closes mobile drawer
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileDrawerOpen]);

  const sendProgressUpdate = useCallback(
    async (tick: VideoProgressTick) => {
      const current = lessonRef.current;
      if (!current || !current.isEnrolled) {
        return;
      }

      try {
        const res = await learningService.updateProgress({
          lessonId: current.currentLessonId,
          lastPositionSeconds: Math.max(0, Math.floor(tick.positionSeconds)),
          progressPercent: Math.min(100, Math.max(0, Number(tick.watchedPercent.toFixed(2)))),
          watchedPercent: Math.min(100, Math.max(0, Number(tick.watchedPercent.toFixed(2)))),
          markCompleted: tick.markCompleted,
        });

        if (res.succeeded) {
          if (tick.endedUnderThreshold && res.lessonStatus !== "Completed") {
            setUnderThresholdHint(
              `Bạn mới xem thực tế ${res.lessonProgressPercent}% thời lượng (tua cóc không được tính %). Cần xem đủ ${LESSON_COMPLETION_THRESHOLD_PERCENT}% để hoàn thành bài học.`,
            );
          } else if (res.lessonStatus === "Completed") {
            setUnderThresholdHint(null);
          }
          setSavingHint(
            `Đã lưu tiến độ thực tế: ${res.lessonProgressPercent}% (${formatDuration(res.lastPositionSeconds)})`,
          );
          if (res.newlyIssuedCertificateCode) {
            setNewlyIssuedCertCode(res.newlyIssuedCertificateCode);
          }

          setLesson((prev) => {
            if (!prev || prev.currentLessonId !== current.currentLessonId) return prev;
            return {
              ...prev,
              lessonProgressStatus: res.lessonStatus,
              lessonProgressPercent: res.lessonProgressPercent,
              lastPositionSeconds: res.lastPositionSeconds,
              completedRequiredLessons: res.completedRequiredLessons,
              totalRequiredLessons: res.totalRequiredLessons,
              courseProgressPercent: res.courseProgressPercent,
              certificateCode: res.certificateCode ?? prev.certificateCode,
              sections: prev.sections.map((sec) => ({
                ...sec,
                lessons: sec.lessons.map((item) =>
                  item.lessonId === prev.currentLessonId
                    ? {
                        ...item,
                        progressStatus: res.lessonStatus,
                        progressPercent: res.lessonProgressPercent,
                        lastPositionSeconds: res.lastPositionSeconds,
                      }
                    : item,
                ),
              })),
            };
          });
        }
      } catch {
        // Không làm gián đoạn quá trình học nếu mạng tạm chập chờn
      }
    },
    [],
  );

  async function handleManualComplete() {
    if (!lesson || !lesson.isEnrolled || markingComplete) return;
    setMarkingComplete(true);
    try {
      await sendProgressUpdate({
        positionSeconds: Math.max(lesson.lastPositionSeconds, lesson.durationSeconds),
        watchedPercent: 100,
        markCompleted: true,
      });
    } finally {
      setMarkingComplete(false);
    }
  }

  function toggleSection(sectionId: number) {
    setExpandedSectionIds((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  }

  const tabs = useMemo(
    () => [
      { key: "overview" as const, label: "Tổng quan bài học", count: null },
      {
        key: "resources" as const,
        label: "Tài liệu đính kèm",
        count: lesson?.resources.length ?? 0,
      },
      {
        key: "quizzes" as const,
        label: "Bài kiểm tra",
        count: lesson?.quizzes.length ?? 0,
      },
      {
        key: "discussion" as const,
        label: "Thảo luận",
        count: discussionCount,
      },
    ],
    [lesson?.resources.length, lesson?.quizzes.length, discussionCount],
  );

  if (loading && !lesson) {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="liquid-glass h-[480px] animate-pulse rounded-lg lg:col-span-8" />
        <div className="liquid-glass h-[480px] animate-pulse rounded-lg lg:col-span-4" />
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-8">
        <AlertMessage
          variant={forbidden ? "warning" : "error"}
          message={error || "Không thể mở bài học."}
        />
        {forbidden && Number.isFinite(courseIdNum) && courseIdNum > 0 && (
          <p className="text-xs text-slate-600">
            Đang tự động chuyển về trang giới thiệu khóa học...
          </p>
        )}
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/my-courses"
            className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Khóa học của tôi
          </Link>
          <Link
            href={Number.isFinite(courseIdNum) && courseIdNum > 0 ? `/courses/${courseIdNum}` : "/courses"}
            className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Xem khóa học
          </Link>
        </div>
      </div>
    );
  }

  const isCompleted = lesson.lessonProgressStatus === "Completed";
  const hasLessonVideo = Boolean(lesson.youTubeVideoId || lesson.videoUrl);
  const canManualMarkComplete =
    !hasLessonVideo ||
    videoFallbackMode ||
    lesson.durationSeconds <= 0 ||
    lesson.lessonProgressPercent >= LESSON_COMPLETION_THRESHOLD_PERCENT;
  const activeCertCode = newlyIssuedCertCode || lesson.certificateCode;
  const objectiveLines = lesson.lessonObjectives
    ? lesson.lessonObjectives
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  const renderSidebarBody = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Sidebar Header: Course Title + Overall Progress */}
      <div className="border-b border-slate-200/80 px-4 py-4">
        <p className="text-[11px] font-semibold tracking-[0.06em] text-slate-600 uppercase">
          Giáo trình khóa học
        </p>
        <h2 className="font-heading mt-0.5 line-clamp-2 text-sm font-semibold text-slate-900">
          {lesson.courseTitle}
        </h2>
        {lesson.isEnrolled && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-slate-700">
                <strong className="text-slate-900">{lesson.completedRequiredLessons}</strong> /{" "}
                {lesson.totalRequiredLessons} bài học
              </span>
              <span
                className={`font-bold ${
                  lesson.courseProgressPercent >= 100 ? "text-emerald-600" : "text-blue-700"
                }`}
              >
                {lesson.courseProgressPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
              <div
                className={`h-full rounded-full transition-all ${
                  lesson.courseProgressPercent >= 100 ? "bg-emerald-500" : "bg-blue-700"
                }`}
                style={{ width: `${Math.min(100, lesson.courseProgressPercent)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Accordion Sections */}
      <div className="flex-1 divide-y divide-slate-200/75 overflow-y-auto">
        {lesson.sections.map((section, sIdx) => {
          const isExpanded =
            expandedSectionIds[section.sectionId] ?? section.sectionId === lesson.sectionId;
          const completedInSection = section.lessons.filter(
            (l) => l.progressStatus === "Completed",
          ).length;

          return (
            <div key={section.sectionId}>
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => toggleSection(section.sectionId)}
                className="flex w-full items-center justify-between gap-2 bg-slate-50/75 px-4 py-3 text-left transition-colors hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900">
                    Chương {sIdx + 1}: {section.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                    {lesson.isEnrolled
                      ? `${completedInSection}/${section.lessons.length} bài hoàn thành`
                      : `${section.lessons.length} bài học`}
                  </p>
                </div>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 ${
                    isExpanded ? "rotate-180" : ""
                  }`}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="m6 8 4 4 4-4" />
                </svg>
              </button>

              {isExpanded && (
                <ul className="divide-y divide-slate-200/60">
                  {section.lessons.map((item) => {
                    const isCurrent = item.lessonId === lesson.currentLessonId;
                    const itemCompleted = item.progressStatus === "Completed";
                    const itemInProgress = item.progressStatus === "InProgress";

                    const statusIndicator = itemCompleted ? (
                      <span
                        aria-label="Hoàn thành"
                        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"
                      >
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2.2} className="h-2.5 w-2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8.5 6.5 11.5 12.5 5" />
                        </svg>
                      </span>
                    ) : itemInProgress ? (
                      <span
                        aria-label="Đang học"
                        className="mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-blue-700 bg-blue-50"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-blue-700" />
                      </span>
                    ) : (
                      <span
                        aria-label="Chưa học"
                        className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300 bg-white"
                      />
                    );

                    const rowContent = (
                      <div className="flex items-start gap-2.5">
                        {statusIndicator}
                        <div className="min-w-0 flex-1">
                          <p
                            className={`line-clamp-2 text-xs leading-snug ${
                              isCurrent ? "font-semibold text-blue-700" : "font-medium text-slate-800"
                            }`}
                          >
                            {item.title}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                            <span>{formatDuration(item.durationSeconds)}</span>
                            {item.isPreview && !lesson.isEnrolled && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.2 text-[10px] font-semibold text-blue-700">
                                Xem trước
                              </span>
                            )}
                            {!item.canAccess && (
                              <span className="text-[10px] font-medium text-slate-400">Đã khóa</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );

                    if (!item.canAccess) {
                      return (
                        <li
                          key={item.lessonId}
                          className="cursor-not-allowed bg-slate-50/40 px-4 py-3 opacity-65"
                        >
                          {rowContent}
                        </li>
                      );
                    }

                    return (
                      <li key={item.lessonId}>
                        <Link
                          href={`/learn/${lesson.courseId}/${item.lessonId}`}
                          onClick={onNavigate}
                          aria-current={isCurrent ? "page" : undefined}
                          className={`block px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
                            isCurrent
                              ? "border-l-2 border-l-blue-700 bg-blue-50/85"
                              : "hover:bg-white/65"
                          }`}
                        >
                          {rowContent}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top Classroom Header Bar */}
      <div className="liquid-glass flex flex-col gap-3 rounded-lg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Link
              href={`/courses/${lesson.courseSlug}`}
              className="font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline"
            >
              ← {lesson.courseTitle}
            </Link>
            <span className="text-slate-300">/</span>
            <span className="truncate">{lesson.sectionTitle}</span>
          </div>
          <h1 className="font-heading mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            {lesson.lessonTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lesson.isPreviewMode ? (
            <span className="inline-flex h-8 items-center rounded border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700">
              Chế độ xem trước
            </span>
          ) : (
            <span
              className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 text-xs font-semibold ${
                isCompleted
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-100 text-amber-800"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isCompleted ? "bg-emerald-500" : "bg-amber-700"
                }`}
              />
              {getProgressStatusLabel(lesson.lessonProgressStatus)}
            </span>
          )}

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 lg:hidden"
          >
            Giáo trình ({lesson.completedRequiredLessons}/{lesson.totalRequiredLessons})
          </button>

          {/* Desktop Sidebar Collapse Toggle */}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            className="hidden h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 lg:inline-flex"
          >
            {sidebarCollapsed ? "Hiện giáo trình" : "Thu gọn giáo trình"}
          </button>
        </div>
      </div>

      {/* Main 2-Column Classroom Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: Video Player + Action Bar + Certificate Banner + 3 Tabs */}
        <div className={`space-y-5 ${sidebarCollapsed ? "lg:col-span-12" : "lg:col-span-8"}`}>
          <VideoLessonPlayer
            lessonId={lesson.currentLessonId}
            title={lesson.lessonTitle}
            videoSourceType={lesson.videoSourceType}
            videoUrl={lesson.videoUrl}
            youTubeVideoId={lesson.youTubeVideoId}
            durationSeconds={lesson.durationSeconds}
            initialPositionSeconds={lesson.lastPositionSeconds}
            initialProgressPercent={lesson.lessonProgressPercent}
            canTrackProgress={lesson.isEnrolled}
            onProgress={(tick) => void sendProgressUpdate(tick)}
            onFallbackModeChange={setVideoFallbackMode}
          />

          {/* Lesson Action Bar directly under Video */}
          <div className="liquid-glass flex flex-col gap-3 rounded-lg px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 text-xs text-slate-600 tabular-nums">
              {savingHint ? (
                <p className="font-medium text-emerald-700">{savingHint}</p>
              ) : lesson.isEnrolled ? (
                <p>
                  Đã xem thực tế:{" "}
                  <strong className="text-slate-900">
                    {lesson.lessonProgressPercent}% / {LESSON_COMPLETION_THRESHOLD_PERCENT}%
                  </strong>
                  {lesson.lastPositionSeconds > 0
                    ? ` · Dừng tại ${formatDuration(lesson.lastPositionSeconds)}`
                    : ""}
                </p>
              ) : (
                <p>Đăng ký khóa học để tự động lưu vị trí xem và mở khóa toàn bộ bài giảng.</p>
              )}
              {underThresholdHint && !isCompleted && (
                <p className="font-medium text-amber-800">{underThresholdHint}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              {lesson.previousLessonId ? (
                <Link
                  href={`/learn/${lesson.courseId}/${lesson.previousLessonId}`}
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9"
                >
                  ← Bài trước
                </Link>
              ) : (
                <span className="inline-flex h-10 cursor-not-allowed items-center justify-center rounded-md border border-slate-200/70 bg-slate-100/70 px-3.5 text-xs font-medium text-slate-400 sm:h-9">
                  ← Bài trước
                </span>
              )}

              {lesson.isEnrolled && (
                <button
                  type="button"
                  disabled={isCompleted || markingComplete || !canManualMarkComplete}
                  title={
                    !isCompleted && !canManualMarkComplete
                      ? `Xem đủ ${LESSON_COMPLETION_THRESHOLD_PERCENT}% thời lượng thực tế (tua cóc không tính %) để hoàn thành bài học`
                      : undefined
                  }
                  onClick={() => void handleManualComplete()}
                  className={`col-span-2 inline-flex h-10 items-center justify-center rounded-md px-4 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 sm:col-span-1 sm:h-9 ${
                    isCompleted
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700 focus-visible:ring-emerald-500"
                      : !canManualMarkComplete
                        ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500"
                        : "border border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600 focus-visible:ring-emerald-500 disabled:opacity-50"
                  }`}
                >
                  {isCompleted
                    ? "Đã hoàn thành ✓"
                    : markingComplete
                      ? "Đang lưu..."
                      : !canManualMarkComplete
                        ? `Cần xem đủ ${LESSON_COMPLETION_THRESHOLD_PERCENT}% (${lesson.lessonProgressPercent}%)`
                        : "Đánh dấu đã hoàn thành"}
                </button>
              )}

              {lesson.nextLessonId ? (
                <Link
                  href={`/learn/${lesson.courseId}/${lesson.nextLessonId}`}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9"
                >
                  Bài tiếp theo →
                </Link>
              ) : (
                <Link
                  href="/my-courses"
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-9"
                >
                  Về khóa của tôi
                </Link>
              )}
            </div>
          </div>

          {/* Certificate Status, Checklist & Direct Claim / Download Banner */}
          {activeCertCode ? (
            <section className="liquid-glass rounded-lg border-l-4 border-l-emerald-500 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-heading text-sm font-bold text-slate-900">
                    {newlyIssuedCertCode
                      ? "Chúc mừng! Bạn đã hoàn thành khóa học và vừa được cấp chứng chỉ English Lab AI"
                      : "Bạn đã đạt chứng chỉ hoàn thành khóa học này"}
                  </p>
                  <p className="mt-1 text-xs text-slate-700">
                    Mã chứng chỉ: <strong className="font-mono text-blue-700">{activeCertCode}</strong> · Có mã QR xác thực trực tuyến và hỗ trợ tải bản in PDF A4.
                  </p>
                </div>
                <Link
                  href={`/certificates/${encodeURIComponent(activeCertCode)}`}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  Xem &amp; Tải chứng chỉ PDF
                </Link>
              </div>
            </section>
          ) : (
            lesson.isEnrolled && (
              <CourseCertificateStatusBox
                courseId={lesson.courseId}
                refreshKey={`${lesson.completedRequiredLessons}-${lesson.courseProgressPercent}`}
                variant="classroom"
                onCertificateIssued={(issuedCode) => {
                  setNewlyIssuedCertCode(issuedCode);
                  setLesson((prev) => (prev ? { ...prev, certificateCode: issuedCode } : prev));
                }}
              />
            )
          )}

          {/* 3 Compact Tabs Below Video */}
          <section className="liquid-glass overflow-hidden rounded-lg">
            <div
              role="tablist"
              aria-label="Chi tiết bài học"
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const idx = tabs.findIndex((t) => t.key === activeTab);
                const delta = e.key === "ArrowRight" ? 1 : -1;
                const next = tabs[(idx + delta + tabs.length) % tabs.length];
                setActiveTab(next.key);
              }}
              className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/75 px-4 py-3 sm:px-5"
            >
              {tabs.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      active
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900"
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== null && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Overview */}
            {activeTab === "overview" && (
              <div className="divide-y divide-slate-200/75">
                <div className="space-y-4 p-5">
                  {objectiveLines.length > 0 && (
                    <div>
                      <h2 className="font-heading text-sm font-semibold text-slate-900">
                        Mục tiêu đạt được
                      </h2>
                      <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                        {objectiveLines.map((line, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-0.5 font-bold text-emerald-500">✓</span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <h2 className="font-heading text-sm font-semibold text-slate-900">
                      Nội dung bài học
                    </h2>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {lesson.lessonDescription?.trim() ||
                        "Xem kỹ bài giảng video kết hợp làm bài kiểm tra thực hành để nắm vững kiến thức trọng tâm của bài này."}
                    </p>
                  </div>
                </div>

                {/* Inline Self-check Lesson Questions (nếu bài có câu hỏi gắn trực tiếp) */}
                {lesson.lessonQuestions && lesson.lessonQuestions.length > 0 && (
                  <div className="divide-y divide-slate-200/70">
                    <div className="bg-slate-50/70 px-5 py-3">
                      <h3 className="font-heading text-sm font-semibold text-slate-900">
                        Câu hỏi luyện tập nhanh của bài ({lesson.lessonQuestions.length})
                      </h3>
                    </div>
                    {lesson.lessonQuestions.map((q, qIdx) => {
                      const chosen = selectedAnswers[q.questionId];
                      const isChecked = Boolean(checkedQuestions[q.questionId]);
                      const isCorrect =
                        isChecked && chosen?.toUpperCase() === q.correctAnswer.toUpperCase();
                      const optionEntries = Object.entries(q.options);

                      return (
                        <div key={q.questionId} className="space-y-3 p-5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900">
                              Câu {qIdx + 1}: {q.content}
                            </p>
                            <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                              {q.topic}
                            </span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {optionEntries.map(([key, text]) => {
                              const selected = chosen === key;
                              const showRight =
                                isChecked && key.toUpperCase() === q.correctAnswer.toUpperCase();
                              const showWrong = isChecked && selected && !showRight;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => {
                                    setSelectedAnswers((prev) => ({ ...prev, [q.questionId]: key }));
                                    setCheckedQuestions((prev) => ({
                                      ...prev,
                                      [q.questionId]: false,
                                    }));
                                  }}
                                  className={`rounded-md border px-3 py-2.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                    showRight
                                      ? "border-emerald-400 bg-emerald-50 font-semibold text-emerald-900"
                                      : showWrong
                                        ? "border-red-300 bg-red-50 font-semibold text-red-800"
                                        : selected
                                          ? "border-blue-700 bg-blue-50 font-semibold text-blue-800"
                                          : "border-slate-200 bg-white text-slate-800 hover:border-blue-700/40"
                                  }`}
                                >
                                  <strong className="mr-1.5">{key}.</strong>
                                  {text}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              disabled={!chosen}
                              onClick={() =>
                                setCheckedQuestions((prev) => ({ ...prev, [q.questionId]: true }))
                              }
                              className="inline-flex h-8 items-center rounded-md bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-45"
                            >
                              Kiểm tra đáp án
                            </button>
                            {isChecked && (
                              <span
                                className={`text-xs font-semibold ${
                                  isCorrect ? "text-emerald-700" : "text-red-600"
                                }`}
                              >
                                {isCorrect
                                  ? "Chính xác!"
                                  : `Chưa đúng · Đáp án đúng là ${q.correctAnswer}`}
                              </span>
                            )}
                          </div>
                          {isChecked && q.explanation && (
                            <p className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                              <strong>Giải thích:</strong> {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Resources */}
            {activeTab === "resources" && (
              <div>
                {lesson.resources.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <p className="text-sm font-semibold text-slate-900">
                      Bài học này không có tài liệu đính kèm
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Toàn bộ nội dung trọng tâm đã được trình bày trực tiếp trong bài giảng video.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200/75">
                    {lesson.resources.map((res) => {
                      const fmt = getResourceFormatBadge(res);
                      return (
                        <li
                          key={res.resourceId}
                          className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`inline-flex h-9 w-12 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${fmt.className}`}
                            >
                              {fmt.label}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {res.fileName}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                {res.resourceType}
                                {res.fileSizeBytes ? ` · ${formatFileSize(res.fileSizeBytes)}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {fmt.canPreviewInBrowser && (
                              <a
                                href={res.fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                              >
                                Xem trực tiếp
                              </a>
                            )}
                            <a
                              href={res.fileUrl}
                              download={res.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-9 items-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Tải xuống
                            </a>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* Tab 3: Quizzes */}
            {activeTab === "quizzes" && (
              <div>
                {!lesson.isEnrolled ? (
                  <div className="px-5 py-10 text-center">
                    <p className="text-sm font-semibold text-slate-900">
                      Bài kiểm tra chỉ dành cho học viên đã đăng ký khóa học
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Hãy đăng ký khóa học để làm bài kiểm tra trắc nghiệm và nhận giải thích chi tiết từ AI.
                    </p>
                    <Link
                      href={`/courses/${lesson.courseSlug}`}
                      className="mt-4 inline-flex h-9 items-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Đăng ký khóa học
                    </Link>
                  </div>
                ) : lesson.quizzes.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <p className="text-sm font-semibold text-slate-900">
                      Khóa học hiện chưa có bài kiểm tra xuất bản
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Bạn vẫn có thể luyện tập chủ đề từ ngân hàng câu hỏi đã duyệt tại Trung tâm Thi &amp; Ôn luyện.
                    </p>
                    <Link
                      href={`/my-exams?courseId=${lesson.courseId}`}
                      className="mt-4 inline-flex h-9 items-center rounded-md border border-blue-700 bg-white px-4 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
                    >
                      Thi &amp; Ôn luyện khóa này
                    </Link>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/60 px-5 py-2.5">
                      <span className="text-xs font-medium text-slate-600">
                        Luyện tập chủ đề, ôn câu sai và theo dõi tất cả đợt đánh giá của khóa học:
                      </span>
                      <Link
                        href={`/my-exams?courseId=${lesson.courseId}`}
                        className="inline-flex h-8 items-center rounded-md border border-blue-700/40 bg-white px-3 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Thi &amp; Ôn luyện khóa này
                      </Link>
                    </div>
                  <ul className="divide-y divide-slate-200/75">
                    {lesson.quizzes.map((quiz) => {
                      const isForCurrentLesson = quiz.lessonId === lesson.currentLessonId;
                      const typeMeta = getAssessmentTypeMeta(quiz.assessmentType);
                      const stateMeta = getSessionStateMeta(quiz.sessionState);
                      const isLocked = quiz.canStart === false;
                      return (
                        <li
                          key={quiz.quizId}
                          className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${typeMeta.studentClassName}`}
                              >
                                {typeMeta.label}
                              </span>
                              {quiz.sessionState && quiz.sessionState !== "Open" && (
                                <span
                                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${stateMeta.studentClassName}`}
                                >
                                  {stateMeta.label}
                                </span>
                              )}
                              <h3 className="text-sm font-semibold text-slate-900">{quiz.title}</h3>
                              {isForCurrentLesson && (
                                <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 uppercase">
                                  Bài hiện tại
                                </span>
                              )}
                              {quiz.hasPassed && (
                                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                  Đã đạt
                                </span>
                              )}
                              {quiz.isRequiredForCertificate && !quiz.hasPassed && (
                                <span className="rounded border border-amber-200 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Bắt buộc xét chứng chỉ
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 tabular-nums">
                              {quiz.questionCount} câu ·{" "}
                              {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"}{" "}
                              · Đạt ≥ {quiz.passScore}% ·{" "}
                              {formatAttemptsSummary(quiz.attemptsUsed ?? quiz.attemptCount, quiz.maxAttempts ?? 0)}
                              {quiz.bestScorePercent !== null && (
                                <>
                                  {" · "}Cao nhất:{" "}
                                  <strong className="text-blue-700">{quiz.bestScorePercent}%</strong>
                                </>
                              )}
                            </p>
                            {(quiz.openAt || quiz.closeAt) && (
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                Lịch thi: {quiz.openAt ? formatDateTime(quiz.openAt) : "Mở ngay"} →{" "}
                                {quiz.closeAt ? formatDateTime(quiz.closeAt) : "Không giới hạn"}
                              </p>
                            )}
                            {isLocked && quiz.blockReason && (
                              <p className="text-xs font-medium text-amber-800">{quiz.blockReason}</p>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {quiz.latestAttemptId && (
                              <Link
                                href={`/learn/${lesson.courseId}/quiz/${quiz.quizId}?attemptId=${quiz.latestAttemptId}`}
                                className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                              >
                                Xem kết quả
                              </Link>
                            )}
                            <Link
                              href={`/learn/${lesson.courseId}/quiz/${quiz.quizId}`}
                              className={`inline-flex h-9 items-center rounded-md px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                isLocked
                                  ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                                  : "bg-blue-700 text-white hover:bg-blue-800"
                              }`}
                            >
                              {isLocked
                                ? "Xem chi tiết"
                                : quiz.attemptCount > 0
                                  ? "Làm lại bài"
                                  : "Làm bài kiểm tra"}
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Discussion */}
            {activeTab === "discussion" && (
              <CourseDiscussionPanel
                scopeType="Lesson"
                courseId={lesson.courseId}
                lessonId={lesson.currentLessonId}
                embedded
                canAccess={lesson.isEnrolled || isAdmin}
                unauthenticatedOrUnenrolledHint="Hãy đăng ký khóa học để đặt câu hỏi và trao đổi trực tiếp cùng giảng viên và các học viên cùng khóa."
                onCountChange={setDiscussionCount}
              />
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Collapsible Desktop Curriculum Accordion Sidebar */}
        {!sidebarCollapsed && (
          <aside
            aria-label="Danh sách chương và bài học"
            className="liquid-glass hidden max-h-[calc(100dvh-11rem)] overflow-hidden rounded-lg lg:sticky lg:top-4 lg:col-span-4 lg:flex lg:flex-col"
          >
            {renderSidebarBody()}
          </aside>
        )}
      </div>

      {/* Mobile Curriculum Slide-over Drawer */}
      {mobileDrawerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
              aria-hidden="true"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Danh sách bài học"
              className="liquid-glass-elevated relative z-10 flex h-dvh w-full max-w-sm flex-col border-l border-slate-200/90"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <span className="font-heading text-sm font-semibold text-slate-900">
                  Danh sách bài học
                </span>
                <button
                  type="button"
                  aria-label="Đóng danh sách bài học"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
                  </svg>
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                {renderSidebarBody(() => setMobileDrawerOpen(false))}
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </div>
  );
}
