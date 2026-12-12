"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  formatDuration,
  formatFileSize,
  getProgressStatusLabel,
  parseApiError,
} from "@/lib/format";
import { ApiError, learningService, quizService } from "@/services";
import type { LearnLessonResponse, StudentCourseQuizItemResponse } from "@/types";

export default function LearnLessonPage() {
  const params = useParams<{ courseId: string; lessonId: string }>();
  const lessonIdNum = Number(params?.lessonId);

  const [lesson, setLesson] = useState<LearnLessonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [savingHint, setSavingHint] = useState<string | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [courseQuizzes, setCourseQuizzes] = useState<StudentCourseQuizItemResponse[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSyncTimestampRef = useRef<number>(0);

  useEffect(() => {
    let mounted = true;

    const timer = window.setTimeout(() => {
      if (!mounted) return;
      if (!lessonIdNum || Number.isNaN(lessonIdNum)) {
        setError("Mã bài học không hợp lệ.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setForbidden(false);
      setSavingHint(null);
      setSelectedAnswers({});
      setCheckedQuestions({});

      async function loadLesson() {
        try {
          const data = await learningService.watchLesson(lessonIdNum);
          if (mounted) {
            setLesson(data);
            if (data.isEnrolled) {
              quizService
                .getCourseQuizzes(data.courseId)
                .then((qList) => {
                  if (mounted) setCourseQuizzes(qList);
                })
                .catch(() => {
                  if (mounted) setCourseQuizzes([]);
                });
            } else {
              setCourseQuizzes([]);
            }
          }
        } catch (err) {
          if (!mounted) return;
          if (err instanceof ApiError && err.status === 403) {
            setForbidden(true);
          }
          setError(parseApiError(err, "Không thể tải nội dung bài học.").message);
        } finally {
          if (mounted) {
            setLoading(false);
          }
        }
      }

      void loadLesson();
    }, 0);

    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [lessonIdNum]);

  const sendProgressUpdate = useCallback(
    async (positionSeconds: number, progressPercent: number, markCompleted: boolean) => {
      if (!lesson || !lesson.isEnrolled) {
        return;
      }

      try {
        const res = await learningService.updateProgress({
          lessonId: lesson.currentLessonId,
          lastPositionSeconds: Math.max(0, Math.floor(positionSeconds)),
          progressPercent: Math.min(100, Math.max(0, Number(progressPercent.toFixed(2)))),
          markCompleted,
        });

        if (res.succeeded) {
          setSavingHint("Đã lưu tiến độ");
          setLesson((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              lessonProgressStatus: res.lessonStatus,
              lessonProgressPercent: res.lessonProgressPercent,
              completedRequiredLessons: res.completedRequiredLessons,
              totalRequiredLessons: res.totalRequiredLessons,
              courseProgressPercent: res.courseProgressPercent,
              sections: prev.sections.map((sec) => ({
                ...sec,
                lessons: sec.lessons.map((item) =>
                  item.lessonId === prev.currentLessonId
                    ? { ...item, progressStatus: res.lessonStatus }
                    : item,
                ),
              })),
            };
          });
        }
      } catch {
        // Không làm gián đoạn quá trình phát video nếu mạng chập chờn
      }
    },
    [lesson],
  );

  function handleVideoLoadedMetadata() {
    const video = videoRef.current;
    if (!video || !lesson) return;
    if (
      lesson.lastPositionSeconds > 0 &&
      video.duration > 0 &&
      lesson.lastPositionSeconds < video.duration - 2
    ) {
      video.currentTime = lesson.lastPositionSeconds;
    }
  }

  function handleVideoTimeUpdate() {
    const video = videoRef.current;
    if (!video || !lesson || !lesson.isEnrolled || !video.duration) return;

    const now = Date.now();
    if (now - lastSyncTimestampRef.current >= 10000) {
      lastSyncTimestampRef.current = now;
      const pct = (video.currentTime / video.duration) * 100;
      void sendProgressUpdate(video.currentTime, pct, pct >= 90);
    }
  }

  function handleVideoPause() {
    const video = videoRef.current;
    if (!video || !lesson || !lesson.isEnrolled || !video.duration) return;
    const pct = (video.currentTime / video.duration) * 100;
    void sendProgressUpdate(video.currentTime, pct, pct >= 90);
  }

  function handleVideoEnded() {
    const video = videoRef.current;
    if (!lesson || !lesson.isEnrolled) return;
    void sendProgressUpdate(video?.duration ?? lesson.durationSeconds, 100, true);
  }

  async function handleManualComplete() {
    if (!lesson || !lesson.isEnrolled) return;
    setMarkingComplete(true);
    try {
      const pos = videoRef.current?.currentTime ?? lesson.lastPositionSeconds;
      await sendProgressUpdate(pos, 100, true);
    } finally {
      setMarkingComplete(false);
    }
  }

  if (loading) {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-[460px] animate-pulse rounded-2xl bg-white lg:col-span-8" />
        <div className="h-[460px] animate-pulse rounded-2xl bg-white lg:col-span-4" />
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
        <div className="flex flex-wrap gap-2">
          <Link
            href="/courses"
            className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Xem danh mục khóa học
          </Link>
          <Link
            href="/my-courses"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Khóa học của tôi
          </Link>
        </div>
      </div>
    );
  }

  const isCompleted = lesson.lessonProgressStatus === "Completed";

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-2xs">
        <div>
          <Link
            href={`/courses/${lesson.courseSlug}`}
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            ← Quay lại khóa học: {lesson.courseTitle}
          </Link>
          <h1 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
            {lesson.lessonTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lesson.isPreviewMode ? (
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              Chế độ xem trước (Preview)
            </span>
          ) : (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isCompleted
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {getProgressStatusLabel(lesson.lessonProgressStatus)}
            </span>
          )}

          {lesson.previousLessonId && (
            <Link
              href={`/learn/${lesson.courseId}/${lesson.previousLessonId}`}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← Bài trước
            </Link>
          )}
          {lesson.nextLessonId && (
            <Link
              href={`/learn/${lesson.courseId}/${lesson.nextLessonId}`}
              className="rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800"
            >
              Bài tiếp theo →
            </Link>
          )}
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Video Player + Description + Resources */}
        <div className="space-y-5 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="aspect-video w-full bg-slate-950">
              {lesson.videoSourceType === "YouTube" && lesson.youTubeVideoId ? (
                <iframe
                  src={`https://www.youtube.com/embed/${lesson.youTubeVideoId}?start=${Math.max(0, lesson.lastPositionSeconds)}&rel=0`}
                  title={lesson.lessonTitle}
                  className="h-full w-full"
                  allowFullScreen
                />
              ) : lesson.videoUrl ? (
                <video
                  ref={videoRef}
                  controls
                  preload="metadata"
                  src={lesson.videoUrl}
                  onLoadedMetadata={handleVideoLoadedMetadata}
                  onTimeUpdate={handleVideoTimeUpdate}
                  onPause={handleVideoPause}
                  onEnded={handleVideoEnded}
                  className="h-full w-full"
                >
                  Trình duyệt của bạn không hỗ trợ phát video HTML5.
                </video>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-300">
                  Video bài học đang được cập nhật.
                </div>
              )}
            </div>

            {lesson.isEnrolled && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span>
                    Tiến độ bài học:{" "}
                    <strong className="text-indigo-700">{lesson.lessonProgressPercent}%</strong>
                  </span>
                  {savingHint && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      ✓ {savingHint}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isCompleted || markingComplete}
                  onClick={handleManualComplete}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    isCompleted
                      ? "bg-emerald-600 text-white opacity-90"
                      : "border border-emerald-600 text-emerald-700 hover:bg-emerald-50"
                  } disabled:cursor-default`}
                >
                  {isCompleted
                    ? "✓ Đã hoàn thành bài học"
                    : markingComplete
                      ? "Đang lưu..."
                      : "Đánh dấu hoàn thành bài học"}
                </button>
              </div>
            )}
          </div>

          {lesson.lessonObjectives && (
            <section className="liquid-glass rounded-lg p-5">
              <h2 className="font-heading text-base font-semibold text-slate-900">
                Mục tiêu đạt được của bài học
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-sm leading-relaxed text-slate-700">
                {lesson.lessonObjectives
                  .split(/\r?\n/)
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" />
                      <span>{line}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {lesson.lessonDescription && (
            <section className="liquid-glass rounded-lg p-5">
              <h2 className="font-heading text-base font-semibold text-slate-900">
                Nội dung học
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {lesson.lessonDescription}
              </p>
            </section>
          )}

          {lesson.lessonQuestions && lesson.lessonQuestions.length > 0 && (
            <section className="liquid-glass overflow-hidden rounded-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-5 py-3.5">
                <div>
                  <h2 className="font-heading text-base font-semibold text-slate-900">
                    Câu hỏi ôn tập bài học ({lesson.lessonQuestions.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Chọn đáp án và kiểm tra ngay kiến thức vừa học trong bài.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-200/75">
                {lesson.lessonQuestions.map((q, qIdx) => {
                  const picked = selectedAnswers[q.questionId];
                  const isChecked = Boolean(checkedQuestions[q.questionId]);
                  const isCorrect = picked === q.correctAnswer;

                  return (
                    <div key={q.questionId} className="space-y-3 px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          Câu {qIdx + 1}
                        </span>
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-blue-700 uppercase">
                          {q.topic}
                        </span>
                      </div>

                      <p className="text-sm font-medium leading-relaxed text-slate-900">
                        {q.content}
                      </p>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(["A", "B", "C", "D"] as const).map((optKey) => {
                          const optText = q.options[optKey];
                          if (!optText) return null;
                          const isSelected = picked === optKey;
                          const showRight = isChecked && optKey === q.correctAnswer;
                          const showWrong = isChecked && isSelected && optKey !== q.correctAnswer;

                          return (
                            <button
                              key={optKey}
                              type="button"
                              onClick={() => {
                                setSelectedAnswers((prev) => ({ ...prev, [q.questionId]: optKey }));
                                if (isChecked) {
                                  setCheckedQuestions((prev) => ({
                                    ...prev,
                                    [q.questionId]: false,
                                  }));
                                }
                              }}
                              className={`flex min-h-11 items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                showRight
                                  ? "border-emerald-500 bg-emerald-50/90 text-slate-900"
                                  : showWrong
                                    ? "border-red-600 bg-red-50/90 text-slate-900"
                                    : isSelected
                                      ? "border-blue-700 bg-blue-50/90 text-slate-900"
                                      : "border-slate-200 bg-white/80 text-slate-700 hover:border-blue-700/40 hover:bg-white"
                              }`}
                            >
                              <span
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono text-xs font-bold ${
                                  showRight
                                    ? "bg-emerald-500 text-white"
                                    : showWrong
                                      ? "bg-red-600 text-white"
                                      : isSelected
                                        ? "bg-blue-700 text-white"
                                        : "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {optKey}
                              </span>
                              <span className="leading-snug">{optText}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-xs">
                          {isChecked && (
                            <span
                              className={`font-semibold ${
                                isCorrect ? "text-emerald-700" : "text-red-600"
                              }`}
                            >
                              {isCorrect
                                ? "Chính xác!"
                                : `Chưa đúng. Đáp án đúng là ${q.correctAnswer}.`}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {isChecked && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAnswers((prev) => {
                                  const next = { ...prev };
                                  delete next[q.questionId];
                                  return next;
                                });
                                setCheckedQuestions((prev) => ({
                                  ...prev,
                                  [q.questionId]: false,
                                }));
                              }}
                              className="h-9 rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-900 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Làm lại
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!picked}
                            onClick={() =>
                              setCheckedQuestions((prev) => ({ ...prev, [q.questionId]: true }))
                            }
                            className="h-9 rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Kiểm tra đáp án
                          </button>
                        </div>
                      </div>

                      {isChecked && q.explanation && (
                        <p className="border-l-2 border-blue-700 pl-3 text-xs leading-relaxed text-slate-700">
                          <strong className="text-slate-900">Giải thích:</strong> {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              Tài liệu đính kèm ({lesson.resources.length})
            </h2>
            {lesson.resources.length === 0 ? (
              <p className="text-xs text-slate-500">Bài học này chưa có tài liệu đính kèm.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {lesson.resources.map((res) => (
                  <li
                    key={res.resourceId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {res.resourceType}
                      </span>
                      <span className="font-medium text-slate-800">{res.fileName}</span>
                      {res.fileSizeBytes && (
                        <span className="text-xs text-slate-500">
                          ({formatFileSize(res.fileSizeBytes)})
                        </span>
                      )}
                    </div>
                    <a
                      href={res.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
                    >
                      Mở / Tải về
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right: Course Progress + Curriculum Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          {lesson.isEnrolled && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Tiến độ khóa học</span>
                <strong className="text-emerald-700">{lesson.courseProgressPercent}%</strong>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, lesson.courseProgressPercent)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Đã hoàn thành <strong>{lesson.completedRequiredLessons}</strong> /{" "}
                {lesson.totalRequiredLessons} bài học bắt buộc
              </p>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900">
              Nội dung khóa học
            </div>
            <div className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto">
              {lesson.sections.map((section) => (
                <div key={section.sectionId}>
                  <div className="bg-slate-50/70 px-4 py-2 text-xs font-bold text-slate-700">
                    {section.title}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {section.lessons.map((item) => {
                      const isCurrent = item.lessonId === lesson.currentLessonId;
                      if (!item.canAccess) {
                        return (
                          <div
                            key={item.lessonId}
                            className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs text-slate-400"
                          >
                            <span className="truncate">{item.title}</span>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                              Khóa
                            </span>
                          </div>
                        );
                      }

                      return (
                        <Link
                          key={item.lessonId}
                          href={`/learn/${lesson.courseId}/${item.lessonId}`}
                          className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition ${
                            isCurrent
                              ? "bg-indigo-700 text-white"
                              : "text-slate-700 hover:bg-indigo-50/70"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{item.title}</p>
                            <p
                              className={`mt-0.5 text-[11px] ${
                                isCurrent ? "text-indigo-100" : "text-slate-500"
                              }`}
                            >
                              {formatDuration(item.durationSeconds)}
                              {item.isPreview && !lesson.isEnrolled ? " · Preview" : ""}
                              {!item.isCountedForProgress ? " · Đọc thêm" : ""}
                            </p>
                          </div>

                          {lesson.isEnrolled && (
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                item.progressStatus === "Completed"
                                  ? isCurrent
                                    ? "bg-white text-emerald-700"
                                    : "bg-emerald-100 text-emerald-800"
                                  : item.progressStatus === "InProgress"
                                    ? "bg-amber-100 text-amber-800"
                                    : isCurrent
                                      ? "bg-indigo-500 text-indigo-50"
                                      : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {getProgressStatusLabel(item.progressStatus)}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {lesson.isEnrolled && (
            <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-2xs">
              <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
                <span className="text-sm font-bold text-indigo-950">
                  Bài kiểm tra ({courseQuizzes.length})
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  ✨ AI giải thích lỗi sai
                </span>
              </div>
              {courseQuizzes.length === 0 ? (
                <p className="px-4 py-4 text-xs text-slate-500">
                  Khóa học này chưa có bài kiểm tra nào được xuất bản.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {courseQuizzes.map((quiz) => (
                    <div key={quiz.quizId} className="space-y-2 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900">{quiz.title}</p>
                        {quiz.hasPassed && (
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            ✓ Đạt
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {quiz.questionCount} câu ·{" "}
                        {quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "Không giới hạn"} ·
                        Đạt ≥ {quiz.passScore}%
                        {quiz.bestScorePercent !== null && (
                          <>
                            {" "}
                            · Cao nhất:{" "}
                            <strong className="text-indigo-700">{quiz.bestScorePercent}%</strong>
                          </>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/learn/${lesson.courseId}/quiz/${quiz.quizId}`}
                          className="rounded-lg bg-indigo-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-800"
                        >
                          {quiz.inProgressAttemptId
                            ? "Tiếp tục làm bài"
                            : quiz.attemptCount > 0
                              ? "Làm lại"
                              : "Làm bài kiểm tra"}
                        </Link>
                        {quiz.latestAttemptId && (
                          <Link
                            href={`/learn/${lesson.courseId}/quiz/${quiz.quizId}?attemptId=${quiz.latestAttemptId}`}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Xem kết quả
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
