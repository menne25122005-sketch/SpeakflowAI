"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AppSelect } from "@/components/ui/AppSelect";
import { useToast } from "@/contexts/ToastContext";
import {
  ADMIN_NOTIFICATION_RECEIVED_EVENT,
  USER_NOTIFICATION_RECEIVED_EVENT,
} from "@/hooks/useRealtimeNotifications";
import { formatDateTime, parseApiError } from "@/lib/format";
import { discussionService } from "@/services";
import type {
  DiscussionBoardResponse,
  DiscussionReplyItem,
  DiscussionScopeType,
  DiscussionThreadItem,
  RealtimeNotificationPayload,
} from "@/types";

interface CourseDiscussionPanelProps {
  scopeType: DiscussionScopeType;
  courseId: number;
  lessonId?: number;
  quizId?: number;
  /** true khi nằm bên trong panel .liquid-glass có sẵn (ví dụ tab Phòng học) để tránh lồng card */
  embedded?: boolean;
  /** Cho biết người dùng có phải học viên đã đăng ký hoặc Admin không */
  canAccess?: boolean;
  /** Thông điệp thay thế khi chưa đăng ký khóa học (chế độ xem thử) */
  unauthenticatedOrUnenrolledHint?: string;
  /** Báo số lượng câu hỏi lên component cha (ví dụ hiển thị badge trên tab) */
  onCountChange?: (count: number) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRelativeOrDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return formatDateTime(iso);
}

function LockStatusIcon() {
  return (
    <svg
      className="h-5 w-5 shrink-0 text-amber-700"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <rect x="4" y="9" width="12" height="8" rx="1.5" />
      <path strokeLinecap="round" d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
    </svg>
  );
}

