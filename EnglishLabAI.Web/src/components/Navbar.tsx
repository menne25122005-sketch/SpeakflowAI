"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, isAdmin, isStudent, isLoading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      setMenuOpen(false);
      setMobileOpen(false);
      router.push("/");
    } finally {
      setLoggingOut(false);
    }
  }

  const navLinkClass = (href: string) =>
    `inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 md:min-h-0 ${
      isActive(href)
        ? "bg-blue-50 text-blue-700"
        : "text-slate-700 hover:bg-slate-100/80 hover:text-blue-700"
    }`;

  return (
    <header className="liquid-glass-transparent relative z-40 shrink-0 border-x-0 border-t-0 border-b border-slate-200/75 print:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1.5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            aria-label="English Lab AI — Trang chủ"
            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            <img
              src="/logo.png?v=2"
              alt="English Lab AI"
              className="h-10 w-10 object-contain sm:hidden"
            />
            <img
              src="/logo_text.png?v=2"
              alt="English Lab AI"
              className="hidden h-10 w-auto object-contain sm:block lg:h-11"
            />
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1 md:flex">
            <Link href="/" className={navLinkClass("/")}>
              Trang chủ
            </Link>
            <Link href="/courses" className={navLinkClass("/courses")}>
              Khóa học
            </Link>
            {!isAuthenticated && (
              <Link href="/about" className={navLinkClass("/about")}>
                Về chúng tôi
              </Link>
            )}
            {isStudent && (
              <>
                <Link href="/my-courses" className={navLinkClass("/my-courses")}>
                  Khóa học của tôi
                </Link>
                <Link href="/my-exams" className={navLinkClass("/my-exams")}>
                  Thi &amp; Ôn luyện
                </Link>
                <Link href="/learning-history" className={navLinkClass("/learning-history")}>
                  Lịch sử học tập
                </Link>
              </>
            )}
            <Link href="/support" className={navLinkClass("/support")}>
              Trợ giúp
            </Link>
            {isAdmin && (
              <Link href="/admin" className={navLinkClass("/admin")}>
                Quản trị
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-2.5 md:flex">
          {isLoading ? (
            <div className="h-9 w-28 animate-pulse rounded-md bg-slate-200/70" />
          ) : isAuthenticated && user ? (
            <div ref={menuContainerRef} className="relative">
              <button
                ref={menuTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-md border border-slate-200/90 bg-white/80 px-3 py-1.5 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
                  {user.fullName.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[150px] truncate">{user.fullName}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] uppercase ${
                    user.role === "Admin"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {user.role === "Admin" ? "ADMIN" : "Học viên"}
                </span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="liquid-glass-elevated absolute right-0 mt-2 w-56 rounded-lg border border-slate-200/80 p-1.5"
                >
                  <div className="border-b border-slate-200/70 px-3 py-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
                    <p className="truncate text-xs text-slate-700">{user.email}</p>
                  </div>
                  <Link
                    href="/profile"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                  >
                    Hồ sơ cá nhân
                  </Link>
                  {isStudent && (
                    <>
                      <Link
                        href="/my-courses"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Khóa học của tôi
                      </Link>
                      <Link
                        href="/my-exams"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Thi &amp; Ôn luyện
                      </Link>
                      <Link
                        href="/my-orders"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Đơn hàng của tôi
                      </Link>
                      <Link
                        href="/my-certificates"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Chứng chỉ của tôi
                      </Link>
                      <Link
                        href="/support?tab=tickets"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-md px-3 py-2 text-sm text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Phiếu hỗ trợ của tôi
                      </Link>
                    </>
                  )}
                  {isAdmin && (
                    <Link
                      href="/admin"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-md px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50"
                    >
                      Khu vực Quản trị
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    className="mt-1 w-full rounded-md px-3 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    {loggingOut ? "Đang đăng xuất..." : "Đăng xuất"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-md border border-slate-200 bg-white/80 px-4 py-2 text-sm font-medium text-slate-900 transition-colors duration-150 hover:border-blue-700/40 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
              >
                Đăng ký
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
          aria-expanded={mobileOpen}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 bg-white/80 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 md:hidden"
        >
          {mobileOpen ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="liquid-glass-elevated border-t border-slate-200/80 px-4 py-3 md:hidden">
          <nav aria-label="Điều hướng di động" className="flex flex-col gap-1">
            <Link href="/" onClick={() => setMobileOpen(false)} className={navLinkClass("/")}>
              Trang chủ
            </Link>
            <Link href="/courses" onClick={() => setMobileOpen(false)} className={navLinkClass("/courses")}>
              Khóa học
            </Link>
            <Link href="/about" onClick={() => setMobileOpen(false)} className={navLinkClass("/about")}>
              Về chúng tôi
            </Link>
            {isStudent && (
              <>
                <Link href="/my-courses" onClick={() => setMobileOpen(false)} className={navLinkClass("/my-courses")}>
                  Khóa học của tôi
                </Link>
                <Link href="/my-exams" onClick={() => setMobileOpen(false)} className={navLinkClass("/my-exams")}>
                  Thi &amp; Ôn luyện
                </Link>
                <Link
                  href="/learning-history"
                  onClick={() => setMobileOpen(false)}
                  className={navLinkClass("/learning-history")}
                >
                  Lịch sử học tập
                </Link>
                <Link
                  href="/my-orders"
                  onClick={() => setMobileOpen(false)}
                  className={navLinkClass("/my-orders")}
                >
                  Đơn hàng của tôi
                </Link>
                <Link
                  href="/my-certificates"
                  onClick={() => setMobileOpen(false)}
                  className={navLinkClass("/my-certificates")}
                >
                  Chứng chỉ của tôi
                </Link>
              </>
            )}
            <Link href="/support" onClick={() => setMobileOpen(false)} className={navLinkClass("/support")}>
              Trợ giúp &amp; Hỗ trợ
            </Link>
            {isAdmin && (
              <Link href="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass("/admin")}>
                Quản trị hệ thống
              </Link>
            )}
            <div className="mt-2 border-t border-slate-200/70 pt-2">
              {isAuthenticated && user ? (
                <div className="flex flex-col gap-1">
                  <Link href="/profile" onClick={() => setMobileOpen(false)} className={navLinkClass("/profile")}>
                    Hồ sơ cá nhân ({user.fullName})
                  </Link>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    className="min-h-11 rounded-md px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Đăng xuất
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-md border border-slate-200 bg-white px-3 text-center text-sm font-medium text-slate-900"
                  >
                    Đăng nhập
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-blue-700 px-3 text-center text-sm font-medium text-white"
                  >
                    Đăng ký
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
