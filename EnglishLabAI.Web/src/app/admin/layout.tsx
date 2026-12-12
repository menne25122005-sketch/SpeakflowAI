"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import {
  AdminDropdown,
  AdminToastProvider,
  IconAward,
  IconBell,
  IconBookOpen,
  IconCategories,
  IconChart,
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconDashboard,
  IconExternalLink,
  IconLogout,
  IconMenu,
  IconOrders,
  IconPanelLeft,
  IconPrograms,
  IconQuestionBank,
  IconQuiz,
  IconShield,
  IconSparkles,
  IconUser,
  IconUsers,
} from "@/components/admin";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime } from "@/lib/format";
import { adminService } from "@/services";
import type { AdminDashboardResponse } from "@/types";

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  icon: (props: { className?: string }) => ReactNode;
  badgeKey?: "pendingAiDrafts";
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Tổng quan & Đào tạo",
    items: [
      {
        href: "/admin",
        label: "Dashboard tổng quan",
        exact: true,
        icon: (p) => <IconDashboard {...p} />,
      },
      {
        href: "/admin/programs",
        label: "Quản lý chương trình học",
        icon: (p) => <IconPrograms {...p} />,
      },
      {
        href: "/admin/courses",
        label: "Quản lý khóa học",
        icon: (p) => <IconBookOpen {...p} />,
      },
      {
        href: "/admin/categories",
        label: "Quản lý danh mục",
        icon: (p) => <IconCategories {...p} />,
      },
      {
        href: "/admin/users",
        label: "Quản lý học viên",
        icon: (p) => <IconUsers {...p} />,
      },
    ],
  },
  {
    title: "Đánh giá & AI Gemini",
    items: [
      {
        href: "/admin/questions",
        label: "Ngân hàng câu hỏi",
        icon: (p) => <IconQuestionBank {...p} />,
      },
      {
        href: "/admin/ai-questions",
        label: "Quản lý AI",
        icon: (p) => <IconSparkles {...p} />,
        badgeKey: "pendingAiDrafts",
      },
      {
        href: "/admin/quizzes",
        label: "Bài kiểm tra trắc nghiệm",
        icon: (p) => <IconQuiz {...p} />,
      },
    ],
  },
  {
    title: "Kinh doanh & Hệ thống",
    items: [
      {
        href: "/admin/orders",
        label: "Quản lý đơn hàng",
        icon: (p) => <IconOrders {...p} />,
      },
      {
        href: "/admin/certificates",
        label: "Quản lý chứng chỉ",
        icon: (p) => <IconAward {...p} />,
      },
      {
        href: "/admin/reports",
        label: "Báo cáo và thống kê",
        icon: (p) => <IconChart {...p} />,
      },
      {
        href: "/admin/audit-logs",
        label: "Nhật ký hệ thống",
        icon: (p) => <IconShield {...p} />,
      },
    ],
  },
];

interface BreadcrumbItem {
  label: string;
  href?: string;
}

