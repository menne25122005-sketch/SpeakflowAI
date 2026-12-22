"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { formatCurrencyVnd } from "@/lib/format";
import { supportService } from "@/services";
import type { SuggestedCourseItem, SupportChatHistoryItem } from "@/types";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestedCourses?: SuggestedCourseItem[];
  shouldEscalateToTicket?: boolean;
  isFallback?: boolean;
  createdAt: string;
}

const SESSION_STORAGE_KEY = "englishlab_ai_support_chat_v1";

const QUICK_PROMPTS: string[] = [
  "Mình mất gốc nên học khóa nào?",
  "Thanh toán QR mở khóa thế nào?",
  "Điều kiện nhận chứng chỉ PDF?",
  "Cách dùng AI giải thích câu sai?",
];

function createWelcomeMessage(): ChatMessageItem {
  return {
    id: "welcome",
    role: "assistant",
    content:
      "Xin chào! Mình là Trợ lý AI của English Lab AI. Bạn có thể hỏi mình về lộ trình khóa học phù hợp, cách thanh toán QR, theo dõi tiến độ video, bài kiểm tra AI hoặc chứng chỉ PDF nhé.",
    createdAt: new Date().toISOString(),
  };
}

function readStoredMessages(): ChatMessageItem[] {
  if (typeof window === "undefined") return [createWelcomeMessage()];
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return [createWelcomeMessage()];
    const parsed = JSON.parse(raw) as ChatMessageItem[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [createWelcomeMessage()];
    return parsed.slice(-24);
  } catch {
    return [createWelcomeMessage()];
  }
}

