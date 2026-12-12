"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { formatDateTime, parseApiError } from "@/lib/format";
import { ApiError, quizService } from "@/services";
import type {
  QuestionOptionKey,
  QuizAttemptDetailResponse,
  StartQuizAttemptResponse,
} from "@/types";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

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

function QuizRoomContent() {
  const params = useParams<{ courseId: string; quizId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const courseIdNum = Number(params?.courseId);
  const quizIdNum = Number(params?.quizId);
  const reviewAttemptIdParam = searchParams.get("attemptId");
  const reviewAttemptId = reviewAttemptIdParam ? Number(reviewAttemptIdParam) : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  // Exam state
  const [session, setSession] = useState<StartQuizAttemptResponse | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Result / Review state
  const [result, setResult] = useState<QuizAttemptDetailResponse | null>(null);

  const autoSubmittedRef = useRef(false);

  const loadQuizOrReview = useCallback(async () => {
    if (!quizIdNum || Number.isNaN(quizIdNum)) {
      setError("Mã bài kiểm tra không hợp lệ.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);
    autoSubmittedRef.current = false;

    try {
      if (reviewAttemptId && !Number.isNaN(reviewAttemptId)) {
        const detail = await quizService.getAttemptDetail(reviewAttemptId);
        setResult(detail);
        setSession(null);
      } else {
        const started = await quizService.startQuiz(quizIdNum);
        setSession(started);
        setResult(null);

        const initialAnswers: Record<number, string> = {};
        for (const q of started.questions) {
          if (q.selectedAnswer) {
            initialAnswers[q.questionId] = q.selectedAnswer;
          }
        }
        setAnswers(initialAnswers);

        if (started.expiresAt) {
          const diffMs = new Date(started.expiresAt).getTime() - Date.now();
          setRemainingSeconds(Math.max(0, Math.floor(diffMs / 1000)));
        } else {
          setRemainingSeconds(null);
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      }
      setError(parseApiError(err, "Không thể mở bài kiểm tra.").message);
    } finally {
      setLoading(false);
    }
  }, [quizIdNum, reviewAttemptId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadQuizOrReview();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQuizOrReview]);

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
      setResult(submittedResult);
      setSession(null);
      setRemainingSeconds(null);
      router.replace(`/learn/${courseIdNum}/quiz/${session.quizId}?attemptId=${submittedResult.attemptId}`);
    } catch (err) {
      setError(parseApiError(err, "Không thể nộp bài kiểm tra. Vui lòng thử lại.").message);
    } finally {
      setSubmitting(false);
    }
  }, [session, submitting, answers, router, courseIdNum]);

  // Countdown timer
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

  const answeredCount = useMemo(() => {
    if (!session) return 0;
    return session.questions.filter((q) => Boolean(answers[q.questionId])).length;
  }, [session, answers]);

  function handleSelectOption(questionId: number, optionKey: QuestionOptionKey) {
    setAnswers((prev) => ({ ...prev, [questionId]: optionKey }));
  }

  function handleRetake() {
    router.push(`/learn/${courseIdNum}/quiz/${quizIdNum}`);
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-white" />
        <div className="h-72 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  if (error && !session && !result) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage
          variant={forbidden ? "warning" : "error"}
          message={error}
        />
        <div className="flex flex-wrap gap-2">
          <Link
            href={courseIdNum ? `/learn/${courseIdNum}` : "/my-courses"}
            className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white"
          >
            ← Quay lại phòng học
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

  // =========================================================================
  // VIEW 1: RESULT & AI EXPLANATION REVIEW
  // =========================================================================
  if (result) {
    const isPassed = result.resultStatus === "Passed";

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/learn/${result.courseId}`}
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            ← Quay lại phòng học: {result.courseTitle}
          </Link>
          <button
            type="button"
            onClick={handleRetake}
            className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-800"
          >
            Làm lại bài kiểm tra
          </button>
        </div>

        {/* Score Summary Card */}
        <section
          className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${
            isPassed ? "border-emerald-200" : "border-rose-200"
          }`}
        >
          <div
            className={`px-6 py-5 ${
              isPassed
                ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white"
                : "bg-gradient-to-r from-rose-600 to-orange-600 text-white"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider opacity-90">
                  Kết quả bài kiểm tra · English Lab AI
                </p>
                <h1 className="mt-1 text-xl font-bold sm:text-2xl">{result.quizTitle}</h1>
              </div>

              <div className="rounded-2xl bg-white/15 px-5 py-3 text-center backdrop-blur-xs">
                <p className="text-3xl font-extrabold">{result.scorePercent}%</p>
                <p className="mt-0.5 text-xs font-bold uppercase tracking-wide">
                  {isPassed ? "✓ ĐẠT YÊU CẦU" : "✕ CHƯA ĐẠT"}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 p-6 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-center">
              <p className="text-xs text-slate-500">Điểm số</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {result.totalScore} / {result.maxScore}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3.5 text-center">
              <p className="text-xs text-emerald-700">Số câu đúng</p>
              <p className="mt-1 text-lg font-bold text-emerald-800">
                {result.correctCount} / {result.totalQuestions}
              </p>
            </div>
            <div className="rounded-xl bg-rose-50 p-3.5 text-center">
              <p className="text-xs text-rose-700">Số câu sai</p>
              <p className="mt-1 text-lg font-bold text-rose-800">{result.wrongCount}</p>
            </div>
            <div className="rounded-xl bg-indigo-50 p-3.5 text-center">
              <p className="text-xs text-indigo-700">Điểm đạt yêu cầu</p>
              <p className="mt-1 text-lg font-bold text-indigo-900">{result.passScore}%</p>
            </div>
          </div>

          {result.submittedAt && (
            <div className="border-t border-slate-100 px-6 py-3 text-xs text-slate-500">
              Nộp bài lúc: <strong>{formatDateTime(result.submittedAt)}</strong> · Lượt làm bài #
              {result.attemptId}
            </div>
          )}
        </section>

        {/* AI Fallback Notice (nếu Gemini tạm không khả dụng) */}
        {result.aiNotice && result.wrongCount > 0 && (
          <AlertMessage variant="warning" message={result.aiNotice} />
        )}

        {/* Question-by-question Breakdown */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            Chi tiết từng câu hỏi ({result.answers.length} câu)
          </h2>

          {result.answers.map((ans) => (
            <article
              key={ans.answerId}
              className={`rounded-2xl border bg-white p-5 shadow-2xs ${
                ans.isCorrect ? "border-emerald-200" : "border-rose-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      ans.isCorrect
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    Câu {ans.sortOrder} · {ans.isCorrect ? "Đúng" : "Sai"}
                  </span>
                  <span className="text-xs text-slate-500">
                    +{ans.awardedScore} / {ans.questionScore} điểm
                  </span>
                </div>

                <div className="text-xs text-slate-600">
                  Bạn chọn:{" "}
                  <strong className={ans.isCorrect ? "text-emerald-700" : "text-rose-700"}>
                    {ans.selectedAnswer ?? "Bỏ trống"}
                  </strong>
                  {ans.correctAnswer && (
                    <>
                      {" "}
                      · Đáp án đúng:{" "}
                      <strong className="text-emerald-700">{ans.correctAnswer}</strong>
                    </>
                  )}
                </div>
              </div>

              <p className="mt-3 whitespace-pre-line text-sm font-semibold text-slate-900">
                {ans.content}
              </p>

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {OPTION_KEYS.map((key) => {
                  const isSelected = ans.selectedAnswer === key;
                  const isCorrectOpt = ans.correctAnswer === key;

                  let style = "border-slate-200 bg-slate-50/70 text-slate-700";
                  if (isCorrectOpt) {
                    style = "border-emerald-400 bg-emerald-50 font-semibold text-emerald-900";
                  } else if (isSelected && !ans.isCorrect) {
                    style = "border-rose-400 bg-rose-50 font-semibold text-rose-900";
                  }

                  return (
                    <div key={key} className={`rounded-xl border px-3.5 py-2.5 text-xs ${style}`}>
                      <span className="mr-1.5 font-bold">{key}.</span>
                      {ans.options[key]}
                      {isCorrectOpt && <span className="ml-2 text-emerald-700">✓ Đáp án đúng</span>}
                      {isSelected && !ans.isCorrect && (
                        <span className="ml-2 text-rose-700">✕ Bạn đã chọn</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Reference Explanation */}
              {ans.referenceExplanation && (
                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-700">
                  <strong className="text-slate-900">Giải thích tham khảo:</strong>{" "}
                  {ans.referenceExplanation}
                </div>
              )}

              {/* English Lab AI Wrong-Answer Explanation Box */}
              {!ans.isCorrect && result.showAnswersAfterSubmit && (
                <div className="mt-3 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                    <span>✨</span>
                    <span>Phân tích &amp; Giải thích từ English Lab AI</span>
                  </div>
                  {ans.aiExplanation && ans.aiExplanationStatus === "Success" ? (
                    <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-800">
                      {ans.aiExplanation}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-600">
                      Phân tích AI cho câu này tạm thời chưa khả dụng. Hãy đối chiếu với đáp án đúng và lời giải thích tham khảo ở trên.
                    </p>
                  )}
                </div>
              )}
            </article>
          ))}
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: ACTIVE QUIZ TAKING
  // =========================================================================
  if (!session) return null;

  const isLowTime = remainingSeconds !== null && remainingSeconds <= 120;
  const unansweredCount = session.questions.length - answeredCount;

  return (
    <div className="space-y-6">
      {/* Sticky Exam Top Bar */}
      <div className="sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <Link
            href={`/learn/${session.courseId}`}
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            ← {session.courseTitle}
          </Link>
          <h1 className="mt-0.5 text-base font-bold text-slate-900 sm:text-lg">
            {session.quizTitle}
          </h1>
          <p className="text-xs text-slate-500">
            Đã trả lời <strong>{answeredCount}</strong> / {session.questions.length} câu · Điểm đạt:{" "}
            <strong>{session.passScore}%</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {remainingSeconds !== null && (
            <div
              className={`rounded-xl px-4 py-2 text-center font-mono text-sm font-bold ${
                isLowTime
                  ? "animate-pulse bg-rose-100 text-rose-700"
                  : "bg-indigo-50 text-indigo-800"
              }`}
            >
              ⏱ {formatCountdown(remainingSeconds)}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmOpen(true)}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? "Đang chấm bài..." : "Nộp bài kiểm tra"}
          </button>
        </div>
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      {submitting && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm font-medium text-indigo-900">
          ⏳ Hệ thống đang chấm điểm tự động và nhờ <strong>English Lab AI (Google Gemini)</strong> phân tích các câu trả lời sai (nếu có)... Vui lòng chờ trong giây lát.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Questions Column */}
        <div className="space-y-4 lg:col-span-8">
          {session.description && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700 shadow-2xs">
              <strong className="text-slate-900">Hướng dẫn:</strong> {session.description}
            </div>
          )}

          {session.questions.map((q) => {
            const selected = answers[q.questionId];
            return (
              <article
                id={`quiz-q-${q.sortOrder}`}
                key={q.questionId}
                className="scroll-mt-36 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">
                    Câu {q.sortOrder}
                  </span>
                  <span className="text-slate-500">{q.score} điểm</span>
                </div>

                <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-relaxed text-slate-900">
                  {q.content}
                </p>

                <div className="mt-4 space-y-2.5">
                  {OPTION_KEYS.map((key) => {
                    const isChecked = selected === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleSelectOption(q.questionId, key)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                          isChecked
                            ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-950 shadow-2xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isChecked
                              ? "bg-indigo-600 text-white"
                              : "border border-slate-300 text-slate-600"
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

        {/* Right Question Navigator Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="text-sm font-bold text-slate-900">Danh sách câu hỏi</h2>
            <p className="mt-1 text-xs text-slate-500">
              Nhấn vào số câu để di chuyển nhanh.
            </p>

            <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-5">
              {session.questions.map((q) => {
                const isDone = Boolean(answers[q.questionId]);
                return (
                  <a
                    key={q.questionId}
                    href={`#quiz-q-${q.sortOrder}`}
                    className={`flex h-10 items-center justify-center rounded-xl text-xs font-bold transition ${
                      isDone
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300"
                    }`}
                  >
                    {q.sortOrder}
                  </a>
                );
              })}
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(true)}
                className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? "Đang nộp bài..." : "Hoàn thành & Nộp bài"}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Submit Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Xác nhận nộp bài kiểm tra?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn đã trả lời <strong>{answeredCount}</strong> / {session.questions.length} câu hỏi.
            </p>
            {unansweredCount > 0 && (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Còn <strong>{unansweredCount}</strong> câu chưa chọn đáp án. Bạn vẫn muốn nộp bài chứ?
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Quay lại làm tiếp
              </button>
              <button
                type="button"
                onClick={() => void executeSubmit()}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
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

export default function StudentQuizPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="space-y-4">
            <div className="h-24 animate-pulse rounded-2xl bg-white" />
            <div className="h-72 animate-pulse rounded-2xl bg-white" />
          </div>
        }
      >
        <QuizRoomContent />
      </Suspense>
    </ProtectedRoute>
  );
}
