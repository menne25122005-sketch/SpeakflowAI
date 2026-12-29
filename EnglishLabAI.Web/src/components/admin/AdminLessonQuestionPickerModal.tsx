"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { parseApiError } from "@/lib/format";
import { quizService } from "@/services";
import type { QuestionItemResponse } from "@/types";
import { useAdminToast } from "./AdminToast";
import { AdminBadge, AdminButton, AdminModal, AdminSearchInput, AdminSelect } from "./AdminUI";

export interface PickerLessonOption {
  lessonId: number;
  lessonTitle: string;
  sectionTitle: string;
  sectionOrder: number;
  lessonOrder: number;
}

interface AdminLessonQuestionPickerModalProps {
  open: boolean;
  courseId: number;
  courseTitle: string;
  lessons: PickerLessonOption[];
  initialLessonId: number | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

type ScopeFilter = "AVAILABLE_AND_CURRENT" | "CURRENT_ONLY" | "UNASSIGNED_ONLY" | "COURSE_ONLY" | "ALL";

export function AdminLessonQuestionPickerModal({
  open,
  courseId,
  courseTitle,
  lessons,
  initialLessonId,
  onClose,
  onSaved,
}: AdminLessonQuestionPickerModalProps) {
  const toast = useAdminToast();

  const [targetLessonId, setTargetLessonId] = useState<number>(
    initialLessonId ?? lessons[0]?.lessonId ?? 0,
  );
  const [allQuestions, setAllQuestions] = useState<QuestionItemResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Filters inside popup
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("AVAILABLE_AND_CURRENT");
  const [topicFilter, setTopicFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [search, setSearch] = useState("");

  // Selected question IDs for the currently chosen targetLessonId
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const loadBankQuestions = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await quizService.getAdminQuestions({ status: "Active" });
      setAllQuestions(list);
    } catch (err) {
      setLoadError(parseApiError(err, "Không thể tải danh sách từ Ngân hàng câu hỏi.").message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Sync target lesson and fetch bank when opened
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const resolvedLessonId = initialLessonId ?? lessons[0]?.lessonId ?? 0;

    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setTargetLessonId(resolvedLessonId);
      setScopeFilter("AVAILABLE_AND_CURRENT");
      setTopicFilter("");
      setSourceFilter("");
      setSearch("");
      setLoading(true);
      setLoadError(null);
      try {
        const list = await quizService.getAdminQuestions({ status: "Active" });
        if (cancelled) return;
        setAllQuestions(list);
        const alreadyInLesson = list
          .filter((q) => q.sourceLessonId === resolvedLessonId)
          .map((q) => q.questionId);
        setSelectedIds(alreadyInLesson);
      } catch (err) {
        if (cancelled) return;
        setLoadError(parseApiError(err, "Không thể tải danh sách từ Ngân hàng câu hỏi.").message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, initialLessonId, lessons]);

  function handleChangeTargetLesson(nextLessonId: number) {
    setTargetLessonId(nextLessonId);
    const alreadyInLesson = allQuestions
      .filter((q) => q.sourceLessonId === nextLessonId)
      .map((q) => q.questionId);
    setSelectedIds(alreadyInLesson);
  }

  const initialAssignedSet = useMemo(() => {
    return new Set(
      allQuestions
        .filter((q) => q.sourceLessonId === targetLessonId)
        .map((q) => q.questionId),
    );
  }, [allQuestions, targetLessonId]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const { toAddIds, toRemoveIds } = useMemo(() => {
    const add: number[] = [];
    const remove: number[] = [];
    for (const id of selectedIds) {
      if (!initialAssignedSet.has(id)) add.push(id);
    }
    for (const id of initialAssignedSet) {
      if (!selectedSet.has(id)) remove.push(id);
    }
    return { toAddIds: add, toRemoveIds: remove };
  }, [selectedIds, selectedSet, initialAssignedSet]);

  const filteredQuestions = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return allQuestions.filter((q) => {
      if (scopeFilter === "AVAILABLE_AND_CURRENT") {
        if (q.sourceLessonId !== targetLessonId && q.sourceLessonId !== null) {
          return false;
        }
      } else if (scopeFilter === "CURRENT_ONLY") {
        if (q.sourceLessonId !== targetLessonId) return false;
      } else if (scopeFilter === "UNASSIGNED_ONLY") {
        if (q.sourceLessonId !== null) return false;
      } else if (scopeFilter === "COURSE_ONLY") {
        if (q.sourceCourseId !== courseId) return false;
      }

      if (topicFilter && q.topic !== topicFilter) return false;
      if (sourceFilter && q.sourceType !== sourceFilter) return false;

      if (kw) {
        const hay = `${q.content} ${q.explanation ?? ""} ${q.sourceLessonTitle ?? ""} ${q.sourceCourseTitle ?? ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }

      return true;
    });
  }, [allQuestions, scopeFilter, targetLessonId, courseId, topicFilter, sourceFilter, search]);

  const visibleIds = useMemo(
    () => filteredQuestions.map((q) => q.questionId),
    [filteredQuestions],
  );

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));

  function toggleOne(questionId: number) {
    setSelectedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId],
    );
  }

  function toggleAllVisible() {
    if (visibleIds.length === 0) return;
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  const handleSave = useCallback(async () => {
    if (!targetLessonId || saving) return;
    if (toAddIds.length === 0 && toRemoveIds.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      if (toAddIds.length > 0) {
        await quizService.bulkAssignAdminQuestions({
          questionIds: toAddIds,
          sourceLessonId: targetLessonId,
        });
      }
      if (toRemoveIds.length > 0) {
        await quizService.bulkAssignAdminQuestions({
          questionIds: toRemoveIds,
          sourceLessonId: null,
        });
      }

      const parts: string[] = [];
      if (toAddIds.length > 0) parts.push(`đã gắn thêm ${toAddIds.length} câu`);
      if (toRemoveIds.length > 0) parts.push(`đã gỡ ${toRemoveIds.length} câu`);
      toast.success(`Cập nhật câu hỏi bài học thành công (${parts.join(", ")}).`);

      await onSaved();
      onClose();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật danh sách câu hỏi cho bài học.").message);
    } finally {
      setSaving(false);
    }
  }, [targetLessonId, saving, toAddIds, toRemoveIds, toast, onSaved, onClose]);

  // Ctrl+Enter saves directly (IME-safe)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, handleSave]);

  const activeLesson = lessons.find((l) => l.lessonId === targetLessonId) ?? null;
  const hasChanges = toAddIds.length > 0 || toRemoveIds.length > 0;

  return (
    <AdminModal
      open={open}
      onClose={() => !saving && onClose()}
      title="Chọn câu hỏi từ Ngân hàng câu hỏi"
      subtitle={
        activeLesson
          ? `${courseTitle} · Chương ${activeLesson.sectionOrder}: ${activeLesson.sectionTitle} → Bài #${activeLesson.lessonOrder}: ${activeLesson.lessonTitle}`
          : courseTitle
      }
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600 tabular-nums">
            Đang chọn <strong className="text-slate-900">{selectedIds.length}</strong> câu cho bài này
            {toAddIds.length > 0 && (
              <span className="ml-2 font-semibold text-emerald-700">+{toAddIds.length} gắn thêm</span>
            )}
            {toRemoveIds.length > 0 && (
              <span className="ml-2 font-semibold text-red-600">−{toRemoveIds.length} gỡ khỏi bài</span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <AdminButton
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={onClose}
            >
              Hủy
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              loading={saving}
              disabled={!targetLessonId || (!hasChanges && !saving)}
              onClick={() => void handleSave()}
            >
              {hasChanges ? "Lưu câu hỏi cho bài học" : "Chưa có thay đổi"}
            </AdminButton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {loadError && (
          <AlertMessage variant="error" message={loadError} onClose={() => setLoadError(null)} />
        )}

        {/* Row 1: Target Lesson Selector + Link to Question Bank */}
        <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-3.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Bài học đang gắn câu hỏi (tự suy ra Chương &amp; Khóa học)
            </label>
            <AdminSelect
              value={String(targetLessonId)}
              onChange={(e) => handleChangeTargetLesson(Number(e.target.value))}
            >
              {lessons.map((l) => (
                <option key={l.lessonId} value={String(l.lessonId)}>
                  Chương {l.sectionOrder}: {l.sectionTitle} — Bài #{l.lessonOrder}: {l.lessonTitle}
                </option>
              ))}
            </AdminSelect>
          </div>

          <Link
            href={`/admin/questions?courseId=${courseId}${targetLessonId ? `&lessonId=${targetLessonId}` : ""}`}
            target="_blank"
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            + Soạn / Sinh AI câu mới ở Kho
          </Link>
        </div>

        {/* Row 2: Filter Bar inside Popup */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-5">
            <AdminSearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              placeholder="Tìm nội dung câu hỏi, đáp án, giải thích..."
            />
          </div>

          <div className="lg:col-span-3">
            <AdminSelect
              aria-label="Phạm vi kho câu hỏi"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as ScopeFilter)}
            >
              <option value="AVAILABLE_AND_CURRENT">Bài này &amp; Kho chưa gắn</option>
              <option value="CURRENT_ONLY">Chỉ câu đang gắn bài này</option>
              <option value="UNASSIGNED_ONLY">Chỉ câu chưa gắn bài nào</option>
              <option value="COURSE_ONLY">Tất cả câu trong khóa này</option>
              <option value="ALL">Toàn bộ Ngân hàng câu hỏi</option>
            </AdminSelect>
          </div>

          <div className="lg:col-span-2">
            <AdminSelect
              aria-label="Lọc chủ đề"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
            >
              <option value="">Mọi chủ đề</option>
              <option value="Vocabulary">Vocabulary</option>
              <option value="Grammar">Grammar</option>
              <option value="Reading">Reading</option>
            </AdminSelect>
          </div>

          <div className="lg:col-span-2">
            <AdminSelect
              aria-label="Lọc nguồn câu hỏi"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="">Mọi nguồn</option>
              <option value="Manual">Thủ công</option>
              <option value="AI">Gemini AI</option>
            </AdminSelect>
          </div>
        </div>

        {/* Row 3: Select All Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/85 px-3.5 py-2.5 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              disabled={visibleIds.length === 0}
              onChange={toggleAllVisible}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span>Chọn tất cả đang hiển thị ({filteredQuestions.length} câu)</span>
          </label>

          <div className="flex items-center gap-3 text-slate-600 tabular-nums">
            <span>
              Đang gắn bài này: <strong className="text-emerald-700">{initialAssignedSet.size}</strong>
            </span>
            <button
              type="button"
              onClick={() => void loadBankQuestions()}
              className="font-semibold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Tải lại kho
            </button>
          </div>
        </div>

        {/* Row 4: Flat Question Checklist (divide-y, 0 nested cards) */}
        {loading ? (
          <div className="space-y-2.5 py-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-md bg-slate-200/70" />
            ))}
          </div>
        ) : filteredQuestions.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 px-5 py-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Không tìm thấy câu hỏi phù hợp trong bộ lọc hiện tại
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Thử đổi phạm vi sang <strong>Toàn bộ Ngân hàng câu hỏi</strong> hoặc sang Kho để soạn/sinh thêm câu hỏi mới.
            </p>
          </div>
        ) : (
          <div className="max-h-[46dvh] divide-y divide-slate-200/80 overflow-y-auto rounded-md border border-slate-200 bg-white">
            {filteredQuestions.map((q, idx) => {
              const checked = selectedSet.has(q.questionId);
              const isInCurrentLesson = q.sourceLessonId === targetLessonId;
              const isInOtherLesson =
                q.sourceLessonId !== null && q.sourceLessonId !== targetLessonId;
              const optionEntries = Object.entries(q.options ?? {});

              return (
                <label
                  key={q.questionId}
                  className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors ${
                    checked ? "bg-blue-50/55" : "hover:bg-slate-50/80"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(q.questionId)}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono font-semibold text-slate-500">#{idx + 1}</span>
                      <AdminBadge variant="indigo">{q.topic}</AdminBadge>
                      <AdminBadge variant={q.sourceType === "AI" ? "amber" : "neutral"}>
                        {q.sourceType === "AI" ? "Gemini AI" : "Thủ công"}
                      </AdminBadge>
                      {isInCurrentLesson ? (
                        <AdminBadge variant="emerald">Đang trong bài này</AdminBadge>
                      ) : isInOtherLesson ? (
                        <AdminBadge variant="amber">
                          Đang ở: {q.sourceLessonTitle ?? `Bài #${q.sourceLessonId}`}
                          {checked ? " → chuyển sang bài này" : ""}
                        </AdminBadge>
                      ) : (
                        <AdminBadge variant="neutral">Kho chưa phân bổ</AdminBadge>
                      )}
                    </div>

                    <p className="text-sm font-medium leading-snug text-slate-900">{q.content}</p>

                    {optionEntries.length > 0 && (
                      <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
                        {optionEntries.map(([key, text]) => {
                          const isCorrect =
                            key.toUpperCase() === (q.correctAnswer ?? "").toUpperCase();
                          return (
                            <p
                              key={key}
                              className={`truncate ${
                                isCorrect ? "font-semibold text-emerald-700" : "text-slate-600"
                              }`}
                              title={`${key}. ${text}`}
                            >
                              <strong>{key}.</strong> {text}
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </AdminModal>
  );
}