export function AiAssistantWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([createWelcomeMessage()]);
  const [hydrated, setHydrated] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [sending, setSending] = useState(false);
  const [quizTaking, setQuizTaking] = useState(false);

  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  const isHiddenRoute = useMemo(() => {
    if (!pathname) return false;
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
    if (pathname.startsWith("/my-exams/practice")) return true;
    return false;
  }, [pathname]);

  // Theo dõi trạng thái học viên đang làm bài thi tính giờ trên /learn/.../quiz/...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncState = () => {
      const taking = document.documentElement.dataset.quizTaking === "1";
      setQuizTaking(taking);
      if (taking) {
        setOpen(false);
      }
    };
    syncState();

    const handleQuizChange = (event: Event) => {
      const custom = event as CustomEvent<{ taking?: boolean }>;
      const taking = Boolean(custom.detail?.taking);
      setQuizTaking(taking);
      if (taking) {
        setOpen(false);
      }
    };

    window.addEventListener("englishlab:quiz-taking-change", handleQuizChange);
    return () => {
      window.removeEventListener("englishlab:quiz-taking-change", handleQuizChange);
    };
  }, [pathname]);

  // Nạp lịch sử hội thoại tạm từ sessionStorage (tránh hydration mismatch)
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setMessages(readStoredMessages());
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(messages.slice(-24)));
    } catch {
      // Bỏ qua giới hạn storage
    }
  }, [messages, hydrated]);

  // Auto-scroll nội bộ vùng tin nhắn & auto-focus khi mở cửa sổ chat (không cuộn khung trang ngoài)
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
      inputRef.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open, messages.length, sending]);

  // Đóng bằng phím Esc và trả focus về nút mở
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const lastUserQuestion = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") {
        return messages[i].content;
      }
    }
    return "";
  }, [messages]);

  const supportTicketHref = useMemo(() => {
    if (!lastUserQuestion.trim()) return "/support?tab=new";
    const encoded = encodeURIComponent(lastUserQuestion.trim().slice(0, 400));
    return `/support?tab=new&draft=${encoded}`;
  }, [lastUserQuestion]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || sending) return;
      const safeText = trimmed.slice(0, 500);

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: "user",
        content: safeText,
        createdAt: new Date().toISOString(),
      };

      const historyPayload: SupportChatHistoryItem[] = messages
        .filter((m) => m.id !== "welcome")
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }));

      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setSending(true);

      try {
        const res = await supportService.aiChat({
          message: safeText,
          history: historyPayload,
        });

        const botMsg: ChatMessageItem = {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          suggestedCourses: res.suggestedCourses ?? [],
          shouldEscalateToTicket: res.shouldEscalateToTicket,
          isFallback: res.isFallback,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, botMsg]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              "Hiện không thể kết nối tới Trợ lý AI. Bạn vui lòng xem mục Câu hỏi thường gặp hoặc gửi phiếu hỗ trợ để Quản trị viên giải đáp trực tiếp nhé.",
            shouldEscalateToTicket: true,
            isFallback: true,
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [messages, sending],
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(inputValue);
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputValue);
    }
  };

  const handleResetChat = () => {
    const fresh = [createWelcomeMessage()];
    setMessages(fresh);
    setInputValue("");
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Bỏ qua
      }
    }
    inputRef.current?.focus();
  };

  if (isHiddenRoute || quizTaking) {
    return null;
  }

  const showStarterPrompts = messages.length <= 1;

  return (
    <div className="print:hidden">
      {/* Cửa sổ Chat Trợ lý AI */}
      {open && (
        <section
          role="dialog"
          aria-label="Trợ lý AI English Lab"
          className="liquid-glass-elevated fixed inset-x-3 bottom-20 z-[65] flex max-h-[76dvh] flex-col overflow-hidden rounded-lg border border-slate-200/95 sm:inset-x-auto sm:right-6 sm:bottom-20 sm:w-[388px]"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-blue-700 px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-bold tracking-tight text-white">
                AI
                <span
                  aria-hidden="true"
                  className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-blue-700"
                />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading truncate text-sm font-semibold leading-tight text-white">
                  Trợ lý English Lab AI
                </h2>
                <p className="text-[11px] text-blue-100">Tư vấn 24/7 · Lộ trình &amp; Hướng dẫn</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleResetChat}
                title="Làm mới hội thoại"
                aria-label="Làm mới hội thoại"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-100 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                >
                  <path d="M3 12a9 9 0 0 1 15.3-6.3L21 8" />
                  <path d="M21 3v5h-5" />
                  <path d="M21 12a9 9 0 0 1-15.3 6.3L3 16" />
                  <path d="M3 21v-5h5" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerBtnRef.current?.focus();
                }}
                title="Thu gọn (Esc)"
                aria-label="Thu gọn cửa sổ trợ lý AI"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-100 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Nội dung hội thoại */}
          <div
            ref={messagesContainerRef}
            className="min-h-[260px] flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-3.5 py-3.5"
          >
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-line ${
                      isUser
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    {msg.content}

                    {/* Gợi ý khóa học công khai từ AI */}
                    {!isUser && msg.suggestedCourses && msg.suggestedCourses.length > 0 && (
                      <div className="mt-2.5 divide-y divide-slate-200 rounded-md border border-slate-200 bg-slate-50/70">
                        {msg.suggestedCourses.map((course) => (
                          <Link
                            key={course.id}
                            href={`/courses/${course.slug || course.id}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors hover:bg-blue-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {course.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-600">{course.level}</p>
                            </div>
                            <span className="shrink-0 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums">
                              {course.price <= 0 ? "Miễn phí" : formatCurrencyVnd(course.price)}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}

                    {/* Nút tạo phiếu hỗ trợ nổi bật khi cần Admin can thiệp */}
                    {!isUser && msg.shouldEscalateToTicket && (
                      <div className="mt-2.5 border-t border-slate-200/80 pt-2">
                        <Link
                          href={supportTicketHref}
                          onClick={() => setOpen(false)}
                          className="inline-flex h-8 w-full items-center justify-center rounded-md bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        >
                          Tạo phiếu hỗ trợ cho Admin
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* 4 câu hỏi gợi ý bấm 1 chạm */}
            {showStarterPrompts && !sending && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-medium text-slate-600">Câu hỏi gợi ý nhanh:</p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="min-h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Typing indicator */}
            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                  <span>Trợ lý AI đang trả lời</span>
                  <span className="inline-flex gap-0.5" aria-hidden="true">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-700 [animation-delay:-0.2s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-700 [animation-delay:-0.1s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-700" />
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Thanh nhập + liên kết gửi phiếu */}
          <div className="shrink-0 border-t border-slate-200/80 bg-white px-3.5 py-2.5">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <label htmlFor="ai-assistant-input" className="sr-only">
                Nhập câu hỏi cho Trợ lý English Lab AI
              </label>
              <input
                ref={inputRef}
                id="ai-assistant-input"
                type="text"
                maxLength={500}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleInputKeyDown}
                disabled={sending}
                placeholder="Nhập câu hỏi của bạn..."
                className="h-10 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/15 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !inputValue.trim()}
                aria-label="Gửi câu hỏi"
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                >
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
              </button>
            </form>

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>Không hỗ trợ giải hộ bài thi</span>
              <Link
                href={supportTicketHref}
                onClick={() => setOpen(false)}
                className="font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Cần Admin hỗ trợ? Gửi phiếu ngay
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Nút Bong bóng nổi góc dưới bên phải */}
      <div className="fixed right-4 bottom-4 z-[60] flex items-center gap-2 sm:right-6 sm:bottom-5">
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="liquid-glass-elevated hidden h-9 items-center rounded-md border border-slate-200/90 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:inline-flex"
          >
            Trợ lý AI English Lab
          </button>
        )}

        <button
          ref={triggerBtnRef}
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? "Đóng Trợ lý AI English Lab" : "Mở Trợ lý AI English Lab"}
          title="Trợ lý AI English Lab"
          className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-blue-700 text-white shadow-[0_8px_24px_rgba(29,78,216,0.28)] transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
        >
          {open ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 9h8" />
              <path d="M8 13h5" />
            </svg>
          )}
          <span
            aria-hidden="true"
            className="absolute right-0.5 bottom-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white"
          />
        </button>
      </div>
    </div>
  );
}
