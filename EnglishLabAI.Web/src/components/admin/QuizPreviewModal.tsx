"use client";

import { useState } from "react";
import { AdminBadge, AdminButton, AdminModal, IconCheck, IconClock } from "@/components/admin";
import type { AdminQuizDetailResponse, QuestionOptionKey } from "@/types";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

interface QuizPreviewModalProps {
  open: boolean;
  quiz: AdminQuizDetailResponse | null;
  loading?: boolean;
  onClose: () => void;
}

export function QuizPreviewModal({
  open,
  quiz,
  loading = false,
  onClose,
}: QuizPreviewModalProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [showCorrectKey, setShowCorrectKey] = useState(false);

  const answeredCount = quiz
    ? quiz.questions.filter((q) => Boolean(selectedAnswers[q.questionId])).length
    : 0;

  return (
    <AdminModal
      open={open}
      onClose={onClose}
      title={quiz ? `Xem trước bài kiểm tra: ${quiz.title}` : "Xem trước giao diện làm bài"}
      subtitle="Mô phỏng màn hình làm bài của học viên (chế độ xem trước của Quản trị viên — không lưu lượt nộp)."
      maxWidthClass="max-w-4xl"
      footer={
        <>
          <AdminButton
            type="button"
            variant="secondary"
            onClick={() => {
              setSelectedAnswers({});
              setShowCorrectKey(false);
            }}
          >
            Làm mới lựa chọn
          </AdminButton>
          <AdminButton type="button" variant="primary" onClick={onClose}>
            Đóng xem trước
          </AdminButton>
        </>
      }
    >
      {loading || !quiz ? (
        <div className="space-y-3 py-6">
          <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Student Quiz Banner */}
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-950 to-indigo-900 p-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-indigo-200">
                  {quiz.courseTitle}
                  {quiz.lessonTitle ? ` · ${quiz.lessonTitle}` : ""}
                </p>
                <h3 className="text-lg font-bold">{quiz.title}</h3>
                {quiz.description && (
                  <p className="text-xs leading-relaxed text-indigo-100/90">{quiz.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-semibold">
                  <IconClock className="h-3.5 w-3.5" />
                  <span>
                    {quiz.durationMinutes ? `${quiz.durationMinutes}:00` : "Không giới hạn"}
                  </span>
                </span>
                <span className="rounded-xl bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200">
                  Đạt ≥ {quiz.passScore}%
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
              <span className="text-indigo-200">
                Đã chọn thử:{" "}
                <strong className="text-white">
                  {answeredCount}/{quiz.questions.length}
                </strong>{" "}
                câu hỏi · Tổng điểm: <strong className="text-white">{quiz.totalScore}</strong>
              </span>

              <label className="flex cursor-pointer items-center gap-2 text-indigo-100">
                <input
                  type="checkbox"
                  checked={showCorrectKey}
                  onChange={(e) => setShowCorrectKey(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-indigo-300"
                />
                <span>Hiện đáp án đúng &amp; giải thích (chế độ kiểm tra Admin)</span>
              </label>
            </div>
          </div>

          {quiz.questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center text-xs text-slate-500">
              Bài kiểm tra này chưa có câu hỏi nào.
            </div>
          ) : (
            <div className="space-y-4">
              {quiz.questions.map((q, idx) => {
                const chosen = selectedAnswers[q.questionId];
                return (
                  <div
                    key={q.questionId}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white">
                          Câu {idx + 1}
                        </span>
                        <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                      </div>
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        {q.score} điểm
                      </span>
                    </div>

                    <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-relaxed text-slate-900">
                      {q.content}
                    </p>

                    <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                      {OPTION_KEYS.map((key) => {
                        const isPicked = chosen === key;
                        const isCorrect = q.correctAnswer === key;
                        const highlightCorrect = showCorrectKey && isCorrect;

                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              setSelectedAnswers((prev) => ({ ...prev, [q.questionId]: key }))
                            }
                            className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                              highlightCorrect
                                ? "border-emerald-400 bg-emerald-50 font-semibold text-emerald-950"
                                : isPicked
                                  ? "border-indigo-500 bg-indigo-50 font-semibold text-indigo-950"
                                  : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                            }`}
                          >
                            <div>
                              <span className="mr-1.5 font-bold">{key}.</span>
                              {q.options[key]}
                            </div>
                            {highlightCorrect && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <IconCheck className="h-3 w-3" />
                                Đúng
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {showCorrectKey && q.explanation && (
                      <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                        <strong className="text-indigo-900">Giải thích:</strong> {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </AdminModal>
  );
}
