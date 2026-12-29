"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AiExplanationPanel } from "@/components/AiExplanationPanel";
import { AlertMessage } from "@/components/AlertMessage";
import { CourseDiscussionPanel } from "@/components/CourseDiscussionPanel";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import {
  getAssessmentTypeMeta,
  getSessionStateMeta,
} from "@/lib/examSession";
import { formatDateTime, parseApiError } from "@/lib/format";
import { ApiError, quizService } from "@/services";
import type {
  AttemptAnswerDetailResponse,
  QuestionOptionKey,
  QuizAttemptDetailResponse,
  StartQuizAttemptResponse,
  StudentQuizAttemptsOverviewResponse,
} from "@/types";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

type ReviewFilterTab = "ALL" | "WRONG" | "CORRECT";

interface QuizLocalDraft {
  attemptId: number;
  answers: Record<number, string>;
  flaggedQuestionIds: number[];
  startedAt: string;
  endsAt: string | null;
}

function getDraftStorageKey(userId: number | undefined, quizId: number): string | null {
  if (!userId || !quizId || Number.isNaN(quizId)) return null;
  return `englishlab_quiz_draft_${userId}_${quizId}`;
}

function readQuizDraft(storageKey: string | null): QuizLocalDraft | null {
  if (!storageKey || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuizLocalDraft>;
    if (!parsed || typeof parsed.attemptId !== "number") return null;
    if (parsed.endsAt && new Date(parsed.endsAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(storageKey);
      return null;
    }
    return {
      attemptId: parsed.attemptId,
      answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
      flaggedQuestionIds: Array.isArray(parsed.flaggedQuestionIds)
        ? parsed.flaggedQuestionIds.filter((id): id is number => typeof id === "number")
        : [],
      startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : new Date().toISOString(),
      endsAt: typeof parsed.endsAt === "string" ? parsed.endsAt : null,
    };
  } catch {
    return null;
  }
}

function writeQuizDraft(storageKey: string | null, draft: QuizLocalDraft): void {
  if (!storageKey || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    // Bỏ qua lỗi hạn mức localStorage
  }
}

function clearQuizDraft(storageKey: string | null): void {
  if (!storageKey || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Bỏ qua lỗi localStorage
  }
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatElapsedDuration(startedAt: string, submittedAt: string | null): string {
  if (!submittedAt) return "--";
  const diffSec = Math.max(
    1,
    Math.round((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000),
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins === 0) return `${secs} giây`;
  return `${mins} phút ${secs} giây`;
}

function BackArrowIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12.5 15.5L7 10l5.5-5.5" />
    </svg>
  );
}

function ClockIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6v4l2.5 1.5" />
    </svg>
  );
}

function FlagIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 20 20"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 17.5V3.5m0 0h9.5l-1.8 3.5L14 10.5H4.5"
      />
    </svg>
  );
}

function CheckIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function XMarkIcon({ className = "h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5.5 5.5l9 9m0-9l-9 9" />
    </svg>
  );
}

