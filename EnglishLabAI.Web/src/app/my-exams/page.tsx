"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AppSelect } from "@/components/ui/AppSelect";
import { useAuth } from "@/hooks/useAuth";
import {
  formatAttemptsSummary,
  getAssessmentTypeMeta,
  getSessionStateMeta,
} from "@/lib/examSession";
import {
  formatScoreValue,
  formatThresholdRuleSummary,
  getFormattedEvaluationScore,
  getGradeBadgeClassName,
  getShortGradeBadgeLabel,
} from "@/lib/evaluation";
import { formatDateTime, parseApiError } from "@/lib/format";
import { ApiError, quizService } from "@/services";
import type {
  PracticeTopic,
  StudentCourseAttemptHistoryItemResponse,
  StudentCourseExamHubResponse,
  StudentExamCourseItemResponse,
  StudentExamSessionItemResponse,
} from "@/types";

type HubTabKey = "official" | "practice" | "history";

const PRACTICE_COUNTS = [5, 10, 15] as const;

function hasActiveLocalDraft(userId: number | undefined, quizId: number): boolean {
  if (!userId || typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(`englishlab_quiz_draft_${userId}_${quizId}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { endsAt?: string | null };
    if (parsed.endsAt && new Date(parsed.endsAt).getTime() <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function formatOpenCountdown(openAtIso: string | null, nowMs: number): string {
  if (!openAtIso) return "Sắp mở";
  const targetMs = new Date(openAtIso).getTime();
  if (Number.isNaN(targetMs)) return "Sắp mở";
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec === 0) return "Đã tới giờ mở — hãy làm mới trang";

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;

  if (days > 0) {
    return `Mở sau ${days} ngày ${hours} giờ`;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Mở sau ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

function MyExamsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const courseIdParam = searchParams.get("courseId");
  const initialCourseIdFromUrl = courseIdParam ? Number(courseIdParam) : null;

  const [courses, setCourses] = useState<StudentExamCourseItemResponse[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(
    initialCourseIdFromUrl && !Number.isNaN(initialCourseIdFromUrl)
      ? initialCourseIdFromUrl
      : null,
  );

  const [hub, setHub] = useState<StudentCourseExamHubResponse | null>(null);
  const [loadingHub, setLoadingHub] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  // Active Tab
  const [activeTab, setActiveTab] = useState<HubTabKey>("official");

  // Practice Builder Controls
  const [selectedTopic, setSelectedTopic] = useState<PracticeTopic>("All");
  const [topicCount, setTopicCount] = useState<number>(10);
  const [wrongCount, setWrongCount] = useState<number>(10);

  // Tab 3 History state
  const [historyItems, setHistoryItems] = useState<StudentCourseAttemptHistoryItemResponse[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyQuizFilter, setHistoryQuizFilter] = useState("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState("");

  // Live clock for Upcoming countdowns (ticks every second when upcoming sessions exist)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 1. Load enrolled active courses
  useEffect(() => {
    let cancelled = false;

    void quizService
      .getStudentExamCourses()
      .then((list) => {
        if (cancelled) return;
        setCourses(list);
        if (list.length > 0) {
          setSelectedCourseId((prev) => {
            if (prev && list.some((c) => c.courseId === prev)) return prev;
            return list[0].courseId;
          });
        } else {
          setSelectedCourseId(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(parseApiError(err, "Không thể tải danh sách khóa học của bạn.").message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCourses(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Load Hub for selectedCourseId
  useEffect(() => {
    if (!selectedCourseId) return;
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        setLoadingHub(true);
        setError(null);
        setForbidden(false);
      }
    });

    void quizService
      .getStudentCourseExamHub(selectedCourseId)
      .then((data) => {
        if (cancelled) return;
        setHub(data);
        setHistoryQuizFilter("");
        setHistoryStatusFilter("");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setForbidden(true);
        }
        setHub(null);
        setError(parseApiError(err, "Không thể tải dữ liệu thi & ôn luyện của khóa học.").message);
      })
      .finally(() => {
        if (!cancelled) setLoadingHub(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCourseId]);

  // 3. Load History whenever selectedCourseId or filters change
  useEffect(() => {
    if (!selectedCourseId) return;
    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) setLoadingHistory(true);
    });

    void quizService
      .getStudentCourseAttempts(selectedCourseId, {
        quizId: historyQuizFilter ? Number(historyQuizFilter) : undefined,
        status: historyStatusFilter || undefined,
      })
      .then((list) => {
        if (!cancelled) setHistoryItems(list);
      })
      .catch(() => {
        if (!cancelled) setHistoryItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCourseId, historyQuizFilter, historyStatusFilter]);

  const upcomingSessions = useMemo(
    () => (hub?.officialSessions ?? []).filter((s) => s.sessionState === "Upcoming"),
    [hub?.officialSessions],
  );

  useEffect(() => {
    if (upcomingSessions.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [upcomingSessions.length]);

  const openSessions = useMemo(
    () =>
      (hub?.officialSessions ?? []).filter((s) => s.sessionState === "Open" && s.canStart),
    [hub?.officialSessions],
  );

  const closedOrExhaustedSessions = useMemo(
    () =>
      (hub?.officialSessions ?? []).filter(
        (s) => s.sessionState === "Closed" || (s.sessionState === "Open" && !s.canStart),
      ),
    [hub?.officialSessions],
  );

  const allCourseQuizzesForHistoryFilter = useMemo(() => {
    if (!hub) return [];
    return [...hub.officialSessions, ...hub.practiceQuizzes];
  }, [hub]);

  function handleSelectCourse(courseId: number) {
    setSelectedCourseId(courseId);
    router.replace(`/my-exams?courseId=${courseId}`);
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.nativeEvent.isComposing) return;
    const keys: HubTabKey[] = ["official", "practice", "history"];
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(keys[(idx + 1) % keys.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(keys[(idx - 1 + keys.length) % keys.length]);
    }
  }

  function handleStartTopicPractice() {
    if (!hub) return;
    router.push(
      `/my-exams/practice?courseId=${hub.courseId}&mode=Topic&topic=${selectedTopic}&count=${topicCount}`,
    );
  }

  function handleStartWrongQuestionsPractice() {
    if (!hub || hub.summary.unresolvedWrongQuestionCount <= 0) return;
    router.push(
      `/my-exams/practice?courseId=${hub.courseId}&mode=WrongQuestions&count=${wrongCount}`,
    );
  }

  const topicChoices = useMemo<Array<{ key: PracticeTopic; label: string; count: number }>>(
    () => [
      { key: "All", label: "Tổng hợp", count: hub?.topicAvailability.allCount ?? 0 },
      { key: "Vocabulary", label: "Từ vựng", count: hub?.topicAvailability.vocabularyCount ?? 0 },
      { key: "Grammar", label: "Ngữ pháp", count: hub?.topicAvailability.grammarCount ?? 0 },
      { key: "Reading", label: "Đọc hiểu", count: hub?.topicAvailability.readingCount ?? 0 },
    ],
    [hub?.topicAvailability],
  );

  const selectedTopicAvailable =
    topicChoices.find((t) => t.key === selectedTopic)?.count ?? 0;

  if (loadingCourses) {
    return (
      <div className="space-y-4">
        <div className="liquid-glass h-20 animate-pulse rounded-lg" />
        <div className="liquid-glass h-28 animate-pulse rounded-lg" />
        <div className="liquid-glass h-64 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (courses.length === 0) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
            Trung tâm Thi &amp; Ôn luyện
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tham gia các đợt đánh giá chính thức và ôn luyện câu hỏi thông minh theo từng khóa học.
          </p>
        </div>

        <section className="liquid-glass rounded-lg px-6 py-14 text-center">
          <h2 className="font-heading text-lg font-semibold text-slate-900">
            Bạn chưa đăng ký khóa học nào đang hoạt động
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Đăng ký khóa học trên English Lab AI để mở khóa các đợt đánh giá định kỳ, ôn luyện theo chủ đề và phân tích lỗi sai cùng AI.
          </p>
          <div className="mt-5">
            <Link
              href="/courses"
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              Khám phá danh mục khóa học
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const tabs: Array<{ key: HubTabKey; label: string; count?: number }> = [
    {
      key: "official",
      label: "Đợt thi & Đánh giá chính thức",
      count: hub?.officialSessions.length ?? 0,
    },
    {
      key: "practice",
      label: "Ôn luyện cho khóa học",
      count: (hub?.practiceQuizzes.length ?? 0) + (hub?.topicAvailability.allCount ? 1 : 0),
    },
    {
      key: "history",
      label: "Lịch sử thi & Tiến bộ",
      count: hub?.summary.totalSubmittedAttempts ?? 0,
    },
  ];

  const renderOfficialSessionRow = (
    session: StudentExamSessionItemResponse,
    group: "open" | "upcoming" | "closed",
  ) => {
    const typeMeta = getAssessmentTypeMeta(session.assessmentType);
    const stateMeta = getSessionStateMeta(session.sessionState);
    const hasDraft = group === "open" && hasActiveLocalDraft(user?.userId, session.quizId);

    return (
      <div
        key={session.quizId}
        className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${typeMeta.studentClassName}`}
            >
              {typeMeta.label}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${stateMeta.studentClassName}`}
            >
              {stateMeta.label}
            </span>
            {session.sectionTitle ? (
              <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                Chương: {session.sectionTitle}
              </span>
            ) : (session.sourceSectionIds?.length ?? 0) > 0 ? (
              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                Tổng hợp {session.sourceSectionIds!.length} chương
              </span>
            ) : null}
            {session.isRequiredForCertificate && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800">
                Bắt buộc xét chứng chỉ
              </span>
            )}
            {session.isPassed ? (
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-emerald-800">
                ĐẠT ({session.bestScorePercent}%)
              </span>
            ) : session.attemptsUsed > 0 ? (
              <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-red-700">
                CHƯA ĐẠT ({session.bestScorePercent}%)
              </span>
            ) : null}
            {hasDraft && (
              <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-900">
                Đang có bài làm dở
              </span>
            )}
          </div>

          <h3 className="font-heading text-base font-semibold text-slate-900">
            {session.title}
          </h3>

          {session.description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
              {session.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              <strong className="text-slate-900">{session.questionCount}</strong> câu hỏi
            </span>
            <span>·</span>
            <span>
              {session.durationMinutes ? `${session.durationMinutes} phút` : "Không giới hạn"}
            </span>
            <span>·</span>
            <span>Điểm đạt ≥ {session.passScore}%</span>
            <span>·</span>
            <span>{formatAttemptsSummary(session.attemptsUsed, session.maxAttempts)}</span>
          </div>

          {(session.openAt || session.closeAt) && (
            <p className="text-xs text-slate-600 tabular-nums">
              Lịch thi: <strong className="font-medium text-slate-800">{session.openAt ? formatDateTime(session.openAt) : "Mở ngay"}</strong>
              {" → "}
              <strong className="font-medium text-slate-800">{session.closeAt ? formatDateTime(session.closeAt) : "Không giới hạn"}</strong>
              {group === "upcoming" && session.openAt && (
                <span className="ml-2 font-semibold text-amber-800">
                  ({formatOpenCountdown(session.openAt, nowMs)})
                </span>
              )}
            </p>
          )}

          {group === "closed" && session.blockReason && (
            <p className="text-xs font-medium text-slate-600">{session.blockReason}</p>
          )}
        </div>

        {/* Actions: Secondary left -> Primary rightmost */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
          {session.latestAttemptId && (
            <Link
              href={`/learn/${session.courseId}/quiz/${session.quizId}?attemptId=${session.latestAttemptId}`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-xs font-semibold text-slate-800 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Xem lại bài làm
            </Link>
          )}

          {group === "open" ? (
            <Link
              href={`/learn/${session.courseId}/quiz/${session.quizId}`}
              className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-5 text-xs font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
            >
              {hasDraft ? "Tiếp tục làm bài" : "Vào thi ngay"}
            </Link>
          ) : group === "upcoming" ? (
            <button
              type="button"
              disabled
              className="inline-flex h-10 cursor-not-allowed items-center justify-center rounded-md bg-slate-200 px-4 text-xs font-semibold text-slate-500"
            >
              Chưa tới giờ mở
            </button>
          ) : !session.latestAttemptId ? (
            <Link
              href={`/learn/${session.courseId}/quiz/${session.quizId}`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-xs font-semibold text-slate-700 transition hover:bg-white"
            >
              Xem thông tin đợt
            </Link>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-bold text-slate-900 sm:text-[28px]">
            Thi &amp; Ôn luyện
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Theo dõi các đợt đánh giá theo lịch, luyện tập chủ đề thông minh và ôn lại câu từng làm sai theo từng khóa học.
          </p>
        </div>

        {hub && (
          <Link
            href={`/learn/${hub.courseId}`}
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-4 text-sm font-medium text-slate-800 transition hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Vào phòng học khóa này
          </Link>
        )}
      </div>

      {/* Course Switcher Bar (Pill selector synced with ?courseId=) */}
      <section aria-label="Chọn khóa học đang theo học" className="liquid-glass rounded-lg p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <span className="shrink-0 text-xs font-semibold text-slate-600">
            Khóa học đang chọn ({courses.length}):
          </span>

          <div className="flex flex-1 flex-wrap items-center gap-2">
            {courses.map((c) => {
              const active = c.courseId === selectedCourseId;
              return (
                <button
                  key={c.courseId}
                  type="button"
                  onClick={() => handleSelectCourse(c.courseId)}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md border px-3.5 py-1.5 text-left text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    active
                      ? "border-blue-700 bg-blue-700 text-white"
                      : "border-slate-200 bg-white/80 text-slate-800 hover:border-blue-700/40 hover:bg-white"
                  }`}
                >
                  <span className="max-w-[220px] truncate">{c.courseTitle}</span>
                  {c.openExamCount > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {c.openExamCount} mở
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {error && (
        <AlertMessage
          variant={forbidden ? "warning" : "error"}
          message={error}
          onClose={() => setError(null)}
        />
      )}

      {loadingHub || !hub ? (
        <div className="space-y-4">
          <div className="liquid-glass h-24 animate-pulse rounded-lg" />
          <div className="liquid-glass h-64 animate-pulse rounded-lg" />
        </div>
      ) : (
        <>
          {/* 4-Column Flat KPI Strip */}
          <section className="liquid-glass grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-lg lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-600">Đợt đang mở thi</p>
              <p className="mt-1 font-heading text-[26px] font-bold text-blue-700 tabular-nums">
                {hub.summary.openSessionsCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {upcomingSessions.length} đợt sắp diễn ra
              </p>
            </div>
            <div className="border-l border-slate-200/80 px-5 py-4 lg:border-l-0">
              <p className="text-xs font-medium text-slate-600">Đợt bắt buộc đã đạt</p>
              <p className="mt-1 font-heading text-[26px] font-bold text-emerald-600 tabular-nums">
                {hub.summary.requiredPassedCount} / {hub.summary.requiredTotalCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">Điều kiện xét chứng chỉ</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-600">Điểm trung bình các đợt</p>
              <p className="mt-1 font-heading text-[26px] font-bold text-slate-900 tabular-nums">
                {hub.summary.averageBestScorePercent !== null
                  ? `${hub.summary.averageBestScorePercent}%`
                  : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {hub.summary.totalSubmittedAttempts} lượt đã nộp
              </p>
            </div>
            <div className="border-l border-slate-200/80 px-5 py-4 lg:border-l-0">
              <p className="text-xs font-medium text-slate-600">Câu sai cần ôn lại</p>
              <p
                className={`mt-1 font-heading text-[26px] font-bold tabular-nums ${
                  hub.summary.unresolvedWrongQuestionCount > 0 ? "text-amber-700" : "text-emerald-600"
                }`}
              >
                {hub.summary.unresolvedWrongQuestionCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {hub.summary.unresolvedWrongQuestionCount > 0
                  ? "Chuyển tab Ôn luyện để làm lại"
                  : "Chưa có câu sai tồn đọng"}
              </p>
            </div>
          </section>

          {/* Academic Evaluation & Graduation Standing (Flat 4-Column Strip — 0 Nested Cards) */}
          {hub.evaluation && (
            <section
              aria-label="Đánh giá quá trình học tập và xếp loại tốt nghiệp"
              className="liquid-glass overflow-hidden rounded-lg"
            >
              <div className="flex flex-col gap-2 border-b border-slate-200/75 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div>
                  <h2 className="font-heading text-sm font-semibold text-slate-900 sm:text-base">
                    Đánh giá quá trình học tập &amp; Xếp loại tốt nghiệp
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                    {formatThresholdRuleSummary(hub.evaluation)}
                  </p>
                </div>
                <span
                  className={`inline-flex self-start rounded border px-2.5 py-1 text-xs font-semibold sm:self-center ${getGradeBadgeClassName(
                    hub.evaluation.gradeLetter,
                    hub.evaluation.isGraduated,
                  )}`}
                >
                  {hub.evaluation.isGraduated
                    ? `Đã tốt nghiệp · ${hub.evaluation.gradeDisplay}`
                    : `${hub.evaluation.graduationStatusLabel} · ${getShortGradeBadgeLabel(hub.evaluation)}`}
                </span>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200/75 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                <div className="px-4 py-3.5 sm:px-5">
                  <p className="text-xs font-medium text-slate-600">
                    Điểm tổng kết ({hub.evaluation.gradingScaleLabel})
                  </p>
                  <p className="mt-1 font-heading text-2xl font-bold text-blue-700 tabular-nums">
                    {getFormattedEvaluationScore(hub.evaluation)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {hub.evaluation.isGraduated
                      ? "Đủ điều kiện tốt nghiệp & cấp chứng chỉ"
                      : "Điểm tạm tính theo tiến độ hiện tại"}
                  </p>
                </div>

                <div className="px-4 py-3.5 sm:px-5">
                  <p className="text-xs font-medium text-slate-600 tabular-nums">
                    Tiến độ bài học ({hub.evaluation.effectiveProgressWeight}%)
                  </p>
                  <p className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                    {formatScoreValue(hub.evaluation.lessonProgressPercent)}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                    {hub.evaluation.completedLessons}/{hub.evaluation.totalLessons} bài (yêu cầu ≥{" "}
                    {hub.evaluation.minCompletionPercent}%)
                  </p>
                </div>

                <div className="px-4 py-3.5 sm:px-5">
                  <p className="text-xs font-medium text-slate-600 tabular-nums">
                    Thi quá trình ({hub.evaluation.effectiveProcessWeight}%)
                  </p>
                  <p className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                    {hub.evaluation.processExamCount > 0
                      ? `${formatScoreValue(hub.evaluation.processExamAverageScore)}/100`
                      : "Không có"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                    {hub.evaluation.processExamCount > 0
                      ? `Đã thi ${hub.evaluation.processExamCompletedCount}/${hub.evaluation.processExamCount} đợt`
                      : "Trọng số tự quy đổi sang phần còn lại"}
                  </p>
                </div>

                <div className="px-4 py-3.5 sm:px-5">
                  <p className="text-xs font-medium text-slate-600 tabular-nums">
                    Thi cuối khóa ({hub.evaluation.effectiveFinalWeight}%)
                  </p>
                  <p className="mt-1 font-heading text-xl font-bold text-slate-900 tabular-nums">
                    {hub.evaluation.finalExamCount > 0
                      ? `${formatScoreValue(hub.evaluation.finalExamScore)}/100`
                      : "Không có"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                    {hub.evaluation.finalExamCount > 0
                      ? `Đã thi ${hub.evaluation.finalExamCompletedCount}/${hub.evaluation.finalExamCount} đợt`
                      : "Trọng số tự quy đổi sang phần còn lại"}
                  </p>
                </div>
              </div>

              {!hub.evaluation.isGraduated && hub.evaluation.missingRequirements.length > 0 && (
                <div className="border-t border-slate-200/75 bg-amber-50/60 px-4 py-3 text-xs text-amber-900 sm:px-5">
                  <p className="font-semibold">Điều kiện còn thiếu để xét tốt nghiệp:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {hub.evaluation.missingRequirements.map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* 3-Tab Switcher */}
          <div
            role="tablist"
            aria-label="Phân mục Thi và Ôn luyện"
            className="flex flex-wrap gap-1.5"
          >
            {tabs.map((tab, idx) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:text-sm ${
                    active
                      ? "bg-blue-700 text-white"
                      : "liquid-glass text-slate-700 hover:bg-white/80"
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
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

          {/* =================================================================
              TAB 1: ĐỢT THI & ĐÁNH GIÁ CHÍNH THỨC
          ================================================================== */}
          {activeTab === "official" && (
            <div className="space-y-5">
              {hub.officialSessions.length === 0 ? (
                <section className="liquid-glass rounded-lg px-6 py-12 text-center">
                  <h2 className="font-heading text-base font-semibold text-slate-900">
                    Khóa học này chưa có đợt thi chính thức nào được xuất bản
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Bạn có thể chuyển sang tab <strong>Ôn luyện cho khóa học</strong> để luyện theo chủ đề hoặc làm bộ đề luyện tập ngay bây giờ.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("practice")}
                    className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800"
                  >
                    Chuyển sang Ôn luyện ngay
                  </button>
                </section>
              ) : (
                <>
                  {/* Nhóm 1: Đang mở thi */}
                  {openSessions.length > 0 && (
                    <section className="liquid-glass overflow-hidden rounded-lg">
                      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
                        <h2 className="font-heading text-base font-semibold text-slate-900">
                          Đang mở thi ({openSessions.length})
                        </h2>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          Có thể vào thi ngay
                        </span>
                      </div>
                      <div className="divide-y divide-slate-200/80">
                        {openSessions.map((s) => renderOfficialSessionRow(s, "open"))}
                      </div>
                    </section>
                  )}

                  {/* Nhóm 2: Sắp diễn ra */}
                  {upcomingSessions.length > 0 && (
                    <section className="liquid-glass overflow-hidden rounded-lg">
                      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
                        <h2 className="font-heading text-base font-semibold text-slate-900">
                          Sắp diễn ra ({upcomingSessions.length})
                        </h2>
                        <span className="text-xs font-medium text-amber-800">
                          Mở tự động đúng giờ quy định
                        </span>
                      </div>
                      <div className="divide-y divide-slate-200/80">
                        {upcomingSessions.map((s) => renderOfficialSessionRow(s, "upcoming"))}
                      </div>
                    </section>
                  )}

                  {/* Nhóm 3: Đã kết thúc / Hết lượt */}
                  {closedOrExhaustedSessions.length > 0 && (
                    <section className="liquid-glass overflow-hidden rounded-lg">
                      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
                        <h2 className="font-heading text-base font-semibold text-slate-900">
                          Đã kết thúc / Hết lượt ({closedOrExhaustedSessions.length})
                        </h2>
                      </div>
                      <div className="divide-y divide-slate-200/80">
                        {closedOrExhaustedSessions.map((s) => renderOfficialSessionRow(s, "closed"))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* =================================================================
              TAB 2: ÔN LUYỆN CHO KHÓA HỌC
          ================================================================== */}
          {activeTab === "practice" && (
            <div className="space-y-5">
              {/* Khu vực A: 2 Panel tự tạo phiên ôn luyện thông minh */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Panel 1: Luyện theo chủ đề */}
                <section className="liquid-glass flex flex-col justify-between rounded-lg p-5 sm:p-6">
                  <div className="space-y-4">
                    <div>
                      <span className="inline-flex rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-blue-700">
                        ÔN LUYỆN TỰ DO
                      </span>
                      <h2 className="mt-1.5 font-heading text-lg font-semibold text-slate-900">
                        Luyện theo chủ đề
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Hệ thống rút ngẫu nhiên câu hỏi đã duyệt thuộc khóa học để bạn luyện nhanh không làm ảnh hưởng kết quả thi chính thức.
                      </p>
                    </div>

                    {/* Chọn chủ đề */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-700">Chọn chủ đề:</p>
                      <div className="grid grid-cols-2 gap-2">
                        {topicChoices.map((t) => {
                          const active = selectedTopic === t.key;
                          return (
                            <button
                              key={t.key}
                              type="button"
                              onClick={() => setSelectedTopic(t.key)}
                              className={`flex h-10 items-center justify-between rounded-md border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                active
                                  ? "border-blue-700 bg-blue-50 text-blue-800"
                                  : "border-slate-200 bg-white/80 text-slate-700 hover:border-blue-400"
                              }`}
                            >
                              <span>{t.label}</span>
                              <span className="text-[11px] opacity-80 tabular-nums">{t.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Chọn số câu */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-700">Số lượng câu hỏi:</p>
                      <div className="flex flex-wrap gap-2">
                        {PRACTICE_COUNTS.map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setTopicCount(cnt)}
                            className={`inline-flex h-10 min-w-[76px] items-center justify-center rounded-md border px-3 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                              topicCount === cnt
                                ? "border-blue-700 bg-blue-700 text-white"
                                : "border-slate-200 bg-white/80 text-slate-700 hover:border-blue-400"
                            }`}
                          >
                            {cnt} câu
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-slate-200/75 pt-4">
                    <button
                      type="button"
                      disabled={selectedTopicAvailable === 0}
                      onClick={handleStartTopicPractice}
                      className="inline-flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                    >
                      {selectedTopicAvailable === 0
                        ? "Chưa có câu hỏi đã duyệt cho chủ đề này"
                        : "Bắt đầu ôn luyện"}
                    </button>
                  </div>
                </section>

                {/* Panel 2: Ôn lại câu từng làm sai */}
                <section className="liquid-glass flex flex-col justify-between rounded-lg p-5 sm:p-6">
                  <div className="space-y-4">
                    <div>
                      <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-amber-800">
                        CÁ NHÂN HÓA LỖI SAI
                      </span>
                      <h2 className="mt-1.5 font-heading text-lg font-semibold text-slate-900">
                        Ôn lại câu từng làm sai
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Tự động gom các câu bạn từng trả lời sai trong các đợt thi của khóa học này để tập trung khắc phục lỗ hổng kiến thức.
                      </p>
                    </div>

                    <div className="border-l-2 border-amber-700 bg-amber-50/75 py-3 pl-4 pr-3">
                      <p className="text-xs font-medium text-amber-900">
                        Câu sai tồn đọng hiện tại trong khóa:
                      </p>
                      <p className="mt-1 font-heading text-2xl font-bold text-slate-900 tabular-nums">
                        {hub.summary.unresolvedWrongQuestionCount} câu hỏi
                      </p>
                      {hub.summary.unresolvedWrongQuestionCount === 0 && (
                        <p className="mt-1 text-xs font-semibold text-emerald-700">
                          Tuyệt vời, bạn chưa có câu sai tồn đọng!
                        </p>
                      )}
                    </div>

                    {hub.summary.unresolvedWrongQuestionCount > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-700">Số lượng câu muốn ôn:</p>
                        <div className="flex flex-wrap gap-2">
                          {PRACTICE_COUNTS.map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => setWrongCount(cnt)}
                              className={`inline-flex h-10 min-w-[76px] items-center justify-center rounded-md border px-3 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                                wrongCount === cnt
                                  ? "border-blue-700 bg-blue-700 text-white"
                                  : "border-slate-200 bg-white/80 text-slate-700 hover:border-blue-400"
                              }`}
                            >
                              Tối đa {cnt} câu
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 border-t border-slate-200/75 pt-4">
                    <button
                      type="button"
                      disabled={hub.summary.unresolvedWrongQuestionCount === 0}
                      onClick={handleStartWrongQuestionsPractice}
                      className="inline-flex h-11 w-full items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                    >
                      {hub.summary.unresolvedWrongQuestionCount === 0
                        ? "Không có câu sai cần ôn lại"
                        : "Ôn ngay các câu sai"}
                    </button>
                  </div>
                </section>
              </div>

              {/* Khu vực B: Bộ đề ôn luyện (Practice) của khóa học */}
              <section className="liquid-glass overflow-hidden rounded-lg">
                <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
                  <div>
                    <h2 className="font-heading text-base font-semibold text-slate-900">
                      Bộ đề ôn luyện của khóa ({hub.practiceQuizzes.length})
                    </h2>
                    <p className="text-xs text-slate-600">
                      Các bộ đề thi thử / luyện tập do giảng viên biên soạn, không giới hạn số lượt làm lại.
                    </p>
                  </div>
                </div>

                {hub.practiceQuizzes.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-slate-600">
                    Khóa học chưa có bộ đề luyện tập riêng. Hãy dùng tính năng <strong>Luyện theo chủ đề</strong> ở phía trên để ôn tập ngay.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/80">
                    {hub.practiceQuizzes.map((pq) => (
                      <div
                        key={pq.quizId}
                        className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-700">
                              Thi thử / Luyện tập
                            </span>
                            {pq.isPassed && (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-emerald-800">
                                ĐÃ ĐẠT ({pq.bestScorePercent}%)
                              </span>
                            )}
                          </div>
                          <h3 className="font-heading text-sm font-semibold text-slate-900 sm:text-base">
                            {pq.title}
                          </h3>
                          <p className="text-xs text-slate-600 tabular-nums">
                            {pq.questionCount} câu hỏi ·{" "}
                            {pq.durationMinutes ? `${pq.durationMinutes} phút` : "Không giới hạn"} ·
                            Điểm đạt ≥ {pq.passScore}% · Không giới hạn lượt
                            {pq.bestScorePercent !== null && (
                              <>
                                {" · "}Cao nhất:{" "}
                                <strong className="text-blue-700">{pq.bestScorePercent}%</strong> (
                                {pq.attemptsUsed} lượt)
                              </>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {pq.latestAttemptId && (
                            <Link
                              href={`/learn/${pq.courseId}/quiz/${pq.quizId}?attemptId=${pq.latestAttemptId}`}
                              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-white"
                            >
                              Xem kết quả
                            </Link>
                          )}
                          <Link
                            href={`/learn/${pq.courseId}/quiz/${pq.quizId}`}
                            className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800"
                          >
                            Làm bài ôn luyện
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =================================================================
              TAB 3: LỊCH SỬ THI & TIẾN BỘ
          ================================================================== */}
          {activeTab === "history" && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="liquid-glass grid grid-cols-1 gap-3 rounded-lg p-4 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <AppSelect
                    aria-label="Lọc theo đợt thi"
                    value={historyQuizFilter}
                    onChange={(e) => setHistoryQuizFilter(e.target.value)}
                  >
                    <option value="">Tất cả đợt thi / bài kiểm tra</option>
                    {allCourseQuizzesForHistoryFilter.map((q) => (
                      <option key={q.quizId} value={q.quizId}>
                        {q.title}
                      </option>
                    ))}
                  </AppSelect>
                </div>

                <div className="sm:col-span-4">
                  <AppSelect
                    aria-label="Lọc theo kết quả"
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value)}
                  >
                    <option value="">Tất cả trạng thái</option>
                    <option value="Passed">Đạt</option>
                    <option value="Failed">Chưa đạt</option>
                  </AppSelect>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="button"
                    disabled={!historyQuizFilter && !historyStatusFilter}
                    onClick={() => {
                      setHistoryQuizFilter("");
                      setHistoryStatusFilter("");
                    }}
                    className="h-10 w-full rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:opacity-45"
                  >
                    Đặt lại
                  </button>
                </div>
              </div>

              {/* History Table */}
              <section className="liquid-glass overflow-hidden rounded-lg">
                {loadingHistory ? (
                  <div className="p-6 text-sm text-slate-600">Đang tải lịch sử lượt thi...</div>
                ) : historyItems.length === 0 ? (
                  <div className="px-6 py-12 text-center text-sm text-slate-600">
                    Chưa có lượt thi nào khớp điều kiện lọc trong khóa học này.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                      <thead className="bg-slate-50/75 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600">
                        <tr>
                          <th className="px-5 py-3">Đợt thi</th>
                          <th className="px-4 py-3">Loại đợt</th>
                          <th className="px-4 py-3">Thời gian nộp</th>
                          <th className="px-4 py-3">Số câu đúng</th>
                          <th className="px-4 py-3">Điểm số</th>
                          <th className="px-4 py-3">Kết quả</th>
                          <th className="px-5 py-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70">
                        {historyItems.map((att) => {
                          const typeMeta = getAssessmentTypeMeta(att.assessmentType);
                          return (
                            <tr key={att.attemptId} className="transition hover:bg-white/60">
                              <td className="px-5 py-3.5">
                                <p className="font-semibold text-slate-900">{att.quizTitle}</p>
                                {att.hasMissingAiExplanations && (
                                  <span className="mt-0.5 inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Có câu sai chưa tạo giải thích AI
                                  </span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5">
                                <span
                                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] ${typeMeta.studentClassName}`}
                                >
                                  {typeMeta.label}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                                {att.submittedAt ? formatDateTime(att.submittedAt) : "—"}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 font-medium text-slate-800 tabular-nums">
                                {att.correctCount} / {att.totalQuestions}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 font-heading font-bold text-slate-900 tabular-nums">
                                {att.scorePercent}%
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5">
                                <span
                                  className={`inline-flex rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] ${
                                    att.isPassed
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-red-100 text-red-700"
                                  }`}
                                >
                                  {att.isPassed ? "ĐẠT" : "CHƯA ĐẠT"}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-5 py-3.5 text-right">
                                <Link
                                  href={`/learn/${hub.courseId}/quiz/${att.quizId}?attemptId=${att.attemptId}`}
                                  className="inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3 text-xs font-semibold text-blue-700 transition hover:border-blue-700 hover:bg-blue-50"
                                >
                                  Xem chi tiết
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
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function MyExamsPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="space-y-4">
            <div className="liquid-glass h-20 animate-pulse rounded-lg" />
            <div className="liquid-glass h-64 animate-pulse rounded-lg" />
          </div>
        }
      >
        <MyExamsContent />
      </Suspense>
    </ProtectedRoute>
  );
}
