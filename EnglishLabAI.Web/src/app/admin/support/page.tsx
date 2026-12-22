"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AdminBadge,
  AdminButton,
  AdminPageHeader,
  AdminSearchInput,
  type AdminBadgeVariant,
} from "@/components/admin";
import { useToast } from "@/contexts/ToastContext";
import { ADMIN_NOTIFICATION_RECEIVED_EVENT } from "@/hooks/useRealtimeNotifications";
import { formatDateTime, parseApiError } from "@/lib/format";
import { supportService } from "@/services";
import type {
  AdminSupportTicketKpi,
  RealtimeNotificationPayload,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
} from "@/types";

const CATEGORY_OPTIONS: Array<{ value: SupportTicketCategory; label: string }> = [
  { value: "Payment", label: "Thanh toán & Đơn hàng" },
  { value: "CourseVideo", label: "Video & Bài học" },
  { value: "ExamCertificate", label: "Bài thi & Chứng chỉ" },
  { value: "Account", label: "Tài khoản & Đăng nhập" },
  { value: "Other", label: "Hỗ trợ khác" },
];

const STATUS_META: Record<SupportTicketStatus, { label: string; variant: AdminBadgeVariant }> = {
  Open: { label: "Chờ tiếp nhận", variant: "amber" },
  InProgress: { label: "Đang xử lý", variant: "indigo" },
  Resolved: { label: "Đã giải quyết", variant: "emerald" },
  Closed: { label: "Đã đóng", variant: "neutral" },
};

function getCategoryLabel(category: SupportTicketCategory): string {
  return CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? "Hỗ trợ khác";
}

function AdminSupportContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const ticketIdParam = searchParams.get("ticketId");

  const [kpi, setKpi] = useState<AdminSupportTicketKpi>({
    totalCount: 0,
    openCount: 0,
    inProgressCount: 0,
    resolvedCount: 0,
  });
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | "">("");
  const [categoryFilter, setCategoryFilter] = useState<SupportTicketCategory | "">("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Master-detail selection
  const [selectedId, setSelectedId] = useState<string | null>(ticketIdParam);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(ticketIdParam));

  // Admin actions
  const [replyContent, setReplyContent] = useState("");
  const [replyNextStatus, setReplyNextStatus] = useState<SupportTicketStatus | "">("");
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!ticketIdParam) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setSelectedId(ticketIdParam);
      setMobileDetailOpen(true);
    });
    return () => {
      active = false;
    };
  }, [ticketIdParam]);

  const fetchTickets = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await supportService.getAdminTickets({
          status: statusFilter,
          category: categoryFilter,
          search: debouncedSearch,
        });
        setKpi(res.kpi);
        setTickets(res.items ?? []);
        setSelectedId((prev) => {
          if (prev && res.items.some((t) => t.id === prev)) return prev;
          if (ticketIdParam && res.items.some((t) => t.id === ticketIdParam)) return ticketIdParam;
          return res.items[0]?.id ?? null;
        });
      } catch (err) {
        if (!silent) {
          toast.error(parseApiError(err, "Không thể tải danh sách phiếu hỗ trợ.").message);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [statusFilter, categoryFilter, debouncedSearch, ticketIdParam, toast],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void fetchTickets(false);
    });
    return () => {
      active = false;
    };
  }, [fetchTickets]);

  // Real-time cập nhật ngay khi có phiếu mới hoặc học viên phản hồi
  useEffect(() => {
    const handleAdminNotification = (event: Event) => {
      const payload = (event as CustomEvent<RealtimeNotificationPayload>).detail;
      if (
        payload?.type === "SUPPORT_TICKET_CREATED" ||
        payload?.type === "SUPPORT_TICKET_REPLIED"
      ) {
        void fetchTickets(true);
      }
    };
    window.addEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleAdminNotification);
    return () =>
      window.removeEventListener(ADMIN_NOTIFICATION_RECEIVED_EVENT, handleAdminNotification);
  }, [fetchTickets]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) ?? null,
    [tickets, selectedId],
  );
  const selectedTicketMessageCount = selectedTicket?.messages.length ?? 0;

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el && selectedId && selectedTicketMessageCount > 0) {
      el.scrollTop = el.scrollHeight;
    }
  }, [selectedId, selectedTicketMessageCount]);

  const notifySidebarBadge = () => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("admin:support-tickets-changed"));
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

  const handleStatusChange = async (nextStatus: SupportTicketStatus) => {
    if (!selectedTicket || updatingStatus || selectedTicket.status === nextStatus) return;
    setUpdatingStatus(true);
    try {
      const updated = await supportService.updateAdminTicketStatus(selectedTicket.id, {
        status: nextStatus,
      });
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success(
        `Đã cập nhật phiếu ${updated.ticketCode} sang "${STATUS_META[updated.status].label}".`,
      );
      void fetchTickets(true);
      notifySidebarBadge();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể cập nhật trạng thái phiếu.").message);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleReplySubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selectedTicket || !replyContent.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      const updated = await supportService.replyAdminTicket(selectedTicket.id, {
        content: replyContent.trim(),
        status: replyNextStatus || null,
      });
      setTickets((prev) =>
        prev
          .map((t) => (t.id === updated.id ? updated : t))
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
      );
      setReplyContent("");
      setReplyNextStatus("");
      toast.success(`Đã gửi phản hồi tới học viên ${updated.studentName}.`);
      void fetchTickets(true);
      notifySidebarBadge();
    } catch (err) {
      toast.error(parseApiError(err, "Không thể gửi phản hồi.").message);
    } finally {
      setSendingReply(false);
    }
  };

  const hasActiveFilter = Boolean(statusFilter || categoryFilter || searchInput.trim());

  const kpiCards: Array<{
    key: string;
    label: string;
    value: number;
    filterValue: SupportTicketStatus | "";
    accentDot: string;
  }> = [
    { key: "total", label: "Tổng yêu cầu", value: kpi.totalCount, filterValue: "", accentDot: "bg-slate-600" },
    { key: "open", label: "Chờ tiếp nhận", value: kpi.openCount, filterValue: "Open", accentDot: "bg-amber-700" },
    { key: "inProgress", label: "Đang xử lý", value: kpi.inProgressCount, filterValue: "InProgress", accentDot: "bg-blue-700" },
    { key: "resolved", label: "Đã giải quyết", value: kpi.resolvedCount, filterValue: "Resolved", accentDot: "bg-emerald-500" },
  ];

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Hỗ trợ học viên"
        description="Tiếp nhận, phản hồi 2 chiều và cập nhật trạng thái phiếu hỗ trợ theo thời gian thực."
        actions={
          <AdminButton
            type="button"
            variant="secondary"
            size="md"
            loading={loading}
            onClick={() => void fetchTickets(false)}
          >
            Làm mới
          </AdminButton>
        }
      />

      {/* Dải 4 KPI trên 1 bề mặt .liquid-glass phẳng — vạch chia 1px đều nhau */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-2 lg:grid-cols-4">
          {kpiCards.map((item, idx) => {
            const isSelected = statusFilter === item.filterValue;
            const dividerClass = [
              idx % 2 === 0 ? "border-r border-slate-200/80" : "lg:border-r lg:border-slate-200/80",
              idx < 2 ? "border-b border-slate-200/80 lg:border-b-0" : "",
              idx === 3 ? "lg:border-r-0" : "",
            ].join(" ");

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.filterValue)}
                className={`flex flex-col items-start px-4 py-4 text-left transition-colors hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-5 ${dividerClass} ${
                  isSelected ? "bg-blue-50/55" : ""
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <span className={`h-2 w-2 rounded-full ${item.accentDot}`} aria-hidden="true" />
                  {item.label}
                </span>
                <span className="font-heading mt-1.5 text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
                  {item.value}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Master-Detail 2 cột trên 1 bề mặt .liquid-glass duy nhất */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-slate-200/80">
          {/* Cột trái: Bộ lọc & Danh sách phiếu */}
          <div
            className={`flex flex-col lg:col-span-5 ${
              mobileDetailOpen && selectedTicket ? "hidden lg:flex" : "flex"
            }`}
          >
            <div className="space-y-2.5 border-b border-slate-200/80 p-3.5">
              <AdminSearchInput
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onClear={() => setSearchInput("")}
                placeholder="Tìm mã phiếu, học viên, email, mã đơn..."
                aria-label="Tìm kiếm phiếu hỗ trợ"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="Lọc theo trạng thái"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as SupportTicketStatus | "")}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="Open">Chờ tiếp nhận</option>
                  <option value="InProgress">Đang xử lý</option>
                  <option value="Resolved">Đã giải quyết</option>
                  <option value="Closed">Đã đóng</option>
                </select>

                <select
                  aria-label="Lọc theo chủ đề"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as SupportTicketCategory | "")}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-2.5 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                >
                  <option value="">Tất cả chủ đề</option>
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {hasActiveFilter && (
                <div className="flex items-center justify-between pt-0.5 text-xs text-slate-600">
                  <span className="tabular-nums">{tickets.length} phiếu khớp bộ lọc</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("");
                      setCategoryFilter("");
                      setSearchInput("");
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Đặt lại bộ lọc
                  </button>
                </div>
              )}
            </div>

            {/* Danh sách phiếu */}
            <div className="max-h-[600px] flex-1 divide-y divide-slate-200/75 overflow-y-auto">
              {loading && tickets.length === 0 ? (
                <div className="space-y-3 p-4">
                  {[1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="space-y-2">
                      <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200/80" />
                      <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200/80" />
                      <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                    </div>
                  ))}
                </div>
              ) : tickets.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <p className="font-heading text-sm font-semibold text-slate-900">
                    Chưa có phiếu hỗ trợ nào
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Khi học viên gửi yêu cầu hỗ trợ, danh sách sẽ xuất hiện tự động tại đây.
                  </p>
                </div>
              ) : (
                tickets.map((ticket) => {
                  const meta = STATUS_META[ticket.status] ?? STATUS_META.Open;
                  const active = ticket.id === selectedId;
                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(ticket.id);
                        setMobileDetailOpen(true);
                        router.replace(`/admin/support?ticketId=${ticket.id}`, { scroll: false });
                      }}
                      className={`flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 ${
                        active
                          ? "border-l-2 border-l-blue-700 bg-blue-50/75"
                          : "hover:bg-white/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700">
                          {ticket.ticketCode}
                        </span>
                        <AdminBadge variant={meta.variant}>{meta.label}</AdminBadge>
                      </div>
                      <p className="line-clamp-1 text-sm font-semibold text-slate-900">
                        {ticket.subject}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                        <span className="truncate font-medium">{ticket.studentName}</span>
                        <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                          {formatDateTime(ticket.updatedAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{getCategoryLabel(ticket.category)}</span>
                        <span className="shrink-0 tabular-nums">
                          {ticket.messages.length} tin nhắn
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Cột phải: Chi tiết phiếu & Khung phản hồi Admin */}
          <div
            className={`flex flex-col lg:col-span-7 ${
              mobileDetailOpen && selectedTicket ? "flex" : "hidden lg:flex"
            }`}
          >
            {!selectedTicket ? (
              <div className="flex min-h-[420px] flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <p className="font-heading text-base font-semibold text-slate-900">
                  Chọn một phiếu hỗ trợ để xử lý
                </p>
                <p className="mt-1 max-w-sm text-sm text-slate-600">
                  Thông tin học viên, khóa học/đơn hàng liên quan và luồng trao đổi sẽ hiển thị tại đây.
                </p>
              </div>
            ) : (
              <>
                {/* Ticket Header & Quick Status */}
                <div className="border-b border-slate-200/80 p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() => setMobileDetailOpen(false)}
                    className="mb-2.5 inline-flex h-8 items-center text-xs font-semibold text-blue-700 hover:underline lg:hidden"
                  >
                    ← Quay lại danh sách phiếu
                  </button>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyTicketCode(selectedTicket.ticketCode)}
                          title="Sao chép mã phiếu"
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
                      </div>
                      <h2 className="font-heading mt-1.5 text-lg font-semibold text-slate-900">
                        {selectedTicket.subject}
                      </h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <label htmlFor="admin-ticket-status" className="text-xs font-medium text-slate-700">
                        Trạng thái:
                      </label>
                      <select
                        id="admin-ticket-status"
                        disabled={updatingStatus}
                        value={selectedTicket.status}
                        onChange={(e) =>
                          void handleStatusChange(e.target.value as SupportTicketStatus)
                        }
                        className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 disabled:opacity-60"
                      >
                        <option value="Open">Chờ tiếp nhận</option>
                        <option value="InProgress">Đang xử lý</option>
                        <option value="Resolved">Đã giải quyết</option>
                        <option value="Closed">Đã đóng</option>
                      </select>
                    </div>
                  </div>

                  {/* Metadata học viên & khóa học / đơn hàng */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200/70 pt-3 text-xs text-slate-700">
                    <span>
                      Học viên:{" "}
                      <strong className="font-semibold text-slate-900">
                        {selectedTicket.studentName}
                      </strong>
                    </span>
                    <span className="text-slate-600">{selectedTicket.studentEmail}</span>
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
                </div>

                {/* Luồng trao đổi */}
                <div
                  ref={messagesContainerRef}
                  className="max-h-[400px] min-h-[260px] flex-1 space-y-3 overflow-y-auto p-4 sm:p-5"
                >
                  {selectedTicket.messages.map((msg) => {
                    const isAdmin = msg.senderRole === "Admin";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isAdmin ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[90%] rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${
                            isAdmin
                              ? "border-blue-200/80 bg-blue-50/85 text-slate-900"
                              : "border-slate-200 bg-white text-slate-900"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[11px]">
                            <span
                              className={`font-semibold ${
                                isAdmin ? "text-blue-700" : "text-slate-900"
                              }`}
                            >
                              {isAdmin ? `${msg.senderName} (Admin)` : msg.senderName}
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

                {/* Khung trả lời của Admin */}
                <div className="border-t border-slate-200/80 bg-white/60 p-4">
                  <form onSubmit={handleReplySubmit} className="space-y-3">
                    <label htmlFor="admin-ticket-reply" className="sr-only">
                      Nội dung trả lời học viên
                    </label>
                    <textarea
                      id="admin-ticket-reply"
                      rows={3}
                      maxLength={3000}
                      value={replyContent}
                      onChange={(e) => setReplyContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          e.preventDefault();
                          void handleReplySubmit();
                        }
                      }}
                      placeholder="Nhập câu trả lời gửi trực tiếp tới học viên (tự động gửi thông báo SignalR & Email)... Ctrl+Enter để gửi"
                      className="liquid-glass-input w-full rounded-md px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
                    />

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="reply-next-status"
                          className="text-xs font-medium text-slate-700"
                        >
                          Sau khi gửi:
                        </label>
                        <select
                          id="reply-next-status"
                          value={replyNextStatus}
                          onChange={(e) =>
                            setReplyNextStatus(e.target.value as SupportTicketStatus | "")
                          }
                          className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                        >
                          <option value="">Tự động (Mở → Đang xử lý)</option>
                          <option value="InProgress">Đặt Đang xử lý</option>
                          <option value="Resolved">Đặt Đã giải quyết</option>
                          <option value="Closed">Đóng phiếu</option>
                        </select>
                      </div>

                      <AdminButton
                        type="submit"
                        variant="primary"
                        size="md"
                        loading={sendingReply}
                        disabled={!replyContent.trim()}
                      >
                        Gửi phản hồi
                      </AdminButton>
                    </div>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AdminSupportPage() {
  return (
    <Suspense
      fallback={
        <div className="liquid-glass rounded-lg p-6">
          <div className="h-6 w-52 animate-pulse rounded bg-slate-200/80" />
          <div className="mt-4 h-48 w-full animate-pulse rounded bg-slate-100" />
        </div>
      }
    >
      <AdminSupportContent />
    </Suspense>
  );
}
