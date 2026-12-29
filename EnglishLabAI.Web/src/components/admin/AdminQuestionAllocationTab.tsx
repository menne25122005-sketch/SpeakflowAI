"use client";

import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import {
  AdminBadge,
  AdminButton,
  AdminPagination,
  AdminRowActionMenu,
  AdminSearchInput,
  AdminSelect,
} from "@/components/admin";
import { formatDateTime, formatLessonTitle, formatSectionTitle, parseApiError } from "@/lib/format";
import { quizService } from "@/services";
import type {
  AdminQuestionAllocationResponse,
  QuestionItemResponse,
  QuestionOptionKey,
} from "@/types";

export interface AllocationScopeSelection {
  kind: "course" | "section" | "lesson" | "unassigned";
  courseId?: number;
  courseTitle?: string;
  sectionId?: number;
  sectionTitle?: string;
  lessonId?: number;
  lessonTitle?: string;
}

export interface AllocationExpandControlState {
  isAllExpanded: boolean;
  disabled: boolean;
  hidden: boolean;
}

interface AdminQuestionAllocationTabProps {
  allocation: AdminQuestionAllocationResponse | null;
  loading: boolean;
  refreshKey?: number;
  busyQuestionId?: number | null;
  topicOptions: { value: string; label: string }[];
  toggleExpandAllRef?: MutableRefObject<(() => void) | null>;
  onExpandControlStateChange?: (state: AllocationExpandControlState) => void;
  onQuickCreateForLesson: (courseId: number, sectionId: number, lessonId: number) => void;
  onQuickAiForLesson: (courseId: number, sectionId: number, lessonId: number) => void;
  onViewQuestionDetail: (question: QuestionItemResponse) => void;
  onEditQuestion: (question: QuestionItemResponse) => void;
  onToggleQuestionStatus: (
    question: QuestionItemResponse,
    nextStatus: "Active" | "Inactive",
  ) => void;
  onRequestDeleteQuestion: (question: QuestionItemResponse, stt: number) => void;
}

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];
const SCOPE_PAGE_SIZE = 10;

function getQuestionStatusMeta(status: string): {
  label: string;
  variant: "emerald" | "neutral";
} {
  if (status === "Active") {
    return { label: "Đang dùng", variant: "emerald" };
  }
  return { label: "Đang ẩn", variant: "neutral" };
}

