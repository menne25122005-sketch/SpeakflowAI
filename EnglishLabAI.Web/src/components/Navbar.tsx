"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated, isAdmin, isStudent, isLoading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive(href)
        ? "bg-indigo-50 text-indigo-700"
        : "text-slate-700 hover:bg-slate-100 hover:text-indigo-700"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-900 to-indigo-600 text-sm font-bold text-white shadow-sm">
              SF
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-indigo-950">
                SpeakFlow AI
              </span>
              <span className="hidden text-[11px] text-slate-500 sm:block">
                Video LMS &amp; AI Assessment
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            <Link href="/" className={navLinkClass("/")}>
              Trang chủ
            </Link>
            <Link href="/courses" className={navLinkClass("/courses")}>
              Khóa học
            </Link>
            {isStudent && (
              <>
                <Link href="/my-courses" className={navLinkClass("/my-courses")}>
                  Khóa học của tôi
                </Link>
                <Link href="/learning-history" className={navLinkClass("/learning-history")}>
                  Lịch sử học tập
                </Link>
              </>
            )}
            {isAdmin && (
              <Link href="/admin" className={navLinkClass("/admin")}>
                Quản trị
              </Link>
            )}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {isLoading ? (
            <div className="h-9 w-28 animate-pulse rounded-lg bg-slate-100" />
          ) : isAuthenticated && user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 shadow-2xs transition hover:border-indigo-300 hover:bg-slate-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-800">
                  {user.fullName.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[150px] truncate">{user.fullName}</span>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {user.role === "Admin" ? "Admin" : "Học viên"}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <p className="truncate text-sm font-semibold text-slate-900">{user.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                  </div>
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Hồ sơ cá nhân
                  </Link>
                  {isStudent && (
                    <>
                      <Link
                        href="/my-courses"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Khóa học của tôi
                      </Link>
                      <Link
                        href="/my-orders"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Đơn hàng của tôi
                      </Link>
                      <Link
                        href="/my-certificates"
                        onClick={() => setMenuOpen(false)}
                        className="block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                      >
                        Chứng chỉ của tôi
                      </Link>
                    </>
                  )}
                  {isAdmin && (
                    <Link
                      href="/admin"
                      onClick={() => setMenuOpen(false)}
                      className="block rounded-lg px-3 py-2 text-sm text-indigo-700 font-medium hover:bg-indigo-50"
                    >
                      Khu vực Quản trị
                    </Link>
                  )}
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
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
                className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-800"
              >
                Đăng ký
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Mở menu điều hướng"
          className="rounded-lg border border-slate-200 p-2 text-slate-700 md:hidden"
        >
          {mobileOpen ? "✕" : "☰"}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            <Link href="/" onClick={() => setMobileOpen(false)} className={navLinkClass("/")}>
              Trang chủ
            </Link>
            <Link href="/courses" onClick={() => setMobileOpen(false)} className={navLinkClass("/courses")}>
              Khóa học
            </Link>
            {isStudent && (
              <>
                <Link href="/my-courses" onClick={() => setMobileOpen(false)} className={navLinkClass("/my-courses")}>
                  Khóa học của tôi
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
            {isAdmin && (
              <Link href="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass("/admin")}>
                Quản trị hệ thống
              </Link>
            )}
            <div className="mt-2 border-t border-slate-100 pt-2">
              {isAuthenticated && user ? (
                <div className="flex flex-col gap-1">
                  <Link href="/profile" onClick={() => setMobileOpen(false)} className={navLinkClass("/profile")}>
                    Hồ sơ cá nhân ({user.fullName})
                  </Link>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    className="rounded-lg px-3 py-2 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    Đăng xuất
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 rounded-lg border border-indigo-200 px-3 py-2 text-center text-sm font-semibold text-indigo-700"
                  >
                    Đăng nhập
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 rounded-lg bg-indigo-700 px-3 py-2 text-center text-sm font-semibold text-white"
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