function buildBreadcrumbs(pathname: string): { title: string; crumbs: BreadcrumbItem[] } {
  const base: BreadcrumbItem = { label: "Quản trị", href: "/admin" };

  if (pathname === "/admin") {
    return { title: "Dashboard tổng quan", crumbs: [base, { label: "Tổng quan" }] };
  }
  if (pathname === "/admin/programs") {
    return { title: "Quản lý chương trình học", crumbs: [base, { label: "Chương trình học" }] };
  }
  if (pathname === "/admin/courses") {
    return { title: "Quản lý khóa học", crumbs: [base, { label: "Khóa học" }] };
  }
  if (pathname === "/admin/courses/new") {
    return {
      title: "Tạo khóa học mới",
      crumbs: [base, { label: "Khóa học", href: "/admin/courses" }, { label: "Tạo mới" }],
    };
  }
  if (pathname.startsWith("/admin/courses/") && pathname.endsWith("/edit")) {
    return {
      title: "Chỉnh sửa khóa học",
      crumbs: [base, { label: "Khóa học", href: "/admin/courses" }, { label: "Chỉnh sửa" }],
    };
  }
  if (pathname.startsWith("/admin/courses/") && pathname.endsWith("/content")) {
    return {
      title: "Nội dung chương & bài học",
      crumbs: [base, { label: "Khóa học", href: "/admin/courses" }, { label: "Nội dung" }],
    };
  }
  if (pathname === "/admin/categories") {
    return { title: "Quản lý danh mục", crumbs: [base, { label: "Danh mục" }] };
  }
  if (pathname === "/admin/users") {
    return { title: "Quản lý học viên", crumbs: [base, { label: "Học viên" }] };
  }
  if (pathname.startsWith("/admin/users/")) {
    return {
      title: "Chi tiết học viên",
      crumbs: [base, { label: "Học viên", href: "/admin/users" }, { label: "Chi tiết" }],
    };
  }
  if (pathname.startsWith("/admin/questions")) {
    return { title: "Ngân hàng câu hỏi", crumbs: [base, { label: "Ngân hàng câu hỏi" }] };
  }
  if (pathname.startsWith("/admin/ai-questions")) {
    return { title: "Quản lý AI (Gemini)", crumbs: [base, { label: "Quản lý AI" }] };
  }
  if (pathname === "/admin/quizzes") {
    return { title: "Bài kiểm tra trắc nghiệm", crumbs: [base, { label: "Bài kiểm tra" }] };
  }
  if (pathname === "/admin/quizzes/new") {
    return {
      title: "Tạo bài kiểm tra mới",
      crumbs: [base, { label: "Bài kiểm tra", href: "/admin/quizzes" }, { label: "Tạo mới" }],
    };
  }
  if (pathname.startsWith("/admin/orders")) {
    return { title: "Quản lý đơn hàng", crumbs: [base, { label: "Đơn hàng" }] };
  }
  if (pathname.startsWith("/admin/certificates")) {
    return { title: "Quản lý chứng chỉ", crumbs: [base, { label: "Chứng chỉ" }] };
  }
  if (pathname.startsWith("/admin/reports")) {
    return { title: "Báo cáo và thống kê", crumbs: [base, { label: "Báo cáo & Thống kê" }] };
  }
  if (pathname.startsWith("/admin/audit-logs")) {
    return { title: "Nhật ký hệ thống", crumbs: [base, { label: "Nhật ký hệ thống" }] };
  }

  return { title: "Bảng điều khiển quản trị", crumbs: [base] };
}