export function AdminQuestionAllocationTab({
  allocation,
  loading,
  refreshKey = 0,
  busyQuestionId = null,
  topicOptions,
  toggleExpandAllRef,
  onExpandControlStateChange,
  onQuickCreateForLesson,
  onQuickAiForLesson,
  onViewQuestionDetail,
  onEditQuestion,
  onToggleQuestionStatus,
  onRequestDeleteQuestion,
}: AdminQuestionAllocationTabProps) {
  // Tree state (giữ nguyên trạng thái mở rộng khi vào xem chi tiết rồi quay lại)
  const [treeSearch, setTreeSearch] = useState("");
  const [onlyMissingLessons, setOnlyMissingLessons] = useState(false);
  const [expandedCourses, setExpandedCourses] = useState<Record<number, boolean>>({});
  const [expandedSections, setExpandedSections] = useState<Record<number, boolean>>({});

  // In-place Drill-down state (ở nguyên trong Tab Phân bổ, KHÔNG nhảy về Tab Ngân hàng)
  const [selectedScope, setSelectedScope] = useState<AllocationScopeSelection | null>(null);
  const [scopeQuestions, setScopeQuestions] = useState<QuestionItemResponse[]>([]);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [scopeSearch, setScopeSearch] = useState("");
  const [scopeTopic, setScopeTopic] = useState("");
  const [scopeStatus, setScopeStatus] = useState("");
  const [scopePage, setScopePage] = useState(1);

  const normalizedQuery = treeSearch.trim().toLowerCase();

  const topicLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of topicOptions) {
      map.set(item.value.toLowerCase(), item.label);
    }
    return map;
  }, [topicOptions]);

  const getTopicLabel = useCallback(
    (topic: string) => topicLabelMap.get(topic.toLowerCase()) ?? topic,
    [topicLabelMap],
  );

  const filteredCourses = useMemo(() => {
    const courses = allocation?.courses ?? [];
    return courses
      .map((course) => {
        const courseMatches =
          !normalizedQuery ||
          course.title.toLowerCase().includes(normalizedQuery) ||
          course.level.toLowerCase().includes(normalizedQuery);

        const nextSections = course.sections
          .map((section) => {
            const sectionMatches =
              courseMatches || section.title.toLowerCase().includes(normalizedQuery);

            const nextLessons = section.lessons.filter((lesson) => {
              const missingOk = !onlyMissingLessons || lesson.activeQuestions === 0;
              if (!missingOk) return false;
              if (sectionMatches) return true;
              return lesson.title.toLowerCase().includes(normalizedQuery);
            });

            if (onlyMissingLessons && nextLessons.length === 0) {
              return null;
            }
            if (!sectionMatches && nextLessons.length === 0) {
              return null;
            }

            return {
              ...section,
              lessons: nextLessons,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);

        if (onlyMissingLessons && nextSections.length === 0) {
          return null;
        }
        if (!courseMatches && nextSections.length === 0) {
          return null;
        }

        return {
          ...course,
          sections: nextSections,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  }, [allocation, normalizedQuery, onlyMissingLessons]);

  const fetchScopeQuestions = useCallback(
    async (scope: AllocationScopeSelection) => {
      setScopeLoading(true);
      setScopeError(null);
      try {
        const list = await quizService.getAdminQuestions({
          courseId: scope.kind === "unassigned" ? undefined : scope.courseId,
          sectionId:
            scope.kind === "section" || scope.kind === "lesson" ? scope.sectionId : undefined,
          lessonId: scope.kind === "lesson" ? scope.lessonId : undefined,
          unassignedOnly: scope.kind === "unassigned" ? true : undefined,
          search: scopeSearch.trim() || undefined,
          topic: scopeTopic || undefined,
          status: scopeStatus || undefined,
        });
        setScopeQuestions(list);
      } catch (err) {
        setScopeError(parseApiError(err, "Không thể tải danh sách câu hỏi theo phạm vi đã chọn.").message);
      } finally {
        setScopeLoading(false);
      }
    },
    [scopeSearch, scopeTopic, scopeStatus],
  );

  useEffect(() => {
    if (!selectedScope) return;
    const timer = window.setTimeout(
      () => {
        void fetchScopeQuestions(selectedScope);
      },
      scopeSearch.trim() ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [selectedScope, fetchScopeQuestions, scopeSearch, refreshKey]);

  function openScopeView(scope: AllocationScopeSelection) {
    setSelectedScope(scope);
    setScopeSearch("");
    setScopeTopic("");
    setScopeStatus("");
    setScopePage(1);
    setScopeError(null);
  }

  function closeScopeView() {
    setSelectedScope(null);
    setScopeQuestions([]);
    setScopeError(null);
  }

  const isCourseExpanded = useCallback(
    (courseId: number, idx: number): boolean => {
      if (normalizedQuery || onlyMissingLessons) return true;
      if (courseId in expandedCourses) return expandedCourses[courseId];
      return idx === 0;
    },
    [expandedCourses, normalizedQuery, onlyMissingLessons],
  );

  const isSectionExpanded = useCallback(
    (sectionId: number, courseIdx: number, sectionIdx: number): boolean => {
      if (normalizedQuery || onlyMissingLessons) return true;
      if (sectionId in expandedSections) return expandedSections[sectionId];
      return courseIdx === 0 && sectionIdx === 0;
    },
    [expandedSections, normalizedQuery, onlyMissingLessons],
  );

  function toggleCourse(courseId: number, currentOpen: boolean) {
    setExpandedCourses((prev) => ({ ...prev, [courseId]: !currentOpen }));
  }

  function toggleSection(sectionId: number, currentOpen: boolean) {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !currentOpen }));
  }

  const handleExpandAll = useCallback(() => {
    const nextCourses: Record<number, boolean> = {};
    const nextSections: Record<number, boolean> = {};
    for (const c of allocation?.courses ?? []) {
      nextCourses[c.courseId] = true;
      for (const s of c.sections) {
        nextSections[s.sectionId] = true;
      }
    }
    setExpandedCourses(nextCourses);
    setExpandedSections(nextSections);
  }, [allocation?.courses]);

  const handleCollapseAll = useCallback(() => {
    const nextCourses: Record<number, boolean> = {};
    const nextSections: Record<number, boolean> = {};
    for (const c of allocation?.courses ?? []) {
      nextCourses[c.courseId] = false;
      for (const s of c.sections) {
        nextSections[s.sectionId] = false;
      }
    }
    setExpandedCourses(nextCourses);
    setExpandedSections(nextSections);
  }, [allocation?.courses]);

  const isAutoExpandedByFilter = Boolean(normalizedQuery || onlyMissingLessons);

  const isAllExpanded = useMemo(
    () =>
      filteredCourses.length > 0 &&
      filteredCourses.every((course, courseIdx) => {
        if (!isCourseExpanded(course.courseId, courseIdx)) return false;
        return course.sections.every((sec, secIdx) =>
          isSectionExpanded(sec.sectionId, courseIdx, secIdx),
        );
      }),
    [filteredCourses, isCourseExpanded, isSectionExpanded],
  );

  const handleToggleExpandAll = useCallback(() => {
    if (isAllExpanded) {
      handleCollapseAll();
    } else {
      handleExpandAll();
    }
  }, [handleCollapseAll, handleExpandAll, isAllExpanded]);

  useEffect(() => {
    if (!toggleExpandAllRef) return;
    toggleExpandAllRef.current = handleToggleExpandAll;
    return () => {
      toggleExpandAllRef.current = null;
    };
  }, [handleToggleExpandAll, toggleExpandAllRef]);

  useEffect(() => {
    onExpandControlStateChange?.({
      isAllExpanded,
      disabled: loading || filteredCourses.length === 0 || isAutoExpandedByFilter,
      hidden: Boolean(selectedScope),
    });
  }, [
    filteredCourses.length,
    isAllExpanded,
    isAutoExpandedByFilter,
    loading,
    onExpandControlStateChange,
    selectedScope,
  ]);

  // =========================================================================
  // CHẾ ĐỘ XEM CÂU HỎI TRỰC TIẾP TRONG TAB PHÂN BỔ (IN-PLACE DRILL-DOWN)
  // =========================================================================
  if (selectedScope) {
    const scopeTotalPages = Math.max(1, Math.ceil(scopeQuestions.length / SCOPE_PAGE_SIZE));
    const safeScopePage = Math.min(scopePage, scopeTotalPages);
    const pagedScopeQuestions = scopeQuestions.slice(
      (safeScopePage - 1) * SCOPE_PAGE_SIZE,
      safeScopePage * SCOPE_PAGE_SIZE,
    );
    const hasScopeFilters = Boolean(scopeSearch.trim() || scopeTopic || scopeStatus);

    const scopeHeading =
      selectedScope.kind === "unassigned"
        ? "Câu hỏi chưa phân bổ vào bài học"
        : selectedScope.kind === "lesson"
          ? selectedScope.lessonTitle || "Câu hỏi của bài học"
          : selectedScope.kind === "section"
            ? selectedScope.sectionTitle || "Câu hỏi của chương học"
            : selectedScope.courseTitle || "Câu hỏi của khóa học";

    const scopeSubline =
      selectedScope.kind === "unassigned"
        ? "Danh sách câu hỏi chính thức chưa gắn vào bài học cụ thể."
        : selectedScope.kind === "lesson"
          ? `${selectedScope.courseTitle ?? ""} · ${selectedScope.sectionTitle ?? ""}`
          : selectedScope.kind === "section"
            ? selectedScope.courseTitle ?? ""
            : "Toàn bộ câu hỏi đang gắn vào các bài học thuộc khóa này";

    return (
      <div>
        {/* Thanh tiêu đề & Breadcrumb điều hướng ngay trong Tab Phân bổ */}
        <div className="flex flex-col gap-3 border-b border-slate-200/75 bg-blue-50/35 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <AdminButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={closeScopeView}
              >
                ← Quay lại cây Khóa / Chương / Bài
              </AdminButton>
              <AdminBadge variant="indigo">
                {scopeQuestions.length} câu hỏi
              </AdminBadge>
            </div>
            <h3 className="font-heading text-sm font-bold text-slate-900 sm:text-base">
              {scopeHeading}
            </h3>
            {scopeSubline && (
              <p className="text-xs text-slate-600">{scopeSubline}</p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {selectedScope.kind === "lesson" &&
              selectedScope.courseId &&
              selectedScope.sectionId &&
              selectedScope.lessonId && (
                <>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
                    onClick={() =>
                      onQuickAiForLesson(
                        selectedScope.courseId!,
                        selectedScope.sectionId!,
                        selectedScope.lessonId!,
                      )
                    }
                  >
                    Sinh AI cho bài này
                  </AdminButton>
                  <AdminButton
                    type="button"
                    variant="primary"
                    size="sm"
                    className="min-h-10 shrink-0 whitespace-nowrap sm:min-h-9"
                    onClick={() =>
                      onQuickCreateForLesson(
                        selectedScope.courseId!,
                        selectedScope.sectionId!,
                        selectedScope.lessonId!,
                      )
                    }
                  >
                    + Thêm câu cho bài này
                  </AdminButton>
                </>
              )}
          </div>
        </div>

        {/* Bộ lọc gọn bên trong phạm vi đang xem */}
        <div className="flex flex-col gap-2 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
          <div className="w-full sm:min-w-[220px] sm:flex-1">
            <AdminSearchInput
              value={scopeSearch}
              onChange={(e) => {
                setScopeSearch(e.target.value);
                setScopePage(1);
              }}
              onClear={() => {
                setScopeSearch("");
                setScopePage(1);
              }}
              placeholder="Tìm nội dung câu hỏi trong phạm vi này..."
              aria-label="Tìm câu hỏi trong phạm vi đang xem"
            />
          </div>

          <div className="w-full sm:w-48">
            <AdminSelect
              value={scopeTopic}
              onChange={(e) => {
                setScopeTopic(e.target.value);
                setScopePage(1);
              }}
              aria-label="Lọc theo chủ đề"
            >
              <option value="">Tất cả chủ đề</option>
              {topicOptions.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </AdminSelect>
          </div>

          <div className="w-full sm:w-44">
            <AdminSelect
              value={scopeStatus}
              onChange={(e) => {
                setScopeStatus(e.target.value);
                setScopePage(1);
              }}
              aria-label="Lọc theo trạng thái"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="Active">Đang dùng</option>
              <option value="Inactive">Đang ẩn</option>
            </AdminSelect>
          </div>

          {hasScopeFilters && (
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                setScopeSearch("");
                setScopeTopic("");
                setScopeStatus("");
                setScopePage(1);
              }}
            >
              Đặt lại
            </AdminButton>
          )}
        </div>

        {scopeError && (
          <div className="px-4 pt-3 sm:px-5">
            <AlertMessage
              variant="error"
              message={scopeError}
              onClose={() => setScopeError(null)}
            />
          </div>
        )}

        {/* Danh sách câu hỏi chi tiết ngay trong Tab Phân bổ (0 lồng card) */}
        {scopeLoading ? (
          <div className="divide-y divide-slate-200/75 bg-white/35 p-4 sm:p-5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="animate-pulse space-y-2 py-4">
                <div className="h-4 w-3/4 rounded bg-slate-200/80" />
                <div className="h-3 w-1/2 rounded bg-slate-200/60" />
              </div>
            ))}
          </div>
        ) : pagedScopeQuestions.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="font-heading text-sm font-semibold text-slate-900">
              {hasScopeFilters
                ? "Không có câu hỏi nào khớp bộ lọc trong phạm vi này"
                : "Chưa có câu hỏi nào trong phạm vi này"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {hasScopeFilters
                ? "Thử xóa từ khóa hoặc đổi chủ đề/trạng thái lọc."
                : selectedScope.kind === "lesson"
                  ? "Bạn có thể thêm câu hỏi thủ công hoặc dùng Gemini AI để sinh câu hỏi cho bài học này."
                  : "Hãy mở từng bài học bên trong để thêm câu hỏi thủ công hoặc sinh câu hỏi bằng Gemini AI."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/75 bg-white/35">
            {pagedScopeQuestions.map((q, idx) => {
              const stt = (safeScopePage - 1) * SCOPE_PAGE_SIZE + idx + 1;
              const statusMeta = getQuestionStatusMeta(q.status);
              const isActive = q.status === "Active";

              return (
                <div
                  key={q.questionId}
                  className="px-4 py-4 transition-colors hover:bg-blue-50/30 sm:px-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
                          #{stt}
                        </span>
                        <AdminBadge variant="indigo">{getTopicLabel(q.topic)}</AdminBadge>
                        <AdminBadge variant={q.sourceType === "AI" ? "amber" : "neutral"}>
                          {q.sourceType === "AI" ? "Gemini AI" : "Thủ công"}
                        </AdminBadge>
                        <AdminBadge variant={statusMeta.variant} dot>
                          {statusMeta.label}
                        </AdminBadge>
                        {q.quizUsageCount > 0 && (
                          <span className="text-[11px] font-medium text-blue-700 tabular-nums">
                            · Dùng trong {q.quizUsageCount} đề thi
                          </span>
                        )}
                      </div>

                      {/* Ngữ cảnh vị trí khi xem ở cấp Khóa hoặc Chương */}
                      {selectedScope.kind !== "lesson" &&
                        selectedScope.kind !== "unassigned" &&
                        (q.sourceSectionTitle || q.sourceLessonTitle) && (
                          <p className="text-[11px] font-medium text-slate-500">
                            {q.sourceSectionTitle ? `${q.sourceSectionTitle}` : ""}
                            {q.sourceSectionTitle && q.sourceLessonTitle ? " · " : ""}
                            {q.sourceLessonTitle ? (
                              <span className="text-blue-700">{q.sourceLessonTitle}</span>
                            ) : null}
                          </p>
                        )}

                      <p className="text-sm leading-relaxed font-semibold text-slate-900">
                        {q.content}
                      </p>

                      {/* 4 phương án A/B/C/D phẳng, tô rõ đáp án đúng */}
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {OPTION_KEYS.map((key) => {
                          const text = q.options?.[key];
                          if (!text) return null;
                          const isCorrect = q.correctAnswer?.toUpperCase() === key;
                          return (
                            <div
                              key={key}
                              className={`flex items-start gap-2 rounded border px-2.5 py-1.5 text-xs ${
                                isCorrect
                                  ? "border-emerald-300 bg-emerald-50/85 font-semibold text-emerald-900"
                                  : "border-slate-200/80 bg-white/70 text-slate-700"
                              }`}
                            >
                              <span
                                className={`shrink-0 font-bold ${
                                  isCorrect ? "text-emerald-700" : "text-slate-500"
                                }`}
                              >
                                {key}.
                              </span>
                              <span className="min-w-0 flex-1">{text}</span>
                            </div>
                          );
                        })}
                      </div>

                      {q.explanation && (
                        <p className="text-xs leading-relaxed text-slate-600">
                          <strong className="font-semibold text-slate-700">Giải thích:</strong>{" "}
                          {q.explanation}
                        </p>
                      )}

                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Tạo bởi {q.createdByName} · {formatDateTime(q.createdAt)}
                      </p>
                    </div>

                    <div className="shrink-0">
                      <AdminRowActionMenu
                        ariaLabel={`Thao tác câu hỏi số ${stt}`}
                        disabled={busyQuestionId === q.questionId}
                        widthClass="w-48"
                      >
                        {(close) => (
                          <div className="space-y-0.5 text-left text-xs">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onViewQuestionDetail(q);
                              }}
                              className="flex w-full items-center rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                            >
                              Xem chi tiết
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onEditQuestion(q);
                              }}
                              className="flex w-full items-center rounded-md px-3 py-2 font-medium text-blue-700 transition hover:bg-blue-50"
                            >
                              Chỉnh sửa
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onToggleQuestionStatus(q, isActive ? "Inactive" : "Active");
                              }}
                              className="flex w-full items-center rounded-md px-3 py-2 font-medium text-slate-700 transition hover:bg-slate-100"
                            >
                              {isActive ? "Ẩn câu hỏi" : "Hiển thị lại"}
                            </button>
                            <div className="my-1 border-t border-slate-200/80" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onRequestDeleteQuestion(q, stt);
                              }}
                              className="flex w-full items-center rounded-md px-3 py-2 font-semibold text-red-600 transition hover:bg-red-50"
                            >
                              Xóa câu hỏi
                            </button>
                          </div>
                        )}
                      </AdminRowActionMenu>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <AdminPagination
          page={safeScopePage}
          totalPages={scopeTotalPages}
          totalItems={scopeQuestions.length}
          itemLabel="câu hỏi"
          onPageChange={setScopePage}
        />
      </div>
    );
  }

  // =========================================================================
  // CHẾ ĐỘ CÂY PHÂN BỔ 3 CẤP: KHÓA HỌC → CHƯƠNG → BÀI HỌC
  // =========================================================================
  if (loading && !allocation) {
    return (
      <div className="divide-y divide-slate-200/75 bg-white/35 p-4 sm:p-5">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="animate-pulse py-4">
            <div className="h-4 w-64 rounded bg-slate-200/80" />
            <div className="mt-2 h-3 w-44 rounded bg-slate-200/60" />
          </div>
        ))}
      </div>
    );
  }

  const unassignedCount = allocation?.unassignedQuestions ?? 0;

  return (
    <div>
      {/* Thanh công cụ lọc nhanh cây 3 cấp */}
      <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
        <div className="w-full sm:max-w-sm sm:flex-1">
          <AdminSearchInput
            value={treeSearch}
            onChange={(e) => setTreeSearch(e.target.value)}
            onClear={() => setTreeSearch("")}
            placeholder="Tìm khóa học, chương hoặc bài học..."
            aria-label="Tìm kiếm trong cây phân bổ câu hỏi"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-slate-200/90 bg-white/80 px-3 text-xs font-medium text-slate-700 transition hover:bg-white sm:min-h-9">
            <input
              type="checkbox"
              checked={onlyMissingLessons}
              onChange={(e) => setOnlyMissingLessons(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span>Chỉ hiện bài thiếu câu hỏi (0 câu)</span>
          </label>
        </div>
      </div>

      {/* Dải nhắc câu hỏi chưa gắn bài học */}
      {unassignedCount > 0 && (
        <div className="flex flex-col gap-2 border-b border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <strong className="font-semibold">
              Có {unassignedCount.toLocaleString("vi-VN")} câu hỏi chưa phân bổ vào bài học.
            </strong>{" "}
            <span className="text-amber-800">
              Bấm xem ngay danh sách các câu chưa gắn bài học để chỉnh sửa hoặc gán vào từng bài học.
            </span>
          </div>
          <AdminButton
            type="button"
            variant="secondary"
            size="xs"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => openScopeView({ kind: "unassigned" })}
          >
            Xem {unassignedCount} câu chưa phân bổ
          </AdminButton>
        </div>
      )}

      {/* Danh sách cây phẳng 3 cấp: Khóa học → Chương → Bài học (0 lồng card) */}
      {filteredCourses.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <p className="font-heading text-sm font-semibold text-slate-900">
            {onlyMissingLessons
              ? "Tất cả các bài học phù hợp đều đã có câu hỏi!"
              : "Không tìm thấy khóa học, chương hoặc bài học phù hợp"}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {onlyMissingLessons
              ? "Bỏ chọn bộ lọc bài thiếu câu hỏi để xem toàn bộ sơ đồ phân bổ."
              : "Thử đổi từ khóa tìm kiếm hoặc tạo thêm bài học trong mục Quản lý khóa học."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200/80 bg-white/35">
          {filteredCourses.map((course, courseIdx) => {
            const courseOpen = isCourseExpanded(course.courseId, courseIdx);
            const coveragePercent =
              course.lessonCount > 0
                ? Math.round((course.coveredLessonCount / course.lessonCount) * 100)
                : 0;

            return (
              <div key={course.courseId}>
                {/* Tầng 1: Khóa học */}
                <div className="flex flex-col gap-2.5 bg-white/50 px-4 py-3.5 transition-colors hover:bg-blue-50/35 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <button
                    type="button"
                    aria-expanded={courseOpen}
                    onClick={() => toggleCourse(course.courseId, courseOpen)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    <svg
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                      className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        courseOpen ? "rotate-90 text-blue-700" : ""
                      }`}
                    >
                      <path
                        fillRule="evenodd"
                        d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-semibold text-slate-900">
                          {course.title}
                        </span>
                        <AdminBadge variant="neutral">{course.level}</AdminBadge>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                        {course.sectionCount} chương · Phủ câu hỏi{" "}
                        <strong className="text-slate-800">
                          {course.coveredLessonCount}/{course.lessonCount} bài
                        </strong>{" "}
                        ({coveragePercent}%)
                        {course.pendingDrafts > 0 && (
                          <span className="ml-2 font-medium text-amber-700">
                            · {course.pendingDrafts} nháp AI chờ duyệt
                          </span>
                        )}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 pl-6 sm:pl-0">
                    <AdminBadge
                      variant={course.activeQuestions > 0 ? "indigo" : "amber"}
                      dot
                    >
                      {course.activeQuestions} câu đang dùng
                    </AdminBadge>
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        openScopeView({
                          kind: "course",
                          courseId: course.courseId,
                          courseTitle: course.title,
                        })
                      }
                    >
                      Xem câu hỏi khóa
                    </AdminButton>
                  </div>
                </div>

                {/* Tầng 2: Các Chương học thuộc Khóa học */}
                {courseOpen && (
                  <div className="divide-y divide-slate-200/70 border-t border-slate-200/75">
                    {course.sections.length === 0 ? (
                      <div className="bg-slate-50/40 px-8 py-3 text-xs italic text-slate-500">
                        Khóa học này chưa có chương học nào.
                      </div>
                    ) : (
                      course.sections.map((section, sectionIdx) => {
                        const sectionOpen = isSectionExpanded(
                          section.sectionId,
                          courseIdx,
                          sectionIdx,
                        );

                        return (
                          <div key={section.sectionId}>
                            <div className="flex flex-col gap-2 bg-slate-50/55 py-3 pr-4 pl-6 transition-colors hover:bg-blue-50/30 sm:flex-row sm:items-center sm:justify-between sm:pr-5 sm:pl-10">
                              <button
                                type="button"
                                aria-expanded={sectionOpen}
                                onClick={() => toggleSection(section.sectionId, sectionOpen)}
                                className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                              >
                                <svg
                                  viewBox="0 0 20 20"
                                  fill="currentColor"
                                  aria-hidden="true"
                                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                                    sectionOpen ? "rotate-90 text-blue-700" : ""
                                  }`}
                                >
                                  <path
                                    fillRule="evenodd"
                                    d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                                    clipRule="evenodd"
                                  />
                                </svg>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-800">
                                    {formatSectionTitle(section.sortOrder, section.title)}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                                    {section.coveredLessonCount}/{section.lessonCount} bài có câu
                                    hỏi · Tổng {section.totalQuestions} câu
                                    {section.pendingDrafts > 0 && (
                                      <span className="ml-1.5 font-medium text-amber-700">
                                        · {section.pendingDrafts} nháp AI
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </button>

                              <div className="flex flex-wrap items-center gap-2 pl-5 sm:pl-0">
                                <AdminBadge
                                  variant={section.activeQuestions > 0 ? "emerald" : "amber"}
                                >
                                  {section.activeQuestions} câu
                                </AdminBadge>
                                <AdminButton
                                  type="button"
                                  variant="secondary"
                                  size="xs"
                                  onClick={() =>
                                    openScopeView({
                                      kind: "section",
                                      courseId: course.courseId,
                                      courseTitle: course.title,
                                      sectionId: section.sectionId,
                                      sectionTitle: formatSectionTitle(
                                        section.sortOrder,
                                        section.title,
                                      ),
                                    })
                                  }
                                >
                                  Xem câu hỏi chương
                                </AdminButton>
                              </div>
                            </div>

                            {/* Tầng 3: Các Bài học thuộc Chương */}
                            {sectionOpen && (
                              <div className="divide-y divide-slate-200/60 border-t border-slate-200/60 bg-white/30">
                                {section.lessons.length === 0 ? (
                                  <div className="py-2.5 pr-4 pl-12 text-xs italic text-slate-500 sm:pl-16">
                                    Chương này chưa có bài học nào.
                                  </div>
                                ) : (
                                  section.lessons.map((lesson) => {
                                    const isMissing = lesson.activeQuestions === 0;
                                    return (
                                      <div
                                        key={lesson.lessonId}
                                        className="flex flex-col gap-2 py-2.5 pr-4 pl-9 transition-colors hover:bg-blue-50/35 sm:flex-row sm:items-center sm:justify-between sm:pr-5 sm:pl-16"
                                      >
                                        <div className="min-w-0 flex-1 border-l-2 border-blue-700/20 pl-3">
                                          <p className="text-xs font-medium text-slate-900">
                                            {formatLessonTitle(lesson.sortOrder, lesson.title)}
                                          </p>
                                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                                            <span>
                                              Thủ công: <strong>{lesson.manualQuestions}</strong>
                                            </span>
                                            <span>·</span>
                                            <span>
                                              AI duyệt: <strong>{lesson.aiQuestions}</strong>
                                            </span>
                                            {lesson.pendingDrafts > 0 && (
                                              <>
                                                <span>·</span>
                                                <span className="font-medium text-amber-700">
                                                  {lesson.pendingDrafts} nháp chờ duyệt
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 pl-3 sm:pl-0">
                                          <AdminBadge
                                            variant={isMissing ? "amber" : "emerald"}
                                            dot
                                          >
                                            {isMissing
                                              ? "0 câu hỏi"
                                              : `${lesson.activeQuestions} câu`}
                                          </AdminBadge>
                                          <AdminButton
                                            type="button"
                                            variant="secondary"
                                            size="xs"
                                            onClick={() =>
                                              openScopeView({
                                                kind: "lesson",
                                                courseId: course.courseId,
                                                courseTitle: course.title,
                                                sectionId: section.sectionId,
                                                sectionTitle: formatSectionTitle(
                                                  section.sortOrder,
                                                  section.title,
                                                ),
                                                lessonId: lesson.lessonId,
                                                lessonTitle: formatLessonTitle(
                                                  lesson.sortOrder,
                                                  lesson.title,
                                                ),
                                              })
                                            }
                                          >
                                            Xem câu hỏi
                                          </AdminButton>
                                          <AdminButton
                                            type="button"
                                            variant="secondary"
                                            size="xs"
                                            onClick={() =>
                                              onQuickAiForLesson(
                                                course.courseId,
                                                section.sectionId,
                                                lesson.lessonId,
                                              )
                                            }
                                          >
                                            Sinh AI
                                          </AdminButton>
                                          <AdminButton
                                            type="button"
                                            variant="primary"
                                            size="xs"
                                            onClick={() =>
                                              onQuickCreateForLesson(
                                                course.courseId,
                                                section.sectionId,
                                                lesson.lessonId,
                                              )
                                            }
                                          >
                                            + Thêm câu
                                          </AdminButton>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
