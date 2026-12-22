"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { parseApiError } from "@/lib/format";
import { ApiError, quizService } from "@/services";
import type {
  GeneratePracticeResponse,
  PracticeMode,
  PracticeResultItemResponse,
  PracticeTopic,
  QuestionOptionKey,
  SubmitPracticeResponse,
} from "@/types";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

type FilterTab = "ALL" | "WRONG" | "CORRECT";

function formatStopwatch(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getTopicLabel(topic: string): string {
  switch (topic) {
    case "Vocabulary":
      return "Từ vựng";
    case "Grammar":
      return "Ngữ pháp";
    case "Reading":
      return "Đọc hiểu";
    default:
      return "Tổng hợp";
  }
}

function formatAiLines(text: string): Array<{ label?: string; body: string }> {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const cleaned = line.replace(/^[-*•]\s*/, "");
      const match = cleaned.match(/^(\d+\.\s*[^:]{3,65}:)\s*(.*)$/);
      if (match) return { label: match[1], body: match[2] };
      return { body: cleaned };
    });
}

function PracticeRoomContent() {
  const searchParams = useSearchParams();

  const courseIdNum = Number(searchParams.get("courseId"));
  const rawMode = searchParams.get("mode");
  const mode: PracticeMode = rawMode === "WrongQuestions" ? "WrongQuestions" : "Topic";
  const rawTopic = searchParams.get("topic");
  const topic: PracticeTopic =
    rawTopic === "Vocabulary" || rawTopic === "Grammar" || rawTopic === "Reading"
      ? rawTopic
      : "All";
  const rawCount = Number(searchParams.get("count") ?? "10");
  const count = Number.isNaN(rawCount) || rawCount <= 0 ? 10 : Math.min(30, rawCount);

  const [session, setSession] = useState<GeneratePracticeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  // Taking state
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [flaggedIds, setFlaggedIds] = useState<number[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Result state
  const [result, setResult] = useState<SubmitPracticeResponse | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>("ALL");
  const [explainingAi, setExplainingAi] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{
    variant: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  const generateNewSet = useCallback(async () => {
    if (!courseIdNum || Number.isNaN(courseIdNum)) {
      setError("Thiếu mã khóa học hợp lệ để tạo phiên ôn luyện.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);
    setResult(null);
    setAiFeedback(null);
    setAnswers({});
    setFlaggedIds([]);
    setElapsedSeconds(0);
    setMobilePaletteOpen(false);

    try {
      const generated = await quizService.generateStudentPractice(courseIdNum, {
        mode,
        topic,
        count,
      });
      setSession(generated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      }
      setSession(null);
      setError(parseApiError(err, "Không thể tạo phiên ôn luyện.").message);
    } finally {
      setLoading(false);
    }
  }, [courseIdNum, mode, topic, count]);

  useEffect(() => {
    let cancelled = false;

    if (!courseIdNum || Number.isNaN(courseIdNum)) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setError("Thiếu mã khóa học hợp lệ để tạo phiên ôn luyện.");
          setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    void quizService
      .generateStudentPractice(courseIdNum, { mode, topic, count })
      .then((generated) => {
        if (cancelled) return;
        setSession(generated);
        setResult(null);
        setAnswers({});
        setFlaggedIds([]);
        setElapsedSeconds(0);
        setError(null);
        setForbidden(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setForbidden(true);
        }
        setError(parseApiError(err, "Không thể tạo phiên ôn luyện.").message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseIdNum, mode, topic, count]);

  // Count-up stopwatch (reference only, never forces submit)
  useEffect(() => {
    if (!session || result || loading) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, result, loading]);

  // Esc closes confirm modal
  useEffect(() => {
    if (!confirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen]);

  const executeSubmit = useCallback(async () => {
    if (!session || submitting) return;
    setConfirmOpen(false);
    setSubmitting(true);
    setError(null);

    try {
      const submitted = await quizService.submitStudentPractice(session.courseId, {
        mode: session.mode,
        topic: session.topic,
        requestAiExplanation: false,
        answers: session.questions.map((q) => ({
          questionId: q.questionId,
          selectedAnswer: answers[q.questionId] ?? null,
        })),
      });
      setResult(submitted);
      setFilterTab("ALL");
      setAiFeedback(null);
    } catch (err) {
      setError(parseApiError(err, "Không thể chấm điểm phiên ôn luyện.").message);
    } finally {
      setSubmitting(false);
    }
  }, [session, submitting, answers]);

  async function handleExplainWrongWithAi() {
    if (!result || explainingAi) return;
    const wrongItems = result.items.filter((i) => !i.isCorrect && !i.aiExplanation);
    if (wrongItems.length === 0) return;

    setExplainingAi(true);
    setAiFeedback(null);
    try {
      const res = await quizService.explainStudentPracticeWrong(result.courseId, {
        wrongAnswers: wrongItems.map((i) => ({
          questionId: i.questionId,
          selectedAnswer: i.selectedAnswer,
        })),
      });

      setResult((prev) => {
        if (!prev) return prev;
        const nextItems = prev.items.map((item) => {
          if (item.isCorrect) return item;
          const aiText = res.explanationsByQuestionId[item.questionId];
          if (aiText && aiText.trim().length > 0) {
            return {
              ...item,
              aiExplanation: aiText.trim(),
              aiExplanationStatus: "Success",
            };
          }
          return item;
        });

        return {
          ...prev,
          aiExplanationStatus: res.aiExplanationStatus,
          aiNotice: res.aiNotice,
          items: nextItems,
        };
      });

      if (res.aiExplanationStatus === "Success") {
        setAiFeedback({
          variant: "success",
          message: "English Lab AI đã phân tích chi tiết các câu trả lời sai.",
        });
      } else {
        setAiFeedback({
          variant: "warning",
          message:
            res.aiNotice ??
            "Dịch vụ giải thích AI tạm thời chưa khả dụng. Bạn có thể bấm thử lại sau giây lát.",
        });
      }
    } catch (err) {
      setAiFeedback({
        variant: "error",
        message: parseApiError(err, "Không thể kết nối tới English Lab AI.").message,
      });
    } finally {
      setExplainingAi(false);
    }
  }

  function handleToggleFlag(questionId: number) {
    setFlaggedIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId],
    );
  }

  function handleScrollTo(questionId: number) {
    const el = document.getElementById(`practice-q-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setMobilePaletteOpen(false);
  }

  function handleFilterKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.nativeEvent.isComposing) return;
    const keys: FilterTab[] = ["ALL", "WRONG", "CORRECT"];
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setFilterTab(keys[(idx + 1) % keys.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setFilterTab(keys[(idx - 1 + keys.length) % keys.length]);
    }
  }

  const backHref = courseIdNum ? `/my-exams?courseId=${courseIdNum}` : "/my-exams";
  const flaggedSet = useMemo(() => new Set(flaggedIds), [flaggedIds]);
  const answeredCount = useMemo(() => {
    if (!session) return 0;
    return session.questions.filter((q) => Boolean(answers[q.questionId])).length;
  }, [session, answers]);

  const filteredItems = useMemo<PracticeResultItemResponse[]>(() => {
    if (!result) return [];
    if (filterTab === "WRONG") return result.items.filter((i) => !i.isCorrect);
    if (filterTab === "CORRECT") return result.items.filter((i) => i.isCorrect);
    return result.items;
  }, [result, filterTab]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="liquid-glass h-20 animate-pulse rounded-lg" />
        <div className="liquid-glass h-80 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error && !session && !result) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <AlertMessage variant={forbidden ? "warning" : "error"} message={error} />
        <div className="flex justify-end gap-2">
          <Link
            href={backHref}
            className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
          >
            Quay lại Thi &amp; Ôn luyện
          </Link>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PRACTICE RESULT & ON-DEMAND AI EXPLANATION
  // =========================================================================
  if (result) {
    const missingAiCount = result.items.filter((i) => !i.isCorrect && !i.aiExplanation).length;
    const filterTabs: Array<{ key: FilterTab; label: string; count: number }> = [
      { key: "ALL", label: "Tất cả", count: result.totalQuestions },
      { key: "WRONG", label: "Chỉ câu sai", count: result.wrongCount },
      { key: "CORRECT", label: "Câu đúng", count: result.correctCount },
    ];

    return (
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={backHref}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-blue-700"
          >
            <span>← Quay lại Thi &amp; Ôn luyện</span>
          </Link>
          <span className="text-xs font-medium text-slate-600">
            Phiên ôn luyện nhanh · Không ảnh hưởng điểm đợt thi chính thức
          </span>
        </div>

        {/* Summary Panel */}
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <span className="inline-flex rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-blue-700">
                {result.mode === "WrongQuestions"
                  ? "ÔN LẠI CÂU SAI"
                  : `ÔN LUYỆN · ${getTopicLabel(result.topic)}`}
              </span>
              <h1 className="mt-1 font-heading text-xl font-bold text-slate-900 sm:text-2xl">
                Kết quả phiên ôn luyện — {result.courseTitle}
              </h1>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                Thời gian luyện tập: <strong className="text-slate-900">{formatStopwatch(elapsedSeconds)}</strong>
              </p>
            </div>

            <div className="text-left sm:text-right">
              <p className="font-heading text-3xl font-bold text-blue-700 tabular-nums sm:text-4xl">
                {result.scorePercent}%
              </p>
              <p className="text-xs font-medium text-slate-600 tabular-nums">
                Đúng {result.correctCount} / {result.totalQuestions} câu
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200/80 border-t border-slate-200/80">
            <div className="px-5 py-3.5">
              <p className="text-xs text-slate-600">Câu đúng</p>
              <p className="mt-1 font-heading text-xl font-bold text-emerald-600 tabular-nums">
                {result.correctCount}
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-xs text-slate-600">Câu sai</p>
              <p className="mt-1 font-heading text-xl font-bold text-red-600 tabular-nums">
                {result.wrongCount}
              </p>
            </div>
            <div className="px-5 py-3.5">
              <p className="text-xs text-slate-600">Chưa chọn</p>
              <p className="mt-1 font-heading text-xl font-bold text-amber-700 tabular-nums">
                {result.unansweredCount}
              </p>
            </div>
          </div>

          {/* Strict Button Order: Secondary left -> Primary rightmost */}
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <Link
              href={backHref}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition hover:bg-white"
            >
              Quay lại Thi &amp; Ôn luyện
            </Link>
            <button
              type="button"
              onClick={() => void generateNewSet()}
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800"
            >
              Luyện bộ câu mới
            </button>
          </div>
        </section>

        {/* On-demand AI Explain CTA Banner */}
        {result.wrongCount > 0 && missingAiCount > 0 && (
          <section className="liquid-glass flex flex-col gap-3 rounded-lg border-l-4 border-l-blue-700 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-900">
                Cần phân tích sâu {missingAiCount} câu làm sai cùng English Lab AI?
              </p>
              <p className="text-xs text-slate-600">
                AI sẽ giải thích bằng tiếng Việt theo 3 ý: lý do chọn sai, vì sao đáp án đúng chính xác và mẹo ghi nhớ nhanh.
              </p>
            </div>
            <button
              type="button"
              disabled={explainingAi}
              onClick={() => void handleExplainWrongWithAi()}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
            >
              {explainingAi
                ? "Đang phân tích bằng AI..."
                : result.aiExplanationStatus === "Unavailable"
                  ? "Thử lại giải thích AI"
                  : "Giải thích câu sai bằng English Lab AI"}
            </button>
          </section>
        )}

        {aiFeedback && (
          <AlertMessage
            variant={aiFeedback.variant}
            message={aiFeedback.message}
            onClose={() => setAiFeedback(null)}
          />
        )}

        {/* Filter & Detailed Questions */}
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-3 border-b border-slate-200/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <h2 className="font-heading text-lg font-semibold text-slate-900">
              Đáp án &amp; Giải thích chi tiết
            </h2>
            <div role="tablist" aria-label="Lọc câu ôn luyện" className="flex flex-wrap gap-1.5">
              {filterTabs.map((t, idx) => {
                const active = filterTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterTab(t.key)}
                    onKeyDown={(e) => handleFilterKeyDown(e, idx)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition ${
                      active
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white/80 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-600">
              {filterTab === "WRONG"
                ? "Xuất sắc! Bạn đã trả lời đúng toàn bộ câu hỏi trong phiên ôn luyện này."
                : "Không có câu hỏi nào khớp mục lọc đang chọn."}
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {filteredItems.map((item) => {
                const aiLines = item.aiExplanation ? formatAiLines(item.aiExplanation) : [];
                return (
                  <article key={item.questionId} className="space-y-3.5 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-semibold text-slate-900">
                          Câu {item.sortOrder}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          {getTopicLabel(item.topic)}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                            item.isCorrect
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {item.isCorrect ? "ĐÚNG" : "SAI"}
                        </span>
                      </div>

                      <span className="text-slate-600">
                        Bạn chọn:{" "}
                        <strong className={item.isCorrect ? "text-emerald-700" : "text-red-600"}>
                          {item.selectedAnswer ?? "Bỏ trống"}
                        </strong>
                        {" · "}Đáp án đúng:{" "}
                        <strong className="text-emerald-700">{item.correctAnswer}</strong>
                      </span>
                    </div>

                    <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed text-slate-900">
                      {item.content}
                    </p>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => {
                        const isSelected = item.selectedAnswer === key;
                        const isRight = item.correctAnswer === key;
                        let cls = "border-slate-200/90 bg-white/65 text-slate-700";
                        if (isRight) cls = "border-emerald-500 bg-emerald-50/95 font-medium text-emerald-950";
                        else if (isSelected && !item.isCorrect) cls = "border-red-500 bg-red-50/95 font-medium text-red-950";
                        return (
                          <div key={key} className={`rounded-md border px-3.5 py-2.5 text-sm ${cls}`}>
                            <strong className="mr-1.5">{key}.</strong>
                            {item.options[key]}
                          </div>
                        );
                      })}
                    </div>

                    {item.officialExplanation && (
                      <div className="border-l-2 border-slate-300 bg-slate-50/85 py-2.5 pl-3.5 pr-3 text-xs leading-relaxed text-slate-700">
                        <strong className="text-slate-900">Giải thích ngân hàng câu hỏi:</strong>{" "}
                        {item.officialExplanation}
                      </div>
                    )}

                    {!item.isCorrect && aiLines.length > 0 && (
                      <div className="rounded-r-md border-l-2 border-blue-700 bg-blue-50/75 py-3 pl-4 pr-3.5">
                        <p className="text-xs font-bold uppercase tracking-[0.06em] text-blue-800">
                          Phân tích &amp; Giải thích từ English Lab AI
                        </p>
                        <div className="mt-2 space-y-1.5 text-sm leading-relaxed text-slate-800">
                          {aiLines.map((line, i) => (
                            <p key={`${item.questionId}-ai-${i}`}>
                              {line.label && (
                                <strong className="font-semibold text-slate-900">
                                  {line.label}{" "}
                                </strong>
                              )}
                              <span>{line.body}</span>
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: ACTIVE PRACTICE TAKING (2 COLUMNS)
  // =========================================================================
  if (!session) return null;

  const unansweredCount = session.questions.length - answeredCount;
  const progressPercent =
    session.questions.length > 0
      ? Math.round((answeredCount / session.questions.length) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-blue-700"
        >
          <span>← Quay lại Thi &amp; Ôn luyện</span>
        </Link>
        <span className="text-xs text-slate-600">
          Chế độ ôn luyện tự do · Không giới hạn thời gian
        </span>
      </div>

      {/* Mobile Compact Bar */}
      <div className="liquid-glass sticky top-2 z-20 rounded-lg p-3.5 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 tabular-nums">
            <span className="rounded-md border border-slate-200 bg-white/85 px-2.5 py-1.5 font-heading text-sm font-bold text-slate-900">
              {formatStopwatch(elapsedSeconds)}
            </span>
            <span>
              {answeredCount} / {session.questions.length} câu
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobilePaletteOpen((v) => !v)}
              className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700"
            >
              Câu hỏi
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => (unansweredCount > 0 ? setConfirmOpen(true) : void executeSubmit())}
              className="inline-flex h-10 items-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? "Đang chấm..." : "Nộp bài"}
            </button>
          </div>
        </div>

        {mobilePaletteOpen && (
          <div className="mt-3 grid grid-cols-6 gap-2 border-t border-slate-200/80 pt-3 sm:grid-cols-8">
            {session.questions.map((q) => {
              const isDone = Boolean(answers[q.questionId]);
              const isFlagged = flaggedSet.has(q.questionId);
              return (
                <button
                  key={q.questionId}
                  type="button"
                  onClick={() => handleScrollTo(q.questionId)}
                  className={`relative flex h-10 items-center justify-center rounded-md border text-xs font-bold tabular-nums ${
                    isFlagged && !isDone
                      ? "border-amber-500 bg-amber-100 text-amber-900"
                      : isDone
                        ? "border-blue-700 bg-blue-700 text-white"
                        : "border-slate-300 bg-white/80 text-slate-700"
                  }`}
                >
                  {q.sortOrder}
                  {isFlagged && (
                    <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <AlertMessage variant="error" message={error} onClose={() => setError(null)} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Questions */}
        <div className="lg:col-span-8">
          <section className="liquid-glass overflow-hidden rounded-lg">
            <div className="border-b border-slate-200/80 px-5 py-4 sm:px-6">
              <p className="text-xs font-medium text-slate-600">{session.courseTitle}</p>
              <h1 className="mt-0.5 font-heading text-xl font-bold text-slate-900 sm:text-2xl">
                {session.mode === "WrongQuestions"
                  ? `Ôn lại câu từng làm sai (${session.totalQuestions} câu)`
                  : `Ôn luyện chủ đề ${getTopicLabel(session.topic)} (${session.totalQuestions} câu)`}
              </h1>
            </div>

            <div className="divide-y divide-slate-200/80">
              {session.questions.map((q) => {
                const selected = answers[q.questionId];
                const isFlagged = flaggedSet.has(q.questionId);
                return (
                  <article
                    id={`practice-q-${q.questionId}`}
                    key={q.questionId}
                    className="scroll-mt-24 space-y-4 p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-blue-50 px-2.5 py-1 font-heading text-xs font-bold text-blue-700">
                          Câu {q.sortOrder}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {getTopicLabel(q.topic)}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-pressed={isFlagged}
                        onClick={() => handleToggleFlag(q.questionId)}
                        className={`inline-flex h-9 items-center rounded-md border px-3 text-xs font-medium transition ${
                          isFlagged
                            ? "border-amber-500 bg-amber-100 text-amber-900"
                            : "border-slate-200 bg-white/80 text-slate-600 hover:border-amber-400"
                        }`}
                      >
                        {isFlagged ? "Đã đánh dấu xem lại" : "Đánh dấu xem lại"}
                      </button>
                    </div>

                    <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed text-slate-900">
                      {q.content}
                    </p>

                    <div
                      role="radiogroup"
                      aria-label={`Lựa chọn cho câu ${q.sortOrder}`}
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
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.questionId]: key }))
                            }
                            className={`flex min-h-11 w-full items-start gap-3 rounded-md border px-3.5 py-2.5 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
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

        {/* Right: Sticky Stopwatch, Palette & Submit */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="liquid-glass sticky top-4 space-y-5 rounded-lg p-5">
            <div className="flex items-center justify-between rounded-md border border-slate-200/90 bg-white/80 px-4 py-3">
              <span className="text-xs font-semibold text-slate-600">Thời gian luyện tập</span>
              <span className="font-heading text-xl font-bold text-slate-900 tabular-nums">
                {formatStopwatch(elapsedSeconds)}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Đã chọn đáp án</span>
                <strong className="font-semibold text-slate-900 tabular-nums">
                  {answeredCount} / {session.questions.length} câu
                </strong>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className="h-full bg-blue-700 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200/80 pt-4">
              <h2 className="font-heading text-sm font-semibold text-slate-900">
                Bảng điều hướng câu hỏi
              </h2>
              <div className="grid grid-cols-5 gap-2">
                {session.questions.map((q) => {
                  const isDone = Boolean(answers[q.questionId]);
                  const isFlagged = flaggedSet.has(q.questionId);
                  return (
                    <button
                      key={q.questionId}
                      type="button"
                      onClick={() => handleScrollTo(q.questionId)}
                      className={`relative flex h-10 items-center justify-center rounded-md border text-xs font-bold tabular-nums transition ${
                        isFlagged && !isDone
                          ? "border-amber-500 bg-amber-100 text-amber-900"
                          : isDone
                            ? "border-blue-700 bg-blue-700 text-white hover:bg-blue-800"
                            : "border-slate-300 bg-white/80 text-slate-700 hover:border-blue-500"
                      }`}
                    >
                      {q.sortOrder}
                      {isFlagged && (
                        <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-200/80 pt-4">
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  unansweredCount > 0 ? setConfirmOpen(true) : void executeSubmit()
                }
                className="inline-flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? "Đang chấm điểm..." : "Nộp bài & Xem đáp án"}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm modal only when unanswered questions exist */}
      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmOpen(false);
          }}
        >
          <div className="liquid-glass-elevated w-full max-w-md rounded-lg p-6">
            <h3 className="font-heading text-lg font-semibold text-slate-900">
              Nộp phiên ôn luyện ngay?
            </h3>
            <p className="mt-2 text-sm text-slate-700">
              Bạn còn <strong>{unansweredCount} câu chưa chọn đáp án</strong>. Bạn có muốn nộp ngay để xem đáp án và giải thích không?
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeSubmit()}
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Nộp bài &amp; Xem đáp án
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StudentPracticePage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl space-y-4">
            <div className="liquid-glass h-20 animate-pulse rounded-lg" />
            <div className="liquid-glass h-80 animate-pulse rounded-lg" />
          </div>
        }
      >
        <PracticeRoomContent />
      </Suspense>
    </ProtectedRoute>
  );
}