function RefreshIcon({ spinning = false }: { spinning?: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 ${spinning ? "animate-spin" : ""}`}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 10a6 6 0 11-1.76-4.24M16 4v3.5h-3.5"
      />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" />
      <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" />
    </svg>
  );
}

function QuizRoomContent() {
  const params = useParams<{ courseId: string; quizId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const courseIdNum = Number(params?.courseId);
  const quizIdNum = Number(params?.quizId);
  const reviewAttemptIdParam = searchParams.get("attemptId");
  const reviewAttemptId = reviewAttemptIdParam ? Number(reviewAttemptIdParam) : null;

  const draftStorageKey = useMemo(
    () => getDraftStorageKey(user?.userId, quizIdNum),
    [user?.userId, quizIdNum],
  );

  // Shared state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  // Lobby state
  const [overview, setOverview] = useState<StudentQuizAttemptsOverviewResponse | null>(null);
  const [savedDraft, setSavedDraft] = useState<QuizLocalDraft | null>(null);
  const [startingExam, setStartingExam] = useState(false);

  // Active exam state
  const [session, setSession] = useState<StartQuizAttemptResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [flaggedIds, setFlaggedIds] = useState<number[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Result / Review state
  const [result, setResult] = useState<QuizAttemptDetailResponse | null>(null);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilterTab>("ALL");
  const [retryingAi, setRetryingAi] = useState(false);

  const autoSubmittedRef = useRef(false);
  const submitTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cancelModalBtnRef = useRef<HTMLButtonElement | null>(null);

  // Thông báo cho Bong bóng Trợ lý AI tự động ẩn hoàn toàn khi học viên đang làm bài thi tính giờ
  const isActivelyTakingTimedQuiz = Boolean(session && !result);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isActivelyTakingTimedQuiz) {
      document.documentElement.dataset.quizTaking = "1";
    } else {
      delete document.documentElement.dataset.quizTaking;
    }
    window.dispatchEvent(
      new CustomEvent("englishlab:quiz-taking-change", {
        detail: { taking: isActivelyTakingTimedQuiz },
      }),
    );
    return () => {
      delete document.documentElement.dataset.quizTaking;
      window.dispatchEvent(
        new CustomEvent("englishlab:quiz-taking-change", {
          detail: { taking: false },
        }),
      );
    };
  }, [isActivelyTakingTimedQuiz]);

  // Load either Review Detail (if ?attemptId=) or Lobby Overview (default)
  useEffect(() => {
    let cancelled = false;

    if (!quizIdNum || Number.isNaN(quizIdNum)) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setError("Mã bài kiểm tra không hợp lệ.");
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const loadData = async () => {
      try {
        if (reviewAttemptId && !Number.isNaN(reviewAttemptId)) {
          const detail = await quizService.getAttemptDetail(reviewAttemptId);
          if (cancelled) return;
          setResult(detail);
          setSession(null);
          setOverview(null);
          setReviewFilter("ALL");
          setError(null);
          setForbidden(false);
        } else {
          const data = await quizService.getMyQuizAttempts(quizIdNum);
          if (cancelled) return;
          setOverview(data);
          setResult(null);
          setSession(null);
          setSavedDraft(readQuizDraft(draftStorageKey));
          setError(null);
          setForbidden(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setForbidden(true);
        }
        setError(parseApiError(err, "Không thể tải thông tin bài kiểm tra.").message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [quizIdNum, reviewAttemptId, draftStorageKey]);

  const handleStartOrResumeExam = useCallback(async () => {
    if (!quizIdNum || Number.isNaN(quizIdNum) || startingExam) return;

    setStartingExam(true);
    setError(null);
    setForbidden(false);
    autoSubmittedRef.current = false;

    try {
      const started = await quizService.startQuiz(quizIdNum);
      const localDraft = readQuizDraft(draftStorageKey);

      const initialAnswers: Record<number, string> = {};
      for (const q of started.questions) {
        if (q.selectedAnswer) {
          initialAnswers[q.questionId] = q.selectedAnswer;
        }
      }

      let restoredFlags: number[] = [];
      if (localDraft && localDraft.attemptId === started.attemptId) {
        for (const [qIdStr, val] of Object.entries(localDraft.answers)) {
          const qIdNum = Number(qIdStr);
          if (!Number.isNaN(qIdNum) && typeof val === "string" && val) {
            initialAnswers[qIdNum] = val;
          }
        }
        const validIds = new Set(started.questions.map((q) => q.questionId));
        restoredFlags = localDraft.flaggedQuestionIds.filter((id) => validIds.has(id));
      } else {
        clearQuizDraft(draftStorageKey);
      }

      const nextDraft: QuizLocalDraft = {
        attemptId: started.attemptId,
        answers: initialAnswers,
        flaggedQuestionIds: restoredFlags,
        startedAt: started.startedAt,
        endsAt: started.expiresAt,
      };
      writeQuizDraft(draftStorageKey, nextDraft);
      setSavedDraft(nextDraft);

      setSession(started);
      setResult(null);
      setAnswers(initialAnswers);
      setFlaggedIds(restoredFlags);
      setMobilePaletteOpen(false);

      if (started.expiresAt) {
        const diffMs = new Date(started.expiresAt).getTime() - Date.now();
        setRemainingSeconds(Math.max(0, Math.floor(diffMs / 1000)));
      } else {
        setRemainingSeconds(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      }
      setError(parseApiError(err, "Không thể bắt đầu bài kiểm tra.").message);
    } finally {
      setStartingExam(false);
    }
  }, [quizIdNum, startingExam, draftStorageKey]);

  const executeSubmit = useCallback(async () => {
    if (!session || submitting) return;

    setConfirmOpen(false);
    setSubmitting(true);
    setError(null);

    try {
      const payload = {
        attemptId: session.attemptId,
        answers: session.questions.map((q) => ({
          questionId: q.questionId,
          selectedAnswer: answers[q.questionId] ?? null,
        })),
      };

      const submittedResult = await quizService.submitQuiz(session.quizId, payload);
      clearQuizDraft(draftStorageKey);
      setSavedDraft(null);
      setResult(submittedResult);
      setSession(null);
      setRemainingSeconds(null);
      setReviewFilter("ALL");
      router.replace(
        `/learn/${courseIdNum}/quiz/${session.quizId}?attemptId=${submittedResult.attemptId}`,
      );
    } catch (err) {
      setError(parseApiError(err, "Không thể nộp bài kiểm tra. Vui lòng thử lại.").message);
      autoSubmittedRef.current = false;
    } finally {
      setSubmitting(false);
    }
  }, [session, submitting, answers, draftStorageKey, router, courseIdNum]);

  // Countdown timer when in active exam
  useEffect(() => {
    if (!session || remainingSeconds === null || result) {
      return;
    }

    if (remainingSeconds <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void executeSubmit();
      }
      return;
    }

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [session, remainingSeconds, result, executeSubmit]);

  // Warn before accidental browser tab close / reload while taking exam
  useEffect(() => {
    if (!session || submitting) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [session, submitting]);

  // Confirm Dialog keyboard accessibility (Esc closes & restores focus; Ctrl+Enter submits)
  useEffect(() => {
    if (!confirmOpen) return;

    const focusTimer = window.setTimeout(() => {
      cancelModalBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirmOpen(false);
        submitTriggerRef.current?.focus();
      } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void executeSubmit();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [confirmOpen, executeSubmit]);

  function handleSelectOption(questionId: number, optionKey: QuestionOptionKey) {
    if (!session || submitting) return;
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: optionKey };
      writeQuizDraft(draftStorageKey, {
        attemptId: session.attemptId,
        answers: next,
        flaggedQuestionIds: flaggedIds,
        startedAt: session.startedAt,
        endsAt: session.expiresAt,
      });
      return next;
    });
  }

  function handleToggleFlag(questionId: number) {
    if (!session || submitting) return;
    setFlaggedIds((prev) => {
      const exists = prev.includes(questionId);
      const next = exists ? prev.filter((id) => id !== questionId) : [...prev, questionId];
      writeQuizDraft(draftStorageKey, {
        attemptId: session.attemptId,
        answers,
        flaggedQuestionIds: next,
        startedAt: session.startedAt,
        endsAt: session.expiresAt,
      });
      return next;
    });
  }

  function handleScrollToQuestion(questionId: number) {
    const el = document.getElementById(`quiz-question-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setMobilePaletteOpen(false);
  }

  async function handleExitToLobby() {
    setSession(null);
    setConfirmOpen(false);
    setSavedDraft(readQuizDraft(draftStorageKey));
    if (!overview && quizIdNum) {
      setLoading(true);
      try {
        const data = await quizService.getMyQuizAttempts(quizIdNum);
        setOverview(data);
      } catch (err) {
        setError(parseApiError(err, "Không thể tải thông tin bài kiểm tra.").message);
      } finally {
        setLoading(false);
      }
    }
  }

  function handleGoToLobbyFromResult() {
    setResult(null);
    setLoading(true);
    router.push(`/learn/${courseIdNum}/quiz/${quizIdNum}`);
  }

  async function handleRetakeFromResult() {
    setResult(null);
    router.replace(`/learn/${courseIdNum}/quiz/${quizIdNum}`);
    await handleStartOrResumeExam();
  }

  async function handleRetryAiExplanation(force = false) {
    if (!result || retryingAi) return;

    setRetryingAi(true);

    try {
      const updated = await quizService.retryAttemptAiExplanation(result.attemptId, { force });
      setResult(updated);
      if (updated.hasMissingAiExplanations || updated.aiExplanationSummaryStatus === "Unavailable") {
        toast.warning(
          updated.aiNotice ??
            "Dịch vụ giải thích AI hiện vẫn chưa sẵn sàng. Bạn có thể thử lại sau vài giây.",
        );
      } else {
        toast.success(
          force
            ? "Đã cập nhật phân tích chuyên sâu (4 mục) từ English Lab AI."
            : "Đã tạo xong phân tích chuyên sâu từ English Lab AI.",
        );
      }
    } catch (err) {
      toast.error(parseApiError(err, "Không thể kết nối tới dịch vụ giải thích AI.").message);
    } finally {
      setRetryingAi(false);
    }
  }

  function handleFilterTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    if (event.nativeEvent.isComposing) return;
    const tabs: ReviewFilterTab[] = ["ALL", "WRONG", "CORRECT"];
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setReviewFilter(tabs[(currentIndex + 1) % tabs.length]);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setReviewFilter(tabs[(currentIndex - 1 + tabs.length) % tabs.length]);
    }
  }

  const answeredCount = useMemo(() => {
    if (!session) return 0;
    return session.questions.filter((q) => Boolean(answers[q.questionId])).length;
  }, [session, answers]);

  const flaggedSet = useMemo(() => new Set(flaggedIds), [flaggedIds]);

  const filteredResultAnswers = useMemo<AttemptAnswerDetailResponse[]>(() => {
    if (!result) return [];
    if (reviewFilter === "WRONG") return result.answers.filter((a) => !a.isCorrect);
    if (reviewFilter === "CORRECT") return result.answers.filter((a) => a.isCorrect);
    return result.answers;
  }, [result, reviewFilter]);

  const lessonBackHref = useMemo(() => {
    const activeCourseId = result?.courseId ?? session?.courseId ?? overview?.courseId ?? courseIdNum;
    const activeLessonId = result?.lessonId ?? session?.lessonId ?? overview?.lessonId;
    if (!activeCourseId || Number.isNaN(activeCourseId)) return "/my-courses";
    return activeLessonId ? `/learn/${activeCourseId}/${activeLessonId}` : `/learn/${activeCourseId}`;
  }, [result, session, overview, courseIdNum]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="liquid-glass h-44 animate-pulse rounded-lg" />
        <div className="liquid-glass h-64 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error && !session && !result && !overview) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-6">
        <AlertMessage variant={forbidden ? "warning" : "error"} message={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Link
            href="/my-courses"
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/80 px-4 text-sm font-medium text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            Khóa học của tôi
          </Link>
          <Link
            href={lessonBackHref}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            <BackArrowIcon />
            <span>Quay lại phòng học</span>
          </Link>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODE 3: RESULT & ENGLISH LAB AI REVIEW
  // =========================================================================
  if (result) {
    const isPassed = result.isPassed || result.resultStatus === "Passed";
    const certificateCode = result.newlyIssuedCertificateCode ?? result.courseCertificateCode;
    const isScoreOnlyPolicy =
      result.resultDisplayPolicy === "ScoreOnly" || !result.showAnswersAfterSubmit;
    const isFullWithAiPolicy =
      !isScoreOnlyPolicy && result.resultDisplayPolicy !== "ScoreAndAnswers";
    const showAiFallbackBox =
      isFullWithAiPolicy &&
      result.wrongCount > 0 &&
      (result.aiExplanationSummaryStatus === "Unavailable" || result.hasMissingAiExplanations);

    const filterTabs: Array<{ key: ReviewFilterTab; label: string; count: number }> = [
      { key: "ALL", label: "Tất cả câu", count: result.totalQuestions },
      { key: "WRONG", label: "Chỉ xem câu sai", count: result.wrongCount },
      { key: "CORRECT", label: "Câu đúng", count: result.correctCount },
    ];

    return (
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Top Breadcrumb Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={lessonBackHref}
              className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:rounded-md"
            >
              <BackArrowIcon />
              <span>Quay lại bài học</span>
            </Link>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <button
              type="button"
              onClick={handleGoToLobbyFromResult}
              className="inline-flex min-h-10 items-center text-sm font-medium text-blue-700 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:rounded-md"
            >
              Lịch sử các lượt làm
            </button>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Lượt #{result.attemptId}
          </span>
        </div>

        {/* Summary Panel (Flat Liquid Glass + Metric Strip, 0 nested cards) */}
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                    isPassed
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {isPassed ? <CheckIcon className="h-3.5 w-3.5" /> : <XMarkIcon className="h-3.5 w-3.5" />}
                  <span>{isPassed ? "ĐẠT" : "CHƯA ĐẠT"}</span>
                </span>
                <span className="text-xs text-slate-600">
                  Mốc đạt tối thiểu: <strong className="text-slate-900">{result.passScore}%</strong>
                </span>
              </div>

              <h1 className="font-heading text-xl font-bold text-slate-900 sm:text-2xl">
                {result.quizTitle}
              </h1>

              <p className="text-xs text-slate-600 sm:text-sm">
                {result.courseTitle}
                {result.submittedAt && (
                  <>
                    {" · "}Nộp lúc <strong className="font-medium text-slate-800">{formatDateTime(result.submittedAt)}</strong>
                    {" · "}Thời gian làm:{" "}
                    <strong className="font-medium text-slate-800">
                      {formatElapsedDuration(result.startedAt, result.submittedAt)}
                    </strong>
                  </>
                )}
              </p>
            </div>

            <div className="flex shrink-0 items-baseline gap-2 border-t border-slate-200/80 pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
              <span
                className={`font-heading text-3xl font-bold tabular-nums sm:text-4xl ${
                  isPassed ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {result.scorePercent}%
              </span>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {result.totalScore} / {result.maxScore} điểm
              </span>
            </div>
          </div>

          {/* Flat 4-Column Metric Strip */}
          <div className="grid grid-cols-2 divide-y divide-slate-200/80 border-t border-slate-200/80 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-3.5">
              <p className="text-xs text-slate-600">Điểm số</p>
              <p className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                {result.totalScore} / {result.maxScore}
              </p>
            </div>
            <div className="border-l border-slate-200/80 px-5 py-3.5 sm:border-l-0">
              <p className="text-xs text-slate-600">Câu đúng</p>
              <p className="mt-1 font-heading text-xl font-bold text-emerald-600 tabular-nums">
                {result.correctCount} / {result.totalQuestions}
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-xs text-slate-600">Câu sai</p>
              <p className="mt-1 font-heading text-xl font-bold text-red-600 tabular-nums">
                {result.wrongCount}
              </p>
            </div>
            <div className="border-l border-slate-200/80 px-5 py-3.5 sm:border-l-0">
              <p className="text-xs text-slate-600">Chưa chọn</p>
              <p className="mt-1 font-heading text-xl font-bold text-amber-700 tabular-nums">
                {result.unansweredCount}
              </p>
            </div>
          </div>

          {/* Action Bar: Secondary left -> Primary rightmost */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <Link
              href={lessonBackHref}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/80 px-4 text-sm font-medium text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Quay lại bài học
            </Link>
            <button
              type="button"
              disabled={startingExam}
              onClick={() => void handleRetakeFromResult()}
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-medium text-white transition hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              {startingExam ? "Đang khởi tạo..." : "Làm lại bài kiểm tra"}
            </button>
          </div>
        </section>

        {/* Certificate Congratulations Banner */}
        {certificateCode && (
          <section className="liquid-glass flex flex-col gap-3 rounded-lg border-l-4 border-l-amber-700 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="space-y-1">
              <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-amber-800">
                CHỨNG CHỈ HOÀN THÀNH
              </span>
              <h2 className="font-heading text-base font-semibold text-slate-900">
                {result.newlyIssuedCertificateCode
                  ? "Chúc mừng! Bạn đã đủ điều kiện và được cấp chứng chỉ hoàn thành khóa học."
                  : "Bạn đã đạt chứng chỉ hoàn thành cho khóa học này."}
              </h2>
              <p className="text-xs text-slate-600">
                Mã chứng chỉ: <strong className="font-semibold text-slate-900">{certificateCode}</strong>
              </p>
            </div>
            <Link
              href={`/certificates/${encodeURIComponent(certificateCode)}`}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-amber-700 px-4 text-sm font-medium text-white transition hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-1"
            >
              Xem &amp; Tải chứng chỉ PDF
            </Link>
          </section>
        )}

        {/* AI Fallback Notice + Retry Button */}
        {showAiFallbackBox && (
          <section className="liquid-glass flex flex-col gap-3 rounded-lg border-l-4 border-l-amber-600 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-slate-900">
                Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng.
              </p>
              <p className="text-xs text-slate-600">
                {result.aiNotice && result.aiNotice !== "Điểm bài kiểm tra của bạn đã được lưu an toàn. Phần giải thích AI tạm thời chưa khả dụng."
                  ? result.aiNotice
                  : "Bạn có thể bấm nút bên cạnh để yêu cầu English Lab AI phân tích lại các câu làm sai."}
              </p>
            </div>
            <button
              type="button"
              disabled={retryingAi}
              onClick={() => void handleRetryAiExplanation()}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-blue-700 bg-white/85 px-4 text-sm font-medium text-blue-700 transition hover:bg-blue-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              <RefreshIcon spinning={retryingAi} />
              <span>{retryingAi ? "Đang tạo giải thích AI..." : "Tạo lại giải thích AI"}</span>
            </button>
          </section>
        )}

        {/* Filter Tabs & Detailed Question Breakdown — hoặc thông báo chế độ ScoreOnly */}
        {isScoreOnlyPolicy ? (
          <section className="liquid-glass rounded-lg border-l-4 border-l-blue-700 p-5 sm:p-6">
            <h2 className="font-heading text-base font-semibold text-slate-900">
              Chế độ bảo mật đề thi (Chỉ hiển thị điểm số)
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Đợt đánh giá này đang áp dụng chính sách <strong>Chỉ hiển thị điểm số và trạng thái Đạt/Chưa đạt</strong> theo quy chế của quản trị viên. Đáp án chi tiết từng câu hỏi được ẩn để bảo mật ngân hàng đề thi.
            </p>
          </section>
        ) : (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-3 border-b border-slate-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-heading text-lg font-semibold text-slate-900">
                Chi tiết bài làm
              </h2>
              {result.wrongCount > 0 && isFullWithAiPolicy && (
                <button
                  type="button"
                  disabled={retryingAi}
                  onClick={() => void handleRetryAiExplanation(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-blue-700/40 bg-white/90 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
                >
                  <RefreshIcon spinning={retryingAi} />
                  <span>
                    {retryingAi ? "Đang phân tích chuyên sâu..." : "Phân tích lại câu sai bằng AI"}
                  </span>
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Lọc câu hỏi theo kết quả"
              className="flex flex-wrap gap-1.5"
            >
              {filterTabs.map((tab, idx) => {
                const active = reviewFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setReviewFilter(tab.key)}
                    onKeyDown={(e) => handleFilterTabKeyDown(e, idx)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:text-sm ${
                      active
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white/75 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredResultAnswers.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                {reviewFilter === "WRONG"
                  ? "Chúc mừng! Bạn không làm sai câu nào trong lượt kiểm tra này."
                  : "Không có câu hỏi nào thuộc mục lọc đang chọn."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {filteredResultAnswers.map((ans) => {
                const isUnanswered = !ans.selectedAnswer;

                return (
                  <article key={ans.answerId} className="space-y-3.5 p-5 sm:p-6">
                    {/* Question Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-semibold text-slate-900">
                          Câu {ans.sortOrder}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                            ans.isCorrect
                              ? "bg-emerald-100 text-emerald-800"
                              : isUnanswered
                                ? "bg-amber-100 text-amber-800"
                                : "bg-red-100 text-red-700"
                          }`}
                        >
                          {ans.isCorrect ? "ĐÚNG" : isUnanswered ? "CHƯA CHỌN" : "SAI"}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          +{ans.awardedScore} / {ans.questionScore} điểm
                        </span>
                      </div>

                      <div className="text-xs text-slate-600">
                        Bạn chọn:{" "}
                        <strong
                          className={
                            ans.isCorrect
                              ? "text-emerald-700"
                              : isUnanswered
                                ? "text-amber-700"
                                : "text-red-600"
                          }
                        >
                          {ans.selectedAnswer ?? "Bỏ trống"}
                        </strong>
                        {ans.correctAnswer && (
                          <>
                            {" · "}Đáp án đúng:{" "}
                            <strong className="text-emerald-700">{ans.correctAnswer}</strong>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Question Prompt */}
                    <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed text-slate-900">
                      {ans.content}
                    </p>

                    {/* Options Grid */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => {
                        const isSelected = ans.selectedAnswer === key;
                        const isCorrectOpt = ans.correctAnswer === key;

                        let optionClass = "border-slate-200/90 bg-white/65 text-slate-700";
                        if (isCorrectOpt) {
                          optionClass = "border-emerald-500 bg-emerald-50/95 font-medium text-emerald-950";
                        } else if (isSelected && !ans.isCorrect) {
                          optionClass = "border-red-500 bg-red-50/95 font-medium text-red-950";
                        }

                        return (
                          <div
                            key={key}
                            className={`flex items-start justify-between gap-2 rounded-md border px-3.5 py-2.5 text-sm ${optionClass}`}
                          >
                            <div className="min-w-0 leading-relaxed">
                              <span className="mr-1.5 font-semibold">{key}.</span>
                              <span>{ans.options[key]}</span>
                            </div>

                            {isCorrectOpt && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
                                <CheckIcon className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Đúng</span>
                              </span>
                            )}
                            {isSelected && !ans.isCorrect && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-red-600">
                                <XMarkIcon className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Bạn chọn</span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Reference Explanation (Flat strip) */}
                    {ans.referenceExplanation && (
                      <div className="border-l-2 border-slate-300 bg-slate-50/85 py-2.5 pl-3.5 pr-3 text-xs leading-relaxed text-slate-700">
                        <strong className="font-semibold text-slate-900">
                          Giải thích tham khảo:{" "}
                        </strong>
                        <span>{ans.referenceExplanation}</span>
                      </div>
                    )}

                    {/* English Lab AI Wrong-Answer Explanation (chỉ hiển thị khi chính sách là FullWithAI) */}
                    {!ans.isCorrect && isFullWithAiPolicy && (
                      <AiExplanationPanel
                        explanation={ans.aiExplanation}
                        retrying={retryingAi}
                        onRetryMissing={() => void handleRetryAiExplanation(false)}
                        onRegenerateDeep={() => void handleRetryAiExplanation(true)}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        )}

        {/* Quiz Discussion (chỉ mở sau khi bài kiểm tra đã đóng/bị khóa & học viên đã nộp bài) */}
        <CourseDiscussionPanel
          scopeType="Quiz"
          courseId={result.courseId}
          quizId={result.quizId}
        />
      </div>
    );
  }

  // =========================================================================
  // MODE 2: ACTIVE EXAM TAKING (2 COLUMNS + QUESTION PALETTE + DRAFT)
  // =========================================================================
  if (session) {
    const isCriticalTime = remainingSeconds !== null && remainingSeconds < 60;
    const unansweredCount = session.questions.length - answeredCount;
    const progressPercent =
      session.questions.length > 0
        ? Math.round((answeredCount / session.questions.length) * 100)
        : 0;

    return (
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Top Exam Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleExitToLobby()}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-blue-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:rounded-md"
          >
            <BackArrowIcon />
            <span>Tạm thoát về trang thông tin đề</span>
          </button>
          <span className="text-xs text-slate-600">
            Tự động lưu nháp trên trình duyệt khi chọn đáp án
          </span>
        </div>

        {/* Mobile Compact Summary Bar (< lg) */}
        <div className="liquid-glass sticky top-2 z-20 rounded-lg p-3.5 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {remainingSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-heading text-sm font-bold tabular-nums ${
                    isCriticalTime
                      ? "border-red-300 bg-red-50 text-red-600"
                      : "border-slate-200 bg-white/80 text-slate-900"
                  }`}
                >
                  <ClockIcon />
                  <span>{formatCountdown(remainingSeconds)}</span>
                </span>
              )}
              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                {answeredCount} / {session.questions.length} câu
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobilePaletteOpen((v) => !v)}
                aria-expanded={mobilePaletteOpen}
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white"
              >
                <GridIcon />
                <span>Câu hỏi</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? "Đang nộp..." : "Nộp bài"}
              </button>
            </div>
          </div>

          {mobilePaletteOpen && (
            <div className="mt-3 border-t border-slate-200/80 pt-3">
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
                {session.questions.map((q) => {
                  const isAnswered = Boolean(answers[q.questionId]);
                  const isFlagged = flaggedSet.has(q.questionId);
                  return (
                    <button
                      key={q.questionId}
                      type="button"
                      onClick={() => handleScrollToQuestion(q.questionId)}
                      className={`relative flex h-10 items-center justify-center rounded-md border text-xs font-bold tabular-nums transition ${
                        isFlagged && !isAnswered
                          ? "border-amber-500 bg-amber-100 text-amber-900"
                          : isAnswered
                            ? "border-blue-700 bg-blue-700 text-white"
                            : "border-slate-300 bg-white/80 text-slate-700"
                      }`}
                    >
                      <span>{q.sortOrder}</span>
                      {isFlagged && (
                        <span
                          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

        {submitting && (
          <div className="liquid-glass flex items-center gap-3 rounded-lg border-l-4 border-l-blue-700 px-4 py-3.5 text-sm text-slate-800">
            <RefreshIcon spinning />
            <span>
              Hệ thống đang chấm điểm tự động và nhờ <strong>English Lab AI</strong> phân tích các câu làm sai (nếu có)...
            </span>
          </div>
        )}

        {/* Main 2-Column Exam Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Quiz Info + Questions List (Single Flat Panel) */}
          <div className="space-y-4 lg:col-span-8">
            <section className="liquid-glass overflow-hidden rounded-lg">
              <div className="border-b border-slate-200/80 px-5 py-4 sm:px-6">
                <p className="text-xs font-medium text-slate-600">{session.courseTitle}</p>
                <h1 className="mt-0.5 font-heading text-xl font-bold text-slate-900 sm:text-2xl">
                  {session.quizTitle}
                </h1>
                {session.description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {session.description}
                  </p>
                )}
              </div>

              <div className="divide-y divide-slate-200/80">
                {session.questions.map((q) => {
                  const selected = answers[q.questionId];
                  const isFlagged = flaggedSet.has(q.questionId);

                  return (
                    <article
                      id={`quiz-question-${q.questionId}`}
                      key={q.questionId}
                      className="scroll-mt-24 space-y-4 p-5 sm:p-6"
                    >
                      {/* Question Row Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex rounded bg-blue-50 px-2.5 py-1 font-heading text-xs font-bold text-blue-700">
                            Câu {q.sortOrder}
                          </span>
                          {q.topic && (
                            <span className="inline-flex rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {q.topic}
                            </span>
                          )}
                          <span className="text-xs text-slate-500 tabular-nums">
                            {q.score} điểm
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={submitting}
                          aria-pressed={isFlagged}
                          onClick={() => handleToggleFlag(q.questionId)}
                          className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
                            isFlagged
                              ? "border-amber-500 bg-amber-100 text-amber-900"
                              : "border-slate-200 bg-white/75 text-slate-600 hover:border-amber-400 hover:text-amber-800"
                          }`}
                        >
                          <FlagIcon filled={isFlagged} />
                          <span>{isFlagged ? "Đã đánh dấu" : "Đánh dấu xem lại"}</span>
                        </button>
                      </div>

                      {/* Question Content */}
                      <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed text-slate-900">
                        {q.content}
                      </p>

                      {/* Options A/B/C/D */}
                      <div
                        role="radiogroup"
                        aria-label={`Các lựa chọn cho câu ${q.sortOrder}`}
                        className="space-y-2.5"
                      >
                        {OPTION_KEYS.map((key) => {
                          const isChecked = selected === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="radio"
                              aria-checked={isChecked}
                              disabled={submitting}
                              onClick={() => handleSelectOption(q.questionId, key)}
                              className={`flex min-h-11 w-full items-start gap-3 rounded-md border px-3.5 py-2.5 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${
                                isChecked
                                  ? "border-blue-700 bg-blue-50/95 font-medium text-slate-900"
                                  : "border-slate-200/90 bg-white/70 text-slate-700 hover:border-blue-400 hover:bg-white"
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                  isChecked
                                    ? "bg-blue-700 text-white"
                                    : "border border-slate-300 bg-white text-slate-600"
                                }`}
                              >
                                {key}
                              </span>
                              <span className="leading-relaxed">{q.options[key]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Timer, Progress & Question Palette (Desktop) */}
          <aside className="hidden lg:col-span-4 lg:block">
            <div className="liquid-glass sticky top-4 space-y-5 rounded-lg p-5">
              {/* Countdown Timer */}
              {remainingSeconds !== null ? (
                <div
                  className={`flex items-center justify-between rounded-md border px-4 py-3 ${
                    isCriticalTime
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-slate-200/90 bg-white/75 text-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <ClockIcon className="h-4 w-4 shrink-0" />
                    <span>{isCriticalTime ? "Sắp hết giờ" : "Thời gian còn lại"}</span>
                  </div>
                  <span className="font-heading text-xl font-bold tabular-nums">
                    {formatCountdown(remainingSeconds)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-md border border-slate-200/90 bg-white/75 px-4 py-3 text-xs text-slate-600">
                  <span className="font-medium">Thời gian làm bài</span>
                  <strong className="text-slate-900">Không giới hạn</strong>
                </div>
              )}

              {/* Progress Bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Tiến độ làm bài
                  </span>
                  <strong className="font-semibold text-slate-900 tabular-nums">
                    {answeredCount} / {session.questions.length} câu
                  </strong>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="h-full bg-blue-700 transition-all duration-150"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                {flaggedIds.length > 0 && (
                  <p className="text-xs font-medium text-amber-800">
                    Đang đánh dấu xem lại: {flaggedIds.length} câu
                  </p>
                )}
              </div>

              {/* Question Palette */}
              <div className="space-y-3 border-t border-slate-200/80 pt-4">
                <h2 className="font-heading text-sm font-semibold text-slate-900">
                  Bảng điều hướng câu hỏi
                </h2>

                <div className="grid grid-cols-5 gap-2">
                  {session.questions.map((q) => {
                    const isAnswered = Boolean(answers[q.questionId]);
                    const isFlagged = flaggedSet.has(q.questionId);

                    let cellClass =
                      "border-slate-300 bg-white/80 text-slate-700 hover:border-blue-500";
                    if (isFlagged && !isAnswered) {
                      cellClass = "border-amber-500 bg-amber-100 text-amber-900";
                    } else if (isAnswered) {
                      cellClass = "border-blue-700 bg-blue-700 text-white hover:bg-blue-800";
                    }

                    return (
                      <button
                        key={q.questionId}
                        type="button"
                        onClick={() => handleScrollToQuestion(q.questionId)}
                        aria-label={`Chuyển tới câu ${q.sortOrder}${isAnswered ? ", đã trả lời" : ", chưa trả lời"}${isFlagged ? ", đánh dấu xem lại" : ""}`}
                        className={`relative flex h-10 items-center justify-center rounded-md border text-xs font-bold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 ${cellClass}`}
                      >
                        <span>{q.sortOrder}</span>
                        {isFlagged && (
                          <span
                            className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* 3-State Legend */}
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm bg-blue-700" aria-hidden="true" />
                    Đã trả lời
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm border border-slate-300 bg-white" aria-hidden="true" />
                    Chưa trả lời
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm border border-amber-500 bg-amber-100" aria-hidden="true" />
                    Đánh dấu xem lại
                  </span>
                </div>
              </div>

              {/* Submit Button */}
              <div className="border-t border-slate-200/80 pt-4">
                <button
                  ref={submitTriggerRef}
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  {submitting ? "Đang chấm bài..." : "Nộp bài"}
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Confirm Submit Dialog (.liquid-glass-elevated, Secondary left -> Primary right) */}
        {confirmOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-submit-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setConfirmOpen(false);
                submitTriggerRef.current?.focus();
              }
            }}
          >
            <div className="liquid-glass-elevated max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg p-6">
              <h3
                id="confirm-submit-title"
                className="font-heading text-lg font-semibold text-slate-900"
              >
                Xác nhận nộp bài kiểm tra
              </h3>

              <p className="mt-2 text-sm text-slate-700">
                Bạn đã trả lời{" "}
                <strong className="font-semibold text-slate-900 tabular-nums">
                  {answeredCount} / {session.questions.length}
                </strong>{" "}
                câu hỏi.
              </p>

              {(unansweredCount > 0 || flaggedIds.length > 0) && (
                <div className="mt-3 space-y-1.5 border-l-2 border-amber-600 bg-amber-50/90 py-2.5 pl-3.5 pr-3 text-xs text-amber-900">
                  {unansweredCount > 0 && (
                    <p>
                      Còn <strong>{unansweredCount} câu chưa chọn đáp án</strong>.
                    </p>
                  )}
                  {flaggedIds.length > 0 && (
                    <p>
                      Có <strong>{flaggedIds.length} câu đang đánh dấu xem lại</strong>.
                    </p>
                  )}
                </div>
              )}

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  ref={cancelModalBtnRef}
                  type="button"
                  onClick={() => {
                    setConfirmOpen(false);
                    submitTriggerRef.current?.focus();
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  Quay lại làm tiếp
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void executeSubmit()}
                  className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                >
                  Xác nhận nộp bài
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // MODE 1: QUIZ LOBBY & ATTEMPT HISTORY (DEFAULT)
  // =========================================================================
  if (!overview) return null;

  const hasAttempts = overview.attempts.length > 0;
  const lobbyStatusBadge = overview.hasPassed
    ? { label: "ĐÃ ĐẠT", className: "bg-emerald-100 text-emerald-800" }
    : hasAttempts
      ? { label: "CHƯA ĐẠT", className: "bg-red-100 text-red-700" }
      : { label: "CHƯA LÀM", className: "bg-slate-100 text-slate-700" };

  const typeMeta = getAssessmentTypeMeta(overview.assessmentType);
  const stateMeta = getSessionStateMeta(overview.sessionState);
  const canStartExam = overview.canStart !== false && overview.totalQuestions > 0;

  const draftAnsweredCount = savedDraft
    ? Object.values(savedDraft.answers).filter(Boolean).length
    : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={lessonBackHref}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:rounded-md"
        >
          <BackArrowIcon />
          <span>Quay lại phòng học: {overview.courseTitle}</span>
        </Link>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {/* Quiz Information Card (Flat Liquid Glass + 4-Col Metric Strip) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="space-y-3 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${typeMeta.studentClassName}`}
            >
              {typeMeta.label}
            </span>
            <span
              className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${stateMeta.studentClassName}`}
            >
              {stateMeta.label}
            </span>
            <span
              className={`inline-flex rounded px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${lobbyStatusBadge.className}`}
            >
              {lobbyStatusBadge.label}
            </span>
            {overview.isRequiredForCertificate && (
              <span className="inline-flex rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-amber-800">
                BẮT BUỘC XÉT CHỨNG CHỈ
              </span>
            )}
            {overview.lessonTitle && (
              <span className="text-xs text-slate-600">
                Bài học: <strong className="font-medium text-slate-800">{overview.lessonTitle}</strong>
              </span>
            )}
          </div>

          <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
            {overview.title}
          </h1>

          {(overview.openAt || overview.closeAt) && (
            <p className="text-xs text-slate-600 tabular-nums">
              Lịch đợt thi:{" "}
              <strong className="font-medium text-slate-800">
                {overview.openAt ? formatDateTime(overview.openAt) : "Mở ngay"}
              </strong>
              {" → "}
              <strong className="font-medium text-slate-800">
                {overview.closeAt ? formatDateTime(overview.closeAt) : "Không giới hạn đóng"}
              </strong>
            </p>
          )}

          {overview.description && (
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
              {overview.description}
            </p>
          )}
        </div>

        {/* 4-Column Metric Strip */}
        <div className="grid grid-cols-2 divide-y divide-slate-200/80 border-t border-slate-200/80 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="px-5 py-3.5">
            <p className="text-xs text-slate-600">Số câu · Thời gian</p>
            <p className="mt-1 font-heading text-lg font-bold text-slate-900 tabular-nums">
              {overview.totalQuestions} câu ·{" "}
              {overview.durationMinutes ? `${overview.durationMinutes}p` : "KGH"}
            </p>
          </div>
          <div className="border-l border-slate-200/80 px-5 py-3.5 lg:border-l-0">
            <p className="text-xs text-slate-600">Số lần đã thi</p>
            {(() => {
              const used = overview.attemptsUsed ?? overview.attempts.length;
              const max = overview.maxAttempts ?? 0;
              const remaining = max > 0 ? Math.max(0, max - used) : null;
              return (
                <>
                  <p className="mt-1 font-heading text-lg font-bold text-slate-900 tabular-nums">
                    {max > 0 ? `${used} / ${max} lượt` : `${used} lần`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {max <= 0
                      ? "Không giới hạn · Lưu đủ lịch sử"
                      : max === 1
                        ? used >= 1
                          ? "Đã dùng hết 1 lượt duy nhất"
                          : "1 lượt duy nhất (không thi lại)"
                        : remaining && remaining > 0
                          ? `Còn ${remaining} lượt thi lại`
                          : "Đã hết lượt thi lại"}
                  </p>
                </>
              );
            })()}
          </div>
          <div className="px-5 py-3.5">
            <p className="text-xs text-slate-600">Điểm đạt tối thiểu</p>
            <p className="mt-1 font-heading text-lg font-bold text-slate-900 tabular-nums">
              {overview.passScore}%
            </p>
          </div>
          <div className="border-l border-slate-200/80 px-5 py-3.5 lg:border-l-0">
            <p className="text-xs text-slate-600">Điểm cao nhất</p>
            <p
              className={`mt-1 font-heading text-lg font-bold tabular-nums ${
                overview.hasPassed
                  ? "text-emerald-600"
                  : overview.bestScorePercent !== null
                    ? "text-slate-900"
                    : "text-slate-500"
              }`}
            >
              {overview.bestScorePercent !== null ? `${overview.bestScorePercent}%` : "Chưa có"}
            </p>
          </div>
        </div>

        {/* Block Reason Notice when Upcoming / Closed / Out of Attempts */}
        {!canStartExam && overview.blockReason && (
          <div className="border-t border-amber-200/80 bg-amber-50/90 px-5 py-3 text-xs font-medium text-amber-900 sm:px-6">
            {overview.blockReason}
          </div>
        )}

        {/* Action Footer */}
        <div className="flex flex-col gap-3 border-t border-slate-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="text-xs text-slate-600">
            {!canStartExam ? (
              <span>Bạn vẫn có thể xem lại kết quả các lượt đã nộp ở bảng lịch sử bên dưới.</span>
            ) : savedDraft ? (
              <span className="font-medium text-amber-800">
                Phát hiện bài đang làm dở đã lưu tạm ({draftAnsweredCount} / {overview.totalQuestions} câu).
              </span>
            ) : (
              <span>
                Đáp án được tự động lưu tạm trên trình duyệt và chấm điểm ngay khi nộp bài.
              </span>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Link
              href={lessonBackHref}
              className="inline-flex h-11 items-center justify-center rounded-md border border-slate-300 bg-white/80 px-4 text-sm font-medium text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Quay lại bài học
            </Link>

            {overview.courseCertificateCode && (
              <Link
                href={`/certificates/${encodeURIComponent(overview.courseCertificateCode)}`}
                className="inline-flex h-11 items-center justify-center rounded-md border border-amber-700/40 bg-amber-50 px-4 text-sm font-medium text-amber-900 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-1"
              >
                Xem chứng chỉ PDF
              </Link>
            )}

            <button
              type="button"
              disabled={startingExam || !canStartExam}
              title={!canStartExam ? overview.blockReason ?? "Hiện không thể bắt đầu làm bài" : undefined}
              onClick={() => void handleStartOrResumeExam()}
              className="inline-flex h-11 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              {startingExam
                ? "Đang chuẩn bị đề..."
                : !canStartExam
                  ? "Hiện chưa thể dự thi"
                  : savedDraft
                    ? "Tiếp tục bài đang làm dở"
                    : (overview.attemptsUsed ?? overview.attempts.length) > 0
                      ? `Thi lại (Lần ${(overview.attemptsUsed ?? overview.attempts.length) + 1})`
                      : "Bắt đầu làm bài"}
            </button>
          </div>
        </div>
      </section>

      {/* Attempt History Panel */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 sm:px-6">
          <h2 className="font-heading text-lg font-semibold text-slate-900">
            Lịch sử các lượt đã làm
          </h2>
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            {overview.attempts.length} lượt nộp
          </span>
        </div>

        {overview.attempts.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-600">
            Bạn chưa hoàn thành lượt làm bài nào. Nhấn <strong>Bắt đầu làm bài</strong> để thử sức ngay.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <thead className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                <tr>
                  <th className="px-5 py-3">Lần thi</th>
                  <th className="px-4 py-3">Thời gian nộp</th>
                  <th className="px-4 py-3">Số câu đúng</th>
                  <th className="px-4 py-3">Điểm số</th>
                  <th className="px-4 py-3">Kết quả</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {overview.attempts.map((attempt, index) => {
                  const attemptNumber = attempt.attemptNumber ?? overview.attempts.length - index;
                  return (
                    <tr
                      key={attempt.attemptId}
                      className="transition hover:bg-white/60"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-slate-900 tabular-nums">
                        Lần {attemptNumber}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                        {attempt.submittedAt ? formatDateTime(attempt.submittedAt) : "--"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-800 tabular-nums">
                        {attempt.correctCount} / {attempt.totalQuestions} câu
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                        <span className="font-semibold text-slate-900">{attempt.scorePercent}%</span>
                        <span className="ml-1.5 text-xs text-slate-500">
                          ({attempt.score}/{attempt.maxScore})
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                            attempt.isPassed
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {attempt.isPassed ? "ĐẠT" : "CHƯA ĐẠT"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <Link
                          href={`/learn/${overview.courseId}/quiz/${overview.quizId}?attemptId=${attempt.attemptId}`}
                          className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-blue-700 transition hover:border-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                        >
                          Xem lại chi tiết
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quiz Discussion (khóa chống lộ đề khi đang mở; tự mở sau khi đóng cho học viên đã làm bài) */}
      <CourseDiscussionPanel
        scopeType="Quiz"
        courseId={overview.courseId}
        quizId={overview.quizId}
      />
    </div>
  );
}

export default function QuizRoomPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="liquid-glass h-44 animate-pulse rounded-lg" />
            <div className="liquid-glass h-64 animate-pulse rounded-lg" />
          </div>
        }
      >
        <QuizRoomContent />
      </Suspense>
    </ProtectedRoute>
  );
}
