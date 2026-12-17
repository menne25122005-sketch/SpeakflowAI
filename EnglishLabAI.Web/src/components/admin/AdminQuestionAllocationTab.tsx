"use client";

import { useMemo, useState } from "react";
import { AdminBadge, AdminButton, AdminSearchInput } from "@/components/admin";
import type { AdminQuestionAllocationResponse } from "@/types";

interface AdminQuestionAllocationTabProps {
  allocation: AdminQuestionAllocationResponse | null;
  loading: boolean;
  onFilterByScope: (scope: {
    courseId?: string;
    sectionId?: string;
    lessonId?: string;
    unassignedOnly?: boolean;
  }) => void;
  onQuickCreateForLesson: (courseId: number, sectionId: number, lessonId: number) => void;
  onQuickAiForLesson: (courseId: number, sectionId: number, lessonId: number) => void;
}

export function AdminQuestionAllocationTab({
  allocation,
  loading,
  onFilterByScope,
  onQuickCreateForLesson,
  onQuickAiForLesson,
}: AdminQuestionAllocationTabProps) {
  const [treeSearch, setTreeSearch] = useState("");
  const [onlyMissingLessons, setOnlyMissingLessons] = useState(false);
  const [expandedCourses, setExpandedCourses] = useState<Record<number, boolean>>({});
  const [expandedSections, setExpandedSections] = useState<Record<number, boolean>>({});

  const normalizedQuery = treeSearch.trim().toLowerCase();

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

  function isCourseExpanded(courseId: number, idx: number): boolean {
    if (normalizedQuery || onlyMissingLessons) return true;
    if (courseId in expandedCourses) return expandedCourses[courseId];
    return idx === 0;
  }

  function isSectionExpanded(sectionId: number, courseIdx: number, sectionIdx: number): boolean {
    if (normalizedQuery || onlyMissingLessons) return true;
    if (sectionId in expandedSections) return expandedSections[sectionId];
    return courseIdx === 0 && sectionIdx === 0;
  }

  function toggleCourse(courseId: number, currentOpen: boolean) {
    setExpandedCourses((prev) => ({ ...prev, [courseId]: !currentOpen }));
  }

  function toggleSection(sectionId: number, currentOpen: boolean) {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !currentOpen }));
  }

  function handleExpandAll() {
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
  }

  function handleCollapseAll() {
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
  }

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

          <AdminButton type="button" variant="secondary" size="sm" onClick={handleCollapseAll}>
            Thu gọn
          </AdminButton>
          <AdminButton type="button" variant="secondary" size="sm" onClick={handleExpandAll}>
            Mở rộng hết
          </AdminButton>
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
              Bạn có thể lọc nhóm này ở tab Ngân hàng chính thức và chọn phân bổ hàng loạt vào từng
              bài học (hệ thống tự suy ra Chương và Khóa học).
            </span>
          </div>
          <AdminButton
            type="button"
            variant="secondary"
            size="xs"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => onFilterByScope({ unassignedOnly: true })}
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
                      onClick={() => onFilterByScope({ courseId: String(course.courseId) })}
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
                                    Chương {section.sortOrder}: {section.title}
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
                                    onFilterByScope({
                                      courseId: String(course.courseId),
                                      sectionId: String(section.sectionId),
                                    })
                                  }
                                >
                                  Lọc chương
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
                                            Bài {lesson.sortOrder}: {lesson.title}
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
                                              onFilterByScope({
                                                courseId: String(course.courseId),
                                                sectionId: String(section.sectionId),
                                                lessonId: String(lesson.lessonId),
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