function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [summary, setSummary] = useState<AdminDashboardResponse | null>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        setMobileOpen(false);
        mobileTriggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const saved = window.localStorage.getItem("speakflow_admin_sidebar_collapsed");
        if (saved === "1") setCollapsed(true);
      } catch {
        // Bỏ qua lỗi storage
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    adminService
      .getDashboardSummary()
      .then((data) => {
        if (mounted) setSummary(data);
      })
      .catch(() => {
        // Không ảnh hưởng điều hướng nếu tải thông báo nền lỗi
      });
    return () => {
      mounted = false;
    };
  }, [pathname]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("speakflow_admin_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // Bỏ qua
      }
      return next;
    });
  }

  const isActive = (href: string, exact = false) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const { title: pageTitle, crumbs } = useMemo(() => buildBreadcrumbs(pathname), [pathname]);
  const pendingAiDrafts = summary?.pendingAiDrafts ?? 0;
  const initials = (user?.fullName || "A")
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const renderSidebarContent = (isCompact: boolean, isMobile = false) => (
    <>
      {/* Brand Logo — căn giữa, kích thước lớn rõ thương hiệu */}
      <div className="relative flex h-[76px] shrink-0 items-center justify-center border-b border-slate-200/70 px-3">
        <Link
          href="/admin"
          onClick={() => setMobileOpen(false)}
          aria-label="English Lab AI — Admin Console"
          className="flex w-full items-center justify-center overflow-hidden rounded-md px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          {isCompact ? (
            <img
              src="/logo.png?v=2"
              alt="English Lab AI"
              className="h-11 w-11 shrink-0 object-contain"
            />
          ) : (
            <img
              src="/logo_text.png?v=2"
              alt="English Lab AI"
              className="h-auto max-h-[54px] w-full max-w-[216px] object-contain"
            />
          )}
        </Link>

        {isMobile && (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              mobileTriggerRef.current?.focus();
            }}
            aria-label="Đóng thanh điều hướng"
            className="absolute right-2 rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <IconClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav
        aria-label="Điều hướng quản trị"
        className="scrollbar-sidebar flex-1 space-y-3.5 overflow-y-auto px-3 py-3"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {!isCompact ? (
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-slate-700/80 uppercase">
                {group.title}
              </p>
            ) : (
              <div className="mx-auto my-2 h-px w-6 bg-slate-200/80" />
            )}

            {group.items.map((item) => {
              const active = isActive(item.href, item.exact);
              const badgeCount = item.badgeKey === "pendingAiDrafts" ? pendingAiDrafts : 0;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isCompact ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`group relative flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 lg:min-h-0 lg:py-[7px] ${
                    isCompact ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-blue-700 text-white"
                      : "text-slate-700 hover:bg-blue-50/80 hover:text-blue-700"
                  }`}
                >
                  <span
                    className={`shrink-0 transition-colors ${
                      active ? "text-white" : "text-slate-600 group-hover:text-blue-700"
                    }`}
                  >
                    {item.icon({ className: "h-4 w-4" })}
                  </span>

                  {!isCompact && <span className="min-w-0 flex-1 truncate">{item.label}</span>}

                  {!isCompact && badgeCount > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        active ? "bg-blue-800 text-white" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}

                  {isCompact && badgeCount > 0 && (
                    <span className="absolute top-1.5 right-2.5 h-2 w-2 rounded-full bg-amber-700" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer link to Public LMS */}
      <div className="shrink-0 border-t border-slate-200/70 p-3">
        <Link
          href="/"
          title={isCompact ? "Về trang chủ công khai" : undefined}
          className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50/80 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            isCompact ? "justify-center px-0" : ""
          }`}
        >
          <IconExternalLink className="h-4 w-4 shrink-0 text-slate-600" />
          {!isCompact && <span className="truncate">Về trang chủ công khai</span>}
        </Link>
      </div>
    </>
  );

  return (
    <AdminToastProvider>
      <div className="bg-app-canvas flex h-dvh overflow-hidden text-slate-900 print:h-auto print:overflow-visible">
        {/* Desktop Sidebar — Liquid Glass Transparent (cố định bên trái) */}
        <aside
          className={`liquid-glass-transparent hidden h-full shrink-0 flex-col border-y-0 border-l-0 border-r border-slate-200/70 text-slate-900 transition-all duration-200 lg:flex ${
            collapsed ? "w-20" : "w-64"
          }`}
        >
          {renderSidebarContent(collapsed, false)}
        </aside>

        {/* Mobile Drawer Sidebar — Liquid Glass */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              aria-hidden="true"
              onClick={() => {
                setMobileOpen(false);
                mobileTriggerRef.current?.focus();
              }}
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]"
            />
            <aside className="liquid-glass-elevated relative z-10 flex h-full w-64 flex-col border-y-0 border-l-0 border-r border-slate-200/80 text-slate-900">
              {renderSidebarContent(false, true)}
            </aside>
          </div>
        )}

        {/* Main Workspace — Header cố định, chỉ vùng nội dung bên dưới cuộn độc lập */}
        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden print:h-auto print:overflow-visible">
          {/* Top Header — Liquid Glass cố định không đổ bóng đè xuống nội dung */}
          <header className="liquid-glass-transparent relative z-30 flex h-[76px] shrink-0 items-center justify-between gap-4 border-x-0 border-t-0 border-b border-slate-200/75 px-4 sm:px-6 lg:px-8 print:hidden">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile Sidebar Button */}
              <button
                ref={mobileTriggerRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Mở menu quản trị"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/80 bg-white/45 text-slate-700 transition-colors hover:bg-white/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 lg:hidden"
              >
                <IconMenu className="h-4 w-4" />
              </button>

              {/* Desktop Collapse Toggle */}
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
                title={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
                className="hidden h-10 w-10 items-center justify-center rounded-md border border-white/80 bg-white/45 text-slate-700 transition-colors hover:bg-white/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 lg:inline-flex"
              >
                <IconPanelLeft className="h-4 w-4" />
              </button>

              {/* Dynamic Breadcrumb & Title */}
              <div className="min-w-0">
                <nav
                  aria-label="Breadcrumb"
                  className="hidden items-center gap-1 text-[11px] font-medium text-slate-700 sm:flex"
                >
                  {crumbs.map((c, idx) => (
                    <span key={`${c.label}-${idx}`} className="flex items-center gap-1">
                      {idx > 0 && <IconChevronRight className="h-3 w-3 text-slate-400" />}
                      {c.href ? (
                        <Link href={c.href} className="transition-colors hover:text-blue-700">
                          {c.label}
                        </Link>
                      ) : (
                        <span className="text-slate-900">{c.label}</span>
                      )}
                    </span>
                  ))}
                </nav>
                <p className="font-heading truncate text-sm font-semibold text-slate-900">{pageTitle}</p>
              </div>
            </div>

            {/* Right Actions: Notifications & Account Dropdown — đồng bộ chiều cao h-10 */}
            <div className="flex shrink-0 items-center gap-2">
              {/* Real API Notifications Popover */}
              <AdminDropdown
                widthClass="sm:w-80"
                trigger={(open) => (
                  <button
                    type="button"
                    aria-label="Thông báo hệ thống"
                    className={`relative inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      open
                        ? "border-blue-700/40 bg-blue-50/90 text-blue-700"
                        : "border-white/80 bg-white/45 text-slate-700 hover:bg-white/80 hover:text-slate-900"
                    }`}
                  >
                    <IconBell className="h-4 w-4" />
                    {pendingAiDrafts > 0 && (
                      <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-amber-700 ring-2 ring-white" />
                    )}
                  </button>
                )}
              >
                {(close) => (
                  <div>
                    <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3">
                      <span className="text-xs font-semibold text-slate-900">Thông báo &amp; Hoạt động</span>
                      {pendingAiDrafts > 0 && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          {pendingAiDrafts} AI chờ duyệt
                        </span>
                      )}
                    </div>

                    <div className="max-h-80 divide-y divide-slate-200/70 overflow-y-auto">
                      {pendingAiDrafts > 0 && (
                        <Link
                          href="/admin/ai-questions"
                          onClick={close}
                          className="block bg-amber-100/50 px-4 py-3 text-xs transition-colors hover:bg-amber-100/80"
                        >
                          <p className="font-semibold text-slate-900">
                            Có {pendingAiDrafts} câu hỏi AI đang chờ duyệt
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-700">
                            Nhấn để mở Quản lý AI và phê duyệt vào ngân hàng.
                          </p>
                        </Link>
                      )}

                      {summary && summary.recentAuditLogs.length > 0 ? (
                        summary.recentAuditLogs.slice(0, 4).map((log) => (
                          <Link
                            key={log.logId}
                            href="/admin/audit-logs"
                            onClick={close}
                            className="block px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/80"
                          >
                            <p className="font-semibold text-slate-900">
                              {log.action}{" "}
                              <span className="font-normal text-slate-700">
                                · {log.objectType}
                                {log.objectId ? ` #${log.objectId}` : ""}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-700">
                              {log.adminName} · {formatDateTime(log.createdAt)}
                            </p>
                          </Link>
                        ))
                      ) : (
                        <div className="px-4 py-6 text-center text-xs text-slate-700">
                          Chưa có thông báo hoạt động mới.
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-200/70 bg-slate-50/70 px-4 py-2.5 text-center">
                      <Link
                        href="/admin/audit-logs"
                        onClick={close}
                        className="text-xs font-semibold text-blue-700 hover:text-blue-800"
                      >
                        Xem toàn bộ nhật ký hệ thống
                      </Link>
                    </div>
                  </div>
                )}
              </AdminDropdown>

              {/* Admin Account Dropdown */}
              <AdminDropdown
                widthClass="sm:w-64"
                trigger={(open) => (
                  <button
                    type="button"
                    className={`flex h-10 items-center gap-2.5 rounded-md border px-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      open
                        ? "border-blue-700/40 bg-blue-50/90"
                        : "border-white/80 bg-white/45 hover:bg-white/80"
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-blue-700 text-[11px] font-bold text-white">
                      {initials}
                    </span>
                    {user && (
                      <div className="hidden max-w-[210px] leading-tight sm:block">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {user.fullName}
                        </p>
                        <p className="truncate text-[11px] text-slate-700">Quản trị viên</p>
                      </div>
                    )}
                    <IconChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-slate-700 sm:block" />
                  </button>
                )}
              >
                {(close) => (
                  <div>
                    {user && (
                      <div className="border-b border-slate-200/70 px-4 py-3">
                        <p className="truncate text-xs font-bold text-slate-900">{user.fullName}</p>
                        <p className="truncate text-[11px] text-slate-700">{user.email}</p>
                      </div>
                    )}
                    <div className="p-1.5">
                      <Link
                        href="/profile"
                        onClick={close}
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        <IconUser className="h-4 w-4 text-slate-500" />
                        <span>Hồ sơ cá nhân</span>
                      </Link>
                      <Link
                        href="/"
                        onClick={close}
                        className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        <IconExternalLink className="h-4 w-4 text-slate-500" />
                        <span>Xem trang chủ LMS</span>
                      </Link>
                      <div className="my-1 border-t border-slate-200/70" />
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          void handleLogout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
                      >
                        <IconLogout className="h-4 w-4" />
                        <span>Đăng xuất</span>
                      </button>
                    </div>
                  </div>
                )}
              </AdminDropdown>
            </div>
          </header>

          {/* Main Content Area — vùng cuộn độc lập bên dưới Header */}
          <div
            ref={contentScrollRef}
            className="min-h-0 flex-1 overflow-y-auto print:overflow-visible"
          >
            <main className="mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:p-8">{children}</main>
          </div>
        </div>
      </div>
    </AdminToastProvider>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute requiredRole="Admin">
      <AdminShell>{children}</AdminShell>
    </ProtectedRoute>
  );
}
