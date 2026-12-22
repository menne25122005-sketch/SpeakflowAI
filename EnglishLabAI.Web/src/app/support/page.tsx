"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import { USER_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatDateTime, parseApiError } from "@/lib/format";
import { learningService, orderService, supportService } from "@/services";
import type {
  MyCourseItemResponse,
  OrderListItemResponse,
  RealtimeNotificationPayload,
  SupportFaqGroup,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
} from "@/types";

type SupportTab = "faq" | "tickets";

const CATEGORY_OPTIONS: Array<{ value: SupportTicketCategory; label: string }> = [
  { value: "Payment", label: "Thanh toán & Đơn hàng" },
  { value: "CourseVideo", label: "Video & Bài học" },
  { value: "ExamCertificate", label: "Bài thi & Chứng chỉ" },
  { value: "Account", label: "Tài khoản & Đăng nhập" },
  { value: "Other", label: "Hỗ trợ khác" },
];

const STATUS_META: Record<SupportTicketStatus, { label: string; className: string }> = {
  Open: { label: "Chờ tiếp nhận", className: "bg-amber-100 text-amber-800 border-amber-200" },
  InProgress: { label: "Đang xử lý", className: "bg-blue-50 text-blue-700 border-blue-200" },
  Resolved: { label: "Đã giải quyết", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Closed: { label: "Đã đóng", className: "bg-slate-100 text-slate-700 border-slate-200" },
};

function getCategoryLabel(category: SupportTicketCategory): string {
  return CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? "Hỗ trợ khác";
}

function SupportCenterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  const tabParam = searchParams.get("tab");
  const ticketIdParam = searchParams.get("ticketId");
  const draftParam = searchParams.get("draft");

  const [activeTab, setActiveTab] = useState<SupportTab>(
    tabParam === "tickets" || tabParam === "new" ? "tickets" : "faq",
  );

  // FAQ state
  const [faqGroups, setFaqGroups] = useState<SupportFaqGroup[]>([]);
  const [faqLoading, setFaqLoading] = useState(true);
  const [faqError, setFaqError] = useState<string | null>(null);
  const [faqSearch, setFaqSearch] = useState("");
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({});
  const faqSearchRef = useRef<HTMLInputElement | null>(null);

  // Student Tickets state
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketsOpenCount, setTicketsOpenCount] = useState(0);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | "">("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(ticketIdParam);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(ticketIdParam));

  // Reply state
  const [replyText, setReplyText] = useState("");
  const [replySending, setReplySending] = useState(false);

  // Create Ticket modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createCategory, setCreateCategory] = useState<SupportTicketCategory>("Payment");
  const [createSubject, setCreateSubject] = useState("");
  const [createContent, setCreateContent] = useState("");
  const [createCourseId, setCreateCourseId] = useState<string>("");
  const [createOrderCode, setCreateOrderCode] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Student courses & orders for create form
  const [myCourses, setMyCourses] = useState<MyCourseItemResponse[]>([]);
  const [myOrders, setMyOrders] = useState<OrderListItemResponse[]>([]);
  const contextLoadedRef = useRef(false);

  const createTriggerRef = useRef<HTMLButtonElement | null>(null);
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  // Đồng bộ query tab / ticketId / draft
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (tabParam === "tickets") {
        setActiveTab("tickets");
      } else if (tabParam === "new") {
        setActiveTab("tickets");
        if (isAuthenticated) {
          setCreateOpen(true);
          if (draftParam) {
            setCreateContent((prev) => (prev.trim() ? prev : draftParam));
          }
        }
      } else if (tabParam === "faq") {
        setActiveTab("faq");
      }

      if (ticketIdParam) {
        setActiveTab("tickets");
        setSelectedTicketId(ticketIdParam);
        setMobileDetailOpen(true);
      }
    });
    return () => {
      active = false;
    };
  }, [tabParam, ticketIdParam, draftParam, isAuthenticated]);

  // Load FAQ
  useEffect(() => {
    let active = true;
    supportService
      .getFaq()
      .then((res) => {
        if (!active) return;
        setFaqGroups(res.groups ?? []);
        const firstId = res.groups?.[0]?.items?.[0]?.id;
        if (firstId) {
          setOpenFaqIds({ [firstId]: true });
        }
      })
      .catch((err) => {
        if (active)
          setFaqError(parseApiError(err, "Không thể tải danh sách câu hỏi thường gặp.").message);
      })
      .finally(() => {
        if (active) setFaqLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load My Tickets
  const fetchMyTickets = useCallback(async () => {
    if (!isAuthenticated) return;
    setTicketsLoading(true);
    setTicketsError(null);
    try {
      const res = await supportService.getMyTickets(statusFilter);
      setTickets(res.items ?? []);
      setTicketsOpenCount(res.openCount ?? 0);
      setSelectedTicketId((prev) => {
        if (prev && res.items.some((t) => t.id === prev)) return prev;
        return res.items[0]?.id ?? null;
      });
    } catch (err) {
      setTicketsError(parseApiError(err, "Không thể tải danh sách phiếu hỗ trợ của bạn.").message);
    } finally {
      setTicketsLoading(false);
    }
  }, [isAuthenticated, statusFilter]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void fetchMyTickets();
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, fetchMyTickets]);

  // Nạp khóa học và đơn hàng của chính học viên cho form tạo phiếu
  useEffect(() => {
    if (!createOpen || !isAuthenticated || contextLoadedRef.current) return;
    contextLoadedRef.current = true;
    void Promise.all([
      learningService.getMyCourses().catch(() => [] as MyCourseItemResponse[]),
      orderService
        .getMyOrders()
        .then((r) => r.orders)
        .catch(() => [] as OrderListItemResponse[]),
    ]).then(([courses, orders]) => {
      setMyCourses(courses);
      setMyOrders(orders);
    });
  }, [createOpen, isAuthenticated]);

  // Auto-focus ô tiêu đề khi mở modal tạo phiếu & Esc để đóng
  useEffect(() => {
    if (!createOpen) return;
    const timer = window.setTimeout(() => subjectInputRef.current?.focus(), 30);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setCreateOpen(false);
        createTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [createOpen]);

  // Phím tắt `/` hoặc `Ctrl+K` cho tìm kiếm FAQ
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const target = event.target as HTMLElement | null;
      const isEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (activeTab === "faq") {
          event.preventDefault();
          faqSearchRef.current?.focus();
        }
        return;
      }

      if (!isEditable && event.key === "/" && activeTab === "faq") {
        event.preventDefault();
        faqSearchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab]);

  // Lắng nghe SignalR real-time khi Admin phản hồi hoặc đổi trạng thái phiếu
  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") return;
    const handleUserRealtime = (event: Event) => {
      const payload = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (
        payload?.type === "SUPPORT_TICKET_REPLIED" ||
        payload?.type === "SUPPORT_TICKET_STATUS_UPDATED"
      ) {
        void fetchMyTickets();
      }
    };
    window.addEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleUserRealtime);
    return () => window.removeEventListener(USER_NOTIFICATION_RECEIVED_EVENT, handleUserRealtime);
  }, [isAuthenticated, fetchMyTickets]);

  const filteredFaqGroups = useMemo(() => {
    const kw = faqSearch.trim().toLowerCase();
    if (!kw) return faqGroups;
    return faqGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.question.toLowerCase().includes(kw) ||
            item.answer.toLowerCase().includes(kw) ||
            group.categoryLabel.toLowerCase().includes(kw),
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [faqGroups, faqSearch]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? null,
    [tickets, selectedTicketId],
  );
  const selectedTicketMessageCount = selectedTicket?.messages.length ?? 0;

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el && selectedTicketId && selectedTicketMessageCount > 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [selectedTicketId, selectedTicketMessageCount]);

  const switchTab = (next: SupportTab) => {
    setActiveTab(next);
    router.replace(next === "faq" ? "/support?tab=faq" : "/support?tab=tickets", { scroll: false });
  };

  const handleTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: SupportTab) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      switchTab(current === "faq" ? "tickets" : "faq");
    }
  };

  const toggleFaq = (id: string) => {
    setOpenFaqIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const submitCreateTicket = async (e?: FormEvent) => {
    e?.preventDefault();
    if (creating) return;
    if (!createSubject.trim() || !createContent.trim()) {
      setCreateError("Vui lòng nhập đầy đủ tiêu đề và nội dung chi tiết.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const created = await supportService.createTicket({
        category: createCategory,
        subject: createSubject.trim(),
        content: createContent.trim(),
        courseId: createCourseId ? Number(createCourseId) : null,
        orderCode: createOrderCode || null,
      });

      setTickets((prev) => [created, ...prev]);
      setTicketsOpenCount((prev) => prev + 1);
      setSelectedTicketId(created.id);
      setMobileDetailOpen(true);
      setCreateOpen(false);
      setCreateSubject("");
      setCreateContent("");
      setCreateCourseId("");
      setCreateOrderCode("");
      toast.success(
        `Đã gửi yêu cầu hỗ trợ ${created.ticketCode}. Quản trị viên sẽ phản hồi sớm nhất.`,
      );
      router.replace(`/support?tab=tickets&ticketId=${created.id}`, { scroll: false });
    } catch (err) {
      const msg = parseApiError(err, "Không thể tạo phiếu hỗ trợ.").message;
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyTicketCode = async (ticketCode: string) => {
    try {
      await navigator.clipboard.writeText(ticketCode);
      toast.success(`Đã sao chép mã phiếu ${ticketCode}.`);
    } catch {
      toast.error("Trình duyệt không cho phép sao chép tự động.");
    }
  };

  const submitReply = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selectedTicket || !replyText.trim() || replySending) return;
    setReplySending(true);
    try {
      const updated = await supportService.replyMyTicket(selectedTicket.id, {
        content: replyText.trim(),
      });
      setTickets((prev) =>
        prev
          .map((t) => (t.id === updated.id ? updated : t))
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
      );
      setReplyText("");
      toast.success("Đã gửi phản hồi tới Quản trị viên.");
    } catch (err) {
      toast.error(parseApiError(err, "Không thể gửi phản hồi.").message);
    } finally {
      setReplySending(false);
    }
  };

  const loginRedirectHref = useMemo(() => {
    const query = searchParams.toString();
    const target = query ? `/support?${query}` : "/support?tab=tickets";
    return `/login?redirect=${encodeURIComponent(target)}`;
  }, [searchParams]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-[-0.01em] text-slate-900 sm:text-3xl">
            Trung tâm Trợ giúp &amp; Hỗ trợ
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tra cứu nhanh câu hỏi thường gặp hoặc gửi yêu cầu hỗ trợ trực tiếp tới Quản trị viên English Lab AI.
          </p>
        </div>

        {isAuthenticated && (
          <button
            ref={createTriggerRef}
            type="button"
            onClick={() => {
              setActiveTab("tickets");
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
          >
            + Tạo yêu cầu hỗ trợ mới
          </button>
        )}
      </div>

      {/* Thanh 2 Tab rõ ràng */}
      <div
        role="tablist"
        aria-label="Khu vực trợ giúp"
        className="flex items-center gap-2 border-b border-slate-200/80 pb-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "faq"}
          onClick={() => switchTab("faq")}
          onKeyDown={(e) => handleTabKeyDown(e, "faq")}
          className={`inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            activeTab === "faq"
              ? "bg-blue-700 text-white"
              : "bg-white/70 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
          }`}
        >
          Câu hỏi thường gặp (FAQ)
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "tickets"}
          onClick={() => switchTab("tickets")}
          onKeyDown={(e) => handleTabKeyDown(e, "tickets")}
          className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            activeTab === "tickets"
              ? "bg-blue-700 text-white"
              : "bg-white/70 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
          }`}
        >
          <span>Yêu cầu hỗ trợ của tôi</span>
          {isAuthenticated && ticketsOpenCount > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                activeTab === "tickets" ? "bg-blue-800 text-white" : "bg-amber-100 text-amber-800"
              }`}
            >
              {ticketsOpenCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1 — FAQ */}
      {activeTab === "faq" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="border-b border-slate-200/80 p-4 sm:p-5">
            <div className="relative max-w-xl">
              <label htmlFor="faq-search-input" className="sr-only">
                Tìm kiếm câu hỏi thường gặp
              </label>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={faqSearchRef}
                id="faq-search-input"
                type="text"
                value={faqSearch}
                onChange={(e) => setFaqSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") {
                    if (faqSearch) setFaqSearch("");
                    else e.currentTarget.blur();
                  }
                }}
                placeholder="Tìm theo từ khóa (thanh toán QR, tiến độ video, AI, chứng chỉ)..."
                className="liquid-glass-input h-10 w-full rounded-md pr-16 pl-9 text-sm text-slate-900 placeholder:text-slate-500"
              />
              {faqSearch ? (
                <button
                  type="button"
                  onClick={() => {
                    setFaqSearch("");
                    faqSearchRef.current?.focus();
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                >
                  ×
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-slate-300 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 sm:inline-block">
                  /
                </kbd>
              )}
            </div>
          </div>

          {faqError && (
            <div className="p-4 sm:p-5">
              <AlertMessage variant="error" message={faqError} />
            </div>
          )}

          {faqLoading ? (
            <div className="space-y-4 p-5">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-slate-200/80" />
                  <div className="h-11 w-full animate-pulse rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : filteredFaqGroups.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                Không tìm thấy câu hỏi phù hợp
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Bạn có thể đổi từ khóa hoặc gửi yêu cầu hỗ trợ trực tiếp cho Quản trị viên.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setFaqSearch("")}
                  className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Xóa từ khóa
                </button>
                <button
                  type="button"
                  onClick={() => switchTab("tickets")}
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Gửi yêu cầu hỗ trợ
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {filteredFaqGroups.map((group) => (
                <div key={group.category} className="p-4 sm:p-5">
                  <h2 className="font-heading text-base font-semibold text-slate-900">
                    {group.categoryLabel}
                  </h2>
                  <div className="mt-3 divide-y divide-slate-200/75 border-t border-slate-200/75">
                    {group.items.map((item) => {
                      const isExpanded = Boolean(openFaqIds[item.id] || faqSearch.trim());
                      return (
                        <div key={item.id}>
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleFaq(item.id)}
                            className="flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left text-sm font-medium text-slate-900 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            <span>{item.question}</span>
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2}
                              className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 ${
                                isExpanded ? "rotate-180 text-blue-700" : ""
                              }`}
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                            </svg>
                          </button>
                          {isExpanded && (
                            <div className="pb-3.5 pr-6 text-sm leading-relaxed text-slate-700">
                              {item.answer}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2 — YÊU CẦU HỖ TRỢ CỦA TÔI */}
      {activeTab === "tickets" && (
        <>
          {!authLoading && !isAuthenticated ? (
            <section className="liquid-glass rounded-lg px-5 py-12 text-center">
              <h2 className="font-heading text-lg font-semibold text-slate-900">
                Đăng nhập để gửi và theo dõi phiếu hỗ trợ
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-700">
                Vui lòng đăng nhập tài khoản học viên để tạo yêu cầu hỗ trợ gắn với khóa học/đơn hàng của bạn và nhận phản hồi trực tiếp từ Quản trị viên.
              </p>
              <div className="mt-5 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => switchTab("faq")}
                  className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Xem FAQ
                </button>
                <Link
                  href={loginRedirectHref}
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Đăng nhập ngay
                </Link>
              </div>
            </section>
          ) : (
            <section className="liquid-glass overflow-hidden rounded-lg">
              {ticketsError && (
                <div className="border-b border-slate-200/80 p-4">
                  <AlertMessage variant="error" message={ticketsError} />
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-slate-200/80">
                {/* Cột trái: Danh sách phiếu của học viên */}
                <div
                  className={`flex flex-col lg:col-span-5 ${
                    mobileDetailOpen && selectedTicket ? "hidden lg:flex" : "flex"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 p-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { value: "", label: "Tất cả" },
                          { value: "Open", label: "Chờ tiếp nhận" },
                          { value: "InProgress", label: "Đang xử lý" },
                          { value: "Resolved", label: "Đã giải quyết" },
                        ] as Array<{ value: SupportTicketStatus | ""; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.value || "all"}
                          type="button"
                          onClick={() => setStatusFilter(opt.value)}
                          className={`h-8 rounded-md px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                            statusFilter === opt.value
                              ? "bg-blue-700 text-white"
                              : "border border-slate-200 bg-white/80 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-[560px] flex-1 divide-y divide-slate-200/75 overflow-y-auto">
                    {ticketsLoading && tickets.length === 0 ? (
                      <div className="space-y-3 p-4">
                        {[1, 2, 3].map((idx) => (
                          <div key={idx} className="space-y-2">
                            <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200/80" />
                            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200/80" />
                            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                          </div>
                        ))}
                      </div>
                    ) : tickets.length === 0 ? (
                      <div className="px-5 py-12 text-center">
                        <p className="font-heading text-sm font-semibold text-slate-900">
                          Bạn chưa có yêu cầu hỗ trợ nào
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Gặp vấn đề về đơn hàng, video bài giảng hay chứng chỉ? Tạo phiếu để Admin hỗ trợ ngay.
                        </p>
                        <button
                          type="button"
                          onClick={() => setCreateOpen(true)}
                          className="mt-4 inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          + Tạo yêu cầu hỗ trợ mới
                        </button>
                      </div>
                    ) : (
                      tickets.map((ticket) => {
                        const meta = STATUS_META[ticket.status] ?? STATUS_META.Open;
                        const active = ticket.id === selectedTicketId;
                        const lastMsg = ticket.messages[ticket.messages.length - 1];
                        return (
                          <button
                            key={ticket.id}
                            type="button"
                            onClick={() => {
                              setSelectedTicketId(ticket.id);
                              setMobileDetailOpen(true);
                              router.replace(`/support?tab=tickets&ticketId=${ticket.id}`, {
                                scroll: false,
                              });
                            }}
                            className={`flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
                              active
                                ? "border-l-2 border-l-blue-700 bg-blue-50/75"
                                : "hover:bg-white/70"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-blue-700">
                                {ticket.ticketCode}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="line-clamp-1 text-sm font-semibold text-slate-900">
                              {ticket.subject}
                            </p>
                            {lastMsg && (
                              <p className="line-clamp-1 text-xs text-slate-600">
                                {lastMsg.senderRole === "Admin" ? "Admin: " : "Bạn: "}
                                {lastMsg.content}
                              </p>
                            )}
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                              <span className="truncate">{getCategoryLabel(ticket.category)}</span>
                              <span className="shrink-0">{formatDateTime(ticket.updatedAt)}</span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Cột phải: Chi tiết hội thoại phiếu */}
                <div
                  className={`flex flex-col lg:col-span-7 ${
                    mobileDetailOpen && selectedTicket ? "flex" : "hidden lg:flex"
                  }`}
                >
                  {!selectedTicket ? (
                    <div className="flex min-h-[380px] flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                      <p className="font-heading text-base font-semibold text-slate-900">
                        Chọn một phiếu hỗ trợ để xem hội thoại
                      </p>
                      <p className="mt-1 max-w-sm text-sm text-slate-600">
                        Mọi phản hồi từ Quản trị viên sẽ cập nhật tự động theo thời gian thực ngay tại đây.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Header phiếu */}
                      <div className="border-b border-slate-200/80 p-4 sm:p-5">
                        <button
                          type="button"
                          onClick={() => setMobileDetailOpen(false)}
                          className="mb-2.5 inline-flex h-8 items-center text-xs font-semibold text-blue-700 hover:underline lg:hidden"
                        >
                          ← Quay lại danh sách phiếu
                        </button>

                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyTicketCode(selectedTicket.ticketCode)}
                                title="Sao chép mã phiếu hỗ trợ"
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                              >
                                <span>{selectedTicket.ticketCode}</span>
                                <span className="font-sans text-[11px] font-medium text-slate-500">
                                  (Sao chép)
                                </span>
                              </button>
                              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {getCategoryLabel(selectedTicket.category)}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                  (STATUS_META[selectedTicket.status] ?? STATUS_META.Open).className
                                }`}
                              >
                                {(STATUS_META[selectedTicket.status] ?? STATUS_META.Open).label}
                              </span>
                            </div>
                            <h2 className="font-heading mt-1.5 text-lg font-semibold text-slate-900">
                              {selectedTicket.subject}
                            </h2>
                          </div>
                        </div>

                        {(selectedTicket.courseTitle || selectedTicket.orderCode) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                            {selectedTicket.courseTitle && (
                              <span>
                                Khóa học:{" "}
                                <strong className="font-semibold text-slate-900">
                                  {selectedTicket.courseTitle}
                                </strong>
                              </span>
                            )}
                            {selectedTicket.orderCode && (
                              <span>
                                Mã đơn:{" "}
                                <strong className="font-mono font-semibold text-slate-900">
                                  {selectedTicket.orderCode}
                                </strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Luồng tin nhắn */}
                      <div
                        ref={messagesContainerRef}
                        className="max-h-[420px] min-h-[260px] flex-1 space-y-3 overflow-y-auto p-4 sm:p-5"
                      >
                        {selectedTicket.messages.map((msg) => {
                          const isAdmin = msg.senderRole === "Admin";
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isAdmin ? "items-start" : "items-end"}`}
                            >
                              <div
                                className={`max-w-[90%] rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${
                                  isAdmin
                                    ? "border-slate-200 bg-white text-slate-900"
                                    : "border-blue-200/80 bg-blue-50/85 text-slate-900"
                                }`}
                              >
                                <div className="mb-1 flex items-center gap-2 text-[11px]">
                                  <span
                                    className={`font-semibold ${
                                      isAdmin ? "text-blue-700" : "text-slate-900"
                                    }`}
                                  >
                                    {isAdmin ? `${msg.senderName} (Quản trị viên)` : "Bạn"}
                                  </span>
                                  <span className="text-slate-500 tabular-nums">
                                    {formatDateTime(msg.createdAt)}
                                  </span>
                                </div>
                                <p className="whitespace-pre-line text-slate-800">{msg.content}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Khung trả lời của học viên */}
                      <div className="border-t border-slate-200/80 bg-white/60 p-4">
                        {selectedTicket.status === "Closed" ? (
                          <p className="text-xs text-slate-600">
                            Phiếu hỗ trợ này đã đóng. Nếu phát sinh vấn đề mới, bạn hãy bấm{" "}
                            <button
                              type="button"
                              onClick={() => setCreateOpen(true)}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              Tạo yêu cầu hỗ trợ mới
                            </button>
                            .
                          </p>
                        ) : (
                          <form onSubmit={submitReply} className="space-y-2.5">
                            <label htmlFor="student-ticket-reply" className="sr-only">
                              Nhập phản hồi bổ sung
                            </label>
                            <textarea
                              id="student-ticket-reply"
                              rows={3}
                              maxLength={3000}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing) return;
                                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                  e.preventDefault();
                                  void submitReply();
                                }
                              }}
                              placeholder="Nhập thông tin bổ sung hoặc câu hỏi tiếp theo cho Quản trị viên... (Ctrl+Enter để gửi)"
                              className="liquid-glass-input w-full rounded-md px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-500">
                                Nhấn Ctrl+Enter để gửi nhanh
                              </span>
                              <button
                                type="submit"
                                disabled={replySending || !replyText.trim()}
                                className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                              >
                                {replySending ? "Đang gửi..." : "Gửi phản hồi"}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* Modal Tạo Yêu cầu Hỗ trợ Mới */}
      {createOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div
            aria-hidden="true"
            onClick={() => {
              setCreateOpen(false);
              createTriggerRef.current?.focus();
            }}
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-ticket-title"
            className="liquid-glass-elevated relative z-10 flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200/95"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
              <h2
                id="create-ticket-title"
                className="font-heading text-lg font-semibold text-slate-900"
              >
                Tạo yêu cầu hỗ trợ mới
              </h2>
              <button
                type="button"
                aria-label="Đóng hộp thoại"
                onClick={() => {
                  setCreateOpen(false);
                  createTriggerRef.current?.focus();
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={submitCreateTicket}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void submitCreateTicket();
                }
              }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {createError && <AlertMessage variant="error" message={createError} />}

                <div>
                  <label
                    htmlFor="ticket-category"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Chủ đề hỗ trợ <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="ticket-category"
                    value={createCategory}
                    onChange={(e) => setCreateCategory(e.target.value as SupportTicketCategory)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ticket-subject"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Tiêu đề yêu cầu <span className="text-red-600">*</span>
                  </label>
                  <input
                    ref={subjectInputRef}
                    id="ticket-subject"
                    type="text"
                    required
                    maxLength={200}
                    value={createSubject}
                    onChange={(e) => setCreateSubject(e.target.value)}
                    placeholder="Ví dụ: Đã thanh toán QR nhưng chưa mở khóa học"
                    className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="ticket-course"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Khóa học liên quan (tùy chọn)
                    </label>
                    <select
                      id="ticket-course"
                      value={createCourseId}
                      onChange={(e) => setCreateCourseId(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    >
                      <option value="">Không chọn</option>
                      {myCourses.map((c) => (
                        <option key={c.courseId} value={String(c.courseId)}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ticket-order"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Đơn hàng liên quan (tùy chọn)
                    </label>
                    <select
                      id="ticket-order"
                      value={createOrderCode}
                      onChange={(e) => setCreateOrderCode(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    >
                      <option value="">Không chọn</option>
                      {myOrders.map((o) => (
                        <option key={o.orderId} value={o.orderCode}>
                          {o.orderCode} ({o.courseTitle})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ticket-content"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Mô tả chi tiết vấn đề <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="ticket-content"
                    required
                    rows={4}
                    maxLength={3000}
                    value={createContent}
                    onChange={(e) => setCreateContent(e.target.value)}
                    placeholder="Mô tả rõ tình huống bạn gặp phải để Quản trị viên hỗ trợ nhanh nhất..."
                    className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              </div>

              {/* Footer: Hủy bên trái, Gửi yêu cầu ngoài cùng bên phải */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    createTriggerRef.current?.focus();
                  }}
                  className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-60"
                >
                  {creating ? "Đang gửi..." : "Gửi yêu cầu hỗ trợ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SupportPage() {
  return (
    <Suspense
      fallback={
        <div className="liquid-glass rounded-lg p-6">
          <div className="h-6 w-56 animate-pulse rounded bg-slate-200/80" />
          <div className="mt-4 h-40 w-full animate-pulse rounded bg-slate-100" />
        </div>
      }
    >
      <SupportCenterContent />
    </Suspense>
  );
}