export function CourseDiscussionPanel({
  scopeType,
  courseId,
  lessonId,
  quizId,
  embedded = false,
  canAccess = true,
  unauthenticatedOrUnenrolledHint,
  onCountChange,
}: CourseDiscussionPanelProps) {
  const toast = useToast();

  const [board, setBoard] = useState<DiscussionBoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter by question number (only for Quiz scope)
  const [questionFilter, setQuestionFilter] = useState<string>("");

  // New thread composer
  const [newContent, setNewContent] = useState("");
  const [newQuestionNumber, setNewQuestionNumber] = useState<string>("");
  const [postingThread, setPostingThread] = useState(false);

  // Thread inline edit / delete
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingThreadContent, setEditingThreadContent] = useState("");
  const [editingThreadQuestionNumber, setEditingThreadQuestionNumber] = useState<string>("");
  const [savingThreadEdit, setSavingThreadEdit] = useState(false);
  const [confirmDeleteThreadId, setConfirmDeleteThreadId] = useState<string | null>(null);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);

  // Inline reply composer
  const [replyingThreadId, setReplyingThreadId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [postingReply, setPostingReply] = useState(false);
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Reply inline edit / delete
  const [editingReplyKey, setEditingReplyKey] = useState<string | null>(null); // `${threadId}:${replyId}`
  const [editingReplyContent, setEditingReplyContent] = useState("");
  const [savingReplyEdit, setSavingReplyEdit] = useState(false);
  const [confirmDeleteReplyKey, setConfirmDeleteReplyKey] = useState<string | null>(null);
  const [deletingReplyKey, setDeletingReplyKey] = useState<string | null>(null);

  const loadBoard = useCallback(
    async (silent = false) => {
      if (!canAccess) {
        setLoading(false);
        return;
      }

      if (scopeType === "Lesson" && (!lessonId || lessonId <= 0)) {
        setLoading(false);
        return;
      }

      if (scopeType === "Quiz" && (!quizId || quizId <= 0)) {
        setLoading(false);
        return;
      }

      if (!silent) {
        setLoading(true);
      }
      setLoadError(null);

      try {
        const res =
          scopeType === "Lesson"
            ? await discussionService.getLessonDiscussion(lessonId!)
            : await discussionService.getQuizDiscussion(quizId!);
        setBoard(res);
        onCountChange?.(res.isLocked ? 0 : res.totalThreads);
      } catch (err) {
        setLoadError(parseApiError(err, "Không thể tải khu vực thảo luận.").message);
      } finally {
        setLoading(false);
      }
    },
    [canAccess, scopeType, lessonId, quizId, onCountChange],
  );

  useEffect(() => {
    let cancelled = false;

    const runInitialFetch = async () => {
      if (
        !canAccess ||
        (scopeType === "Lesson" && (!lessonId || lessonId <= 0)) ||
        (scopeType === "Quiz" && (!quizId || quizId <= 0))
      ) {
        await Promise.resolve();
        if (!cancelled) setLoading(false);
        return;
      }

      try {
        const res =
          scopeType === "Lesson"
            ? await discussionService.getLessonDiscussion(lessonId!)
            : await discussionService.getQuizDiscussion(quizId!);
        if (cancelled) return;
        setBoard(res);
        setLoadError(null);
        onCountChange?.(res.isLocked ? 0 : res.totalThreads);
      } catch (err) {
        if (cancelled) return;
        setLoadError(parseApiError(err, "Không thể tải khu vực thảo luận.").message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void runInitialFetch();
    return () => {
      cancelled = true;
    };
  }, [canAccess, scopeType, lessonId, quizId, onCountChange]);

  // Auto-focus inline reply box when opened
  useEffect(() => {
    if (replyingThreadId && replyTextareaRef.current) {
      replyTextareaRef.current.focus();
    }
  }, [replyingThreadId]);

  // Real-time refresh when a matching SignalR discussion event arrives
  useEffect(() => {
    if (!canAccess || typeof window === "undefined") return;

    const handleRealtimeEvent = (event: Event) => {
      const custom = event as CustomEvent<RealtimeNotificationPayload>;
      const payload = custom.detail;
      if (!payload) return;
      if (payload.type !== "DISCUSSION_POSTED" && payload.type !== "DISCUSSION_REPLIED") {
        return;
      }
      if (payload.courseId !== courseId) return;

      if (scopeType === "Quiz" && quizId) {
        const expectedQuizSegment = `/quiz/${quizId}`;
        const expectedAdminSegment = `/quizzes/${quizId}/`;
        if (
          payload.targetUrl.includes(expectedQuizSegment) ||
          payload.targetUrl.includes(expectedAdminSegment)
        ) {
          void loadBoard(true);
        }
      } else if (scopeType === "Lesson" && lessonId) {
        if (
          payload.targetUrl.includes(`/${lessonId}`) ||
          payload.targetUrl.includes(`/courses/${courseId}/content`)
        ) {
          void loadBoard(true);
        }
      }
    };

    window.addEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtimeEvent);
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtimeEvent);
    return () => {
      window.removeEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleRealtimeEvent);
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleRealtimeEvent);
    };
  }, [canAccess, courseId, scopeType, lessonId, quizId, loadBoard]);

  const questionNumbers = useMemo(() => {
    const total = board?.totalQuestions ?? 0;
    if (scopeType !== "Quiz" || total <= 0) return [];
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }, [board?.totalQuestions, scopeType]);

  const filteredThreads = useMemo(() => {
    const list = board?.threads ?? [];
    if (scopeType !== "Quiz" || !questionFilter) return list;
    if (questionFilter === "GENERAL") {
      return list.filter((t) => !t.questionNumber);
    }
    const num = Number(questionFilter);
    return list.filter((t) => t.questionNumber === num);
  }, [board?.threads, scopeType, questionFilter]);

  async function handleCreateThread() {
    const trimmed = newContent.trim();
    if (trimmed.length < 5) {
      toast.warning("Vui lòng nhập nội dung câu hỏi ít nhất 5 ký tự.");
      return;
    }
    if (postingThread) return;

    setPostingThread(true);
    try {
      const qNum =
        scopeType === "Quiz" && newQuestionNumber
          ? Number(newQuestionNumber)
          : null;

      await discussionService.createThread({
        scopeType,
        lessonId: scopeType === "Lesson" ? lessonId : null,
        quizId: scopeType === "Quiz" ? quizId : null,
        questionNumber: qNum,
        content: trimmed,
      });

      setNewContent("");
      setNewQuestionNumber("");
      toast.success("Đã đăng câu hỏi thảo luận.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể đăng câu hỏi thảo luận.").message);
    } finally {
      setPostingThread(false);
    }
  }

  function startEditThread(thread: DiscussionThreadItem) {
    setEditingThreadId(thread.threadId);
    setEditingThreadContent(thread.content);
    setEditingThreadQuestionNumber(thread.questionNumber ? String(thread.questionNumber) : "");
    setConfirmDeleteThreadId(null);
  }

  async function handleSaveThreadEdit(threadId: string) {
    const trimmed = editingThreadContent.trim();
    if (trimmed.length < 5) {
      toast.warning("Nội dung câu hỏi cần ít nhất 5 ký tự.");
      return;
    }
    if (savingThreadEdit) return;

    setSavingThreadEdit(true);
    try {
      await discussionService.updateThread(threadId, {
        content: trimmed,
        questionNumber:
          scopeType === "Quiz" && editingThreadQuestionNumber
            ? Number(editingThreadQuestionNumber)
            : null,
      });
      setEditingThreadId(null);
      setEditingThreadContent("");
      setEditingThreadQuestionNumber("");
      toast.success("Đã cập nhật câu hỏi.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật câu hỏi.").message);
      await loadBoard(true);
    } finally {
      setSavingThreadEdit(false);
    }
  }

  async function handleDeleteThread(threadId: string) {
    if (deletingThreadId) return;
    setDeletingThreadId(threadId);
    try {
      await discussionService.deleteThread(threadId);
      setConfirmDeleteThreadId(null);
      toast.success("Đã xóa câu hỏi thảo luận.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa câu hỏi.").message);
      await loadBoard(true);
    } finally {
      setDeletingThreadId(null);
    }
  }

  async function handleCreateReply(threadId: string) {
    const trimmed = replyContent.trim();
    if (trimmed.length < 2) {
      toast.warning("Vui lòng nhập nội dung phản hồi ít nhất 2 ký tự.");
      return;
    }
    if (postingReply) return;

    setPostingReply(true);
    try {
      await discussionService.createReply(threadId, { content: trimmed });
      setReplyContent("");
      setReplyingThreadId(null);
      toast.success("Đã gửi phản hồi.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể gửi phản hồi.").message);
    } finally {
      setPostingReply(false);
    }
  }

  function startEditReply(threadId: string, reply: DiscussionReplyItem) {
    setEditingReplyKey(`${threadId}:${reply.replyId}`);
    setEditingReplyContent(reply.content);
    setConfirmDeleteReplyKey(null);
  }

  async function handleSaveReplyEdit(threadId: string, replyId: string) {
    const trimmed = editingReplyContent.trim();
    if (trimmed.length < 2) {
      toast.warning("Nội dung bình luận cần ít nhất 2 ký tự.");
      return;
    }
    if (savingReplyEdit) return;

    setSavingReplyEdit(true);
    try {
      await discussionService.updateReply(threadId, replyId, { content: trimmed });
      setEditingReplyKey(null);
      setEditingReplyContent("");
      toast.success("Đã cập nhật bình luận.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật bình luận.").message);
      await loadBoard(true);
    } finally {
      setSavingReplyEdit(false);
    }
  }

  async function handleDeleteReply(threadId: string, replyId: string) {
    const key = `${threadId}:${replyId}`;
    if (deletingReplyKey) return;
    setDeletingReplyKey(key);
    try {
      await discussionService.deleteReply(threadId, replyId);
      setConfirmDeleteReplyKey(null);
      toast.success("Đã xóa bình luận.");
      await loadBoard(true);
    } catch (err) {
      toast.error(parseApiError(err, "Không thể xóa bình luận.").message);
      await loadBoard(true);
    } finally {
      setDeletingReplyKey(null);
    }
  }

  function handleComposerKeyDown(
    e: ReactKeyboardEvent<HTMLTextAreaElement>,
    onSubmit: () => void,
    onCancel?: () => void,
  ) {
    if (e.nativeEvent.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      onSubmit();
    } else if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      onCancel();
    }
  }

  const wrapperClass = embedded ? "" : "liquid-glass overflow-hidden rounded-lg";

  if (!canAccess) {
    return (
      <div className={wrapperClass}>
        <div className="px-5 py-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Khu vực thảo luận chỉ dành cho học viên của khóa học
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {unauthenticatedOrUnenrolledHint ??
              "Hãy đăng ký khóa học để trao đổi kiến thức cùng giảng viên và các học viên khác."}
          </p>
        </div>
      </div>
    );
  }

  if (loading && !board) {
    return (
      <div className={wrapperClass}>
        <div className="space-y-3 p-5">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-200/80" />
          <div className="h-24 animate-pulse rounded-md bg-slate-200/70" />
          <div className="h-20 animate-pulse rounded-md bg-slate-200/60" />
        </div>
      </div>
    );
  }

  if (loadError && !board) {
    return (
      <div className={wrapperClass}>
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadBoard(false)}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Thử tải lại
          </button>
        </div>
      </div>
    );
  }

  if (!board) return null;

  // LOCKED STATE (Quiz đang mở chống lộ đề / ScoreOnly / Chưa làm & nộp bài)
  if (board.isLocked) {
    const lockTitle =
      board.lockCode === "EXAM_OPEN"
        ? "Thảo luận đề thi đang tạm khóa để chống lộ đề"
        : board.lockCode === "NOT_ATTEMPTED"
          ? "Chỉ học viên đã làm bài mới được vào thảo luận"
          : "Thảo luận đáp án đang đóng theo quy chế bảo mật";

    return (
      <section aria-label="Thảo luận bài kiểm tra" className={wrapperClass}>
        <div className="border-l-4 border-l-amber-700 px-5 py-5 sm:px-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5">
              <LockStatusIcon />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em] text-amber-800">
                  {board.lockCode === "EXAM_OPEN"
                    ? "ĐANG KHÓA CHỐNG LỘ ĐỀ"
                    : board.lockCode === "NOT_ATTEMPTED"
                      ? "YÊU CẦU ĐÃ NỘP BÀI"
                      : "BẢO MẬT ĐỀ THI"}
                </span>
                {board.examCloseAt && board.lockCode === "EXAM_OPEN" && (
                  <span className="text-xs font-medium text-slate-700 tabular-nums">
                    Dự kiến mở sau: <strong>{formatDateTime(board.examCloseAt)}</strong>
                  </span>
                )}
              </div>

              <h2 className="font-heading text-base font-semibold text-slate-900">
                {lockTitle}
              </h2>

              <p className="text-sm leading-relaxed text-slate-700">
                {board.lockReason}
              </p>

              <p className="text-xs text-slate-600">
                Khi bài kiểm tra đã đóng/bị khóa, các thí sinh đã hoàn thành bài (dù thi ở những khung giờ khác nhau) sẽ tự động vào trao đổi ngay tại đây.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // UNLOCKED STATE
  return (
    <section aria-label="Thảo luận cùng học viên và giảng viên" className={wrapperClass}>
      <div className="divide-y divide-slate-200/80">
        {/* Header & Quiz Question Filter */}
        <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-base font-semibold text-slate-900 sm:text-lg">
                {scopeType === "Quiz"
                  ? "Thảo luận đề kiểm tra sau khi đóng"
                  : "Thảo luận bài học"}
              </h2>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 tabular-nums">
                {board.totalThreads} câu hỏi
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {scopeType === "Quiz"
                ? "Dành riêng cho học viên đã nộp bài và giảng viên trao đổi sau khi đề đã khóa. Không thể sửa/xóa sau khi đã có người trả lời."
                : "Trao đổi thắc mắc cùng học viên cùng khóa và giảng viên. Câu hỏi không thể sửa hoặc xóa sau khi đã có người trả lời."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {questionNumbers.length > 0 && (
              <AppSelect
                aria-label="Lọc thảo luận theo số câu hỏi"
                value={questionFilter}
                onChange={(e) => setQuestionFilter(e.target.value)}
                className="w-48"
                triggerClassName="text-xs font-medium"
              >
                <option value="">Tất cả câu hỏi</option>
                <option value="GENERAL">Thảo luận chung về đề</option>
                {questionNumbers.map((num) => (
                  <option key={num} value={String(num)}>
                    Câu {num}
                  </option>
                ))}
              </AppSelect>
            )}
            <button
              type="button"
              onClick={() => void loadBoard(true)}
              className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 bg-white/85 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Làm mới
            </button>
          </div>
        </div>

        {/* New Question Composer */}
        {board.canPost && (
          <div className="space-y-3 bg-slate-50/45 px-5 py-4 sm:px-6">
            {questionNumbers.length > 0 && (
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <label
                  htmlFor={`disc-qnum-${scopeType}-${quizId ?? lessonId}`}
                  className="text-xs font-semibold text-slate-700"
                >
                  Gắn câu hỏi trong đề (tùy chọn):
                </label>
                <AppSelect
                  id={`disc-qnum-${scopeType}-${quizId ?? lessonId}`}
                  value={newQuestionNumber}
                  onChange={(e) => setNewQuestionNumber(e.target.value)}
                  className="w-full sm:w-52"
                  triggerClassName="text-xs font-medium"
                >
                  <option value="">Chung cho toàn đề</option>
                  {questionNumbers.map((num) => (
                    <option key={num} value={String(num)}>
                      Câu {num}
                    </option>
                  ))}
                </AppSelect>
              </div>
            )}

            <div>
              <label
                htmlFor={`disc-new-${scopeType}-${quizId ?? lessonId}`}
                className="sr-only"
              >
                Nội dung câu hỏi thảo luận
              </label>
              <textarea
                id={`disc-new-${scopeType}-${quizId ?? lessonId}`}
                rows={3}
                maxLength={1500}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                onKeyDown={(e) => handleComposerKeyDown(e, () => void handleCreateThread())}
                placeholder={
                  scopeType === "Quiz"
                    ? "Đặt câu hỏi hoặc chia sẻ cách làm về một câu trong bài kiểm tra..."
                    : "Đặt câu hỏi về kiến thức trong bài học để cùng trao đổi với lớp..."
                }
                className="w-full rounded-md border border-slate-300 bg-white/95 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-slate-500">
                Nhấn <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700">Ctrl+Enter</kbd> để gửi nhanh · {newContent.trim().length}/1500
              </span>
              <button
                type="button"
                disabled={postingThread || newContent.trim().length < 5}
                onClick={() => void handleCreateThread()}
                className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                {postingThread ? "Đang đăng..." : "Đăng câu hỏi"}
              </button>
            </div>
          </div>
        )}

        {/* Thread List (Flat divide-y, 0 nested cards) */}
        {filteredThreads.length === 0 ? (
          <div className="px-5 py-10 text-center sm:px-6">
            <p className="text-sm font-semibold text-slate-900">
              {questionFilter
                ? "Chưa có câu hỏi nào cho mục lọc đang chọn"
                : "Chưa có câu hỏi thảo luận nào"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {questionFilter
                ? "Hãy chọn lại bộ lọc hoặc đăng câu hỏi đầu tiên cho câu này."
                : "Hãy là người đầu tiên đặt câu hỏi để cùng học viên và giảng viên trao đổi."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {filteredThreads.map((thread) => {
              const isEditingThis = editingThreadId === thread.threadId;
              const isConfirmingDelete = confirmDeleteThreadId === thread.threadId;
              const isReplyingThis = replyingThreadId === thread.threadId;
              const isAdminAuthor = thread.authorRole === "Admin";

              return (
                <article key={thread.threadId} className="space-y-3 px-5 py-4 sm:px-6">
                  {/* Thread Meta */}
                  <div className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        isAdminAuthor
                          ? "border-amber-200 bg-amber-100 text-amber-800"
                          : "border-blue-200 bg-blue-50 text-blue-700"
                      }`}
                    >
                      {getInitials(thread.authorName)}
                    </span>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-slate-900">
                          {thread.authorName}
                        </span>
                        {isAdminAuthor && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800">
                            GIẢNG VIÊN / ADMIN
                          </span>
                        )}
                        {thread.questionNumber && (
                          <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums">
                            Câu {thread.questionNumber}
                          </span>
                        )}
                        <span className="text-xs text-slate-500">
                          {formatRelativeOrDate(thread.createdAt)}
                          {thread.updatedAt ? " · Đã chỉnh sửa" : ""}
                        </span>
                      </div>

                      {/* Thread Body or Inline Edit */}
                      {isEditingThis ? (
                        <div className="space-y-2.5">
                          {questionNumbers.length > 0 && (
                            <AppSelect
                              aria-label="Chọn câu hỏi gắn thẻ"
                              controlSize="sm"
                              value={editingThreadQuestionNumber}
                              onChange={(e) => setEditingThreadQuestionNumber(e.target.value)}
                              className="w-52"
                            >
                              <option value="">Chung cho toàn đề</option>
                              {questionNumbers.map((num) => (
                                <option key={num} value={String(num)}>
                                  Câu {num}
                                </option>
                              ))}
                            </AppSelect>
                          )}
                          <textarea
                            rows={3}
                            maxLength={1500}
                            value={editingThreadContent}
                            onChange={(e) => setEditingThreadContent(e.target.value)}
                            onKeyDown={(e) =>
                              handleComposerKeyDown(
                                e,
                                () => void handleSaveThreadEdit(thread.threadId),
                                () => setEditingThreadId(null),
                              )
                            }
                            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          />
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingThreadId(null)}
                              className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={savingThreadEdit || editingThreadContent.trim().length < 5}
                              onClick={() => void handleSaveThreadEdit(thread.threadId)}
                              className="inline-flex h-9 items-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              {savingThreadEdit ? "Đang lưu..." : "Lưu thay đổi"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                          {thread.content}
                        </p>
                      )}

                      {/* Thread Action Row (Touch-friendly, visible without hover) */}
                      {!isEditingThis && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {board.canPost && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isReplyingThis) {
                                  setReplyingThreadId(null);
                                  setReplyContent("");
                                } else {
                                  setReplyingThreadId(thread.threadId);
                                  setReplyContent("");
                                }
                              }}
                              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-blue-700 transition hover:border-blue-700/40 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              {isReplyingThis ? "Đóng khung trả lời" : `Trả lời (${thread.replyCount})`}
                            </button>
                          )}

                          {thread.canEdit && (
                            <button
                              type="button"
                              onClick={() => startEditThread(thread)}
                              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/80 px-3 text-xs font-medium text-slate-700 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Chỉnh sửa
                            </button>
                          )}

                          {thread.canDelete && !isConfirmingDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteThreadId(thread.threadId)}
                              className="inline-flex h-9 items-center rounded-md border border-red-200 bg-white/80 px-3 text-xs font-medium text-red-600 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                            >
                              Xóa
                            </button>
                          )}

                          {thread.canDelete && isConfirmingDelete && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-medium text-red-700">Xác nhận xóa?</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteThreadId(null)}
                                className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                disabled={deletingThreadId === thread.threadId}
                                onClick={() => void handleDeleteThread(thread.threadId)}
                                className="inline-flex h-9 items-center rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                {deletingThreadId === thread.threadId ? "Đang xóa..." : "Xác nhận xóa"}
                              </button>
                            </div>
                          )}

                          {thread.replyCount > 0 && !thread.canEdit && (
                            <span className="text-[11px] text-slate-500">
                              Đã có phản hồi · không thể sửa/xóa câu hỏi gốc
                            </span>
                          )}
                        </div>
                      )}

                      {/* Replies List (Flat left hairline, 0 nested cards) */}
                      {thread.replies.length > 0 && (
                        <div className="mt-3 divide-y divide-slate-200/70 border-l-2 border-slate-200 pl-3.5 sm:pl-4">
                          {thread.replies.map((reply) => {
                            const rKey = `${thread.threadId}:${reply.replyId}`;
                            const isEditingReply = editingReplyKey === rKey;
                            const isConfirmingDelReply = confirmDeleteReplyKey === rKey;
                            const isReplyAdmin = reply.authorRole === "Admin";

                            return (
                              <div key={reply.replyId} className="space-y-1.5 py-2.5 first:pt-1 last:pb-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="text-xs font-semibold text-slate-900">
                                    {reply.authorName}
                                  </span>
                                  {isReplyAdmin && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800">
                                      GIẢNG VIÊN / ADMIN
                                    </span>
                                  )}
                                  <span className="text-[11px] text-slate-500">
                                    {formatRelativeOrDate(reply.createdAt)}
                                    {reply.updatedAt ? " · Đã chỉnh sửa" : ""}
                                  </span>
                                </div>

                                {isEditingReply ? (
                                  <div className="space-y-2 pt-1">
                                    <textarea
                                      rows={2}
                                      maxLength={1500}
                                      value={editingReplyContent}
                                      onChange={(e) => setEditingReplyContent(e.target.value)}
                                      onKeyDown={(e) =>
                                        handleComposerKeyDown(
                                          e,
                                          () => void handleSaveReplyEdit(thread.threadId, reply.replyId),
                                          () => setEditingReplyKey(null),
                                        )
                                      }
                                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                                    />
                                    <div className="flex flex-wrap justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingReplyKey(null)}
                                        className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                      >
                                        Hủy
                                      </button>
                                      <button
                                        type="button"
                                        disabled={savingReplyEdit || editingReplyContent.trim().length < 2}
                                        onClick={() => void handleSaveReplyEdit(thread.threadId, reply.replyId)}
                                        className="inline-flex h-8 items-center rounded-md bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                                      >
                                        {savingReplyEdit ? "Đang lưu..." : "Lưu"}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                                    {reply.content}
                                  </p>
                                )}

                                {!isEditingReply && (reply.canEdit || reply.canDelete) && (
                                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    {reply.canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => startEditReply(thread.threadId, reply)}
                                        className="inline-flex h-8 items-center rounded px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                                      >
                                        Chỉnh sửa
                                      </button>
                                    )}
                                    {reply.canDelete && !isConfirmingDelReply && (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteReplyKey(rKey)}
                                        className="inline-flex h-8 items-center rounded px-2 text-xs font-medium text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                                      >
                                        Xóa
                                      </button>
                                    )}
                                    {reply.canDelete && isConfirmingDelReply && (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteReplyKey(null)}
                                          className="inline-flex h-8 items-center rounded border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700"
                                        >
                                          Hủy
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingReplyKey === rKey}
                                          onClick={() => void handleDeleteReply(thread.threadId, reply.replyId)}
                                          className="inline-flex h-8 items-center rounded bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                        >
                                          {deletingReplyKey === rKey ? "Đang xóa..." : "Xác nhận xóa"}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Reply Composer */}
                      {isReplyingThis && board.canPost && (
                        <div className="mt-3 space-y-2 border-l-2 border-blue-700 pl-3.5 sm:pl-4">
                          <textarea
                            ref={replyTextareaRef}
                            rows={2}
                            maxLength={1500}
                            value={replyContent}
                            onChange={(e) => setReplyContent(e.target.value)}
                            onKeyDown={(e) =>
                              handleComposerKeyDown(
                                e,
                                () => void handleCreateReply(thread.threadId),
                                () => {
                                  setReplyingThreadId(null);
                                  setReplyContent("");
                                },
                              )
                            }
                            placeholder="Nhập câu trả lời của bạn... (Ctrl+Enter để gửi, Esc để đóng)"
                            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          />
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingThreadId(null);
                                setReplyContent("");
                              }}
                              className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={postingReply || replyContent.trim().length < 2}
                              onClick={() => void handleCreateReply(thread.threadId)}
                              className="inline-flex h-9 items-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                            >
                              {postingReply ? "Đang gửi..." : "Gửi trả lời"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
