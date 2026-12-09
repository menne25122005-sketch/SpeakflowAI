"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/hooks/useAuth";

function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isActive = (href: string, exact = false) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const navItemClass = (active: boolean) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
      active
        ? "bg-indigo-600 text-white shadow-xs"
        : "text-slate-300 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <div className="flex min-h-screen bg-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-indigo-950 text-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-xs font-bold">
              SF
            </span>
            <span className="text-sm font-bold tracking-tight">SpeakFlow AI · Admin</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-slate-300 lg:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="space-y-1.5 p-4">
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
            Quản trị hệ thống
          </div>
          <Link
            href="/admin"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin", true))}
          >
            Dashboard tổng quan
          </Link>
          <Link
            href="/admin/courses"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin/courses"))}
          >
            Quản lý khóa học
          </Link>
          <Link
            href="/admin/users"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin/users"))}
          >
            Quản lý học viên
          </Link>
          <Link
            href="/admin/questions"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin/questions"))}
          >
            Ngân hàng câu hỏi &amp; AI Gemini
          </Link>
          <Link
            href="/admin/quizzes"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin/quizzes"))}
          >
            Bài kiểm tra trắc nghiệm
          </Link>
          <Link
            href="/admin/orders"
            onClick={() => setSidebarOpen(false)}
            className={navItemClass(isActive("/admin/orders"))}
          >
            Đơn hàng &amp; Chứng chỉ PDF
          </Link>

          <div className="my-3 border-t border-white/10" />
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium text-indigo-200 transition hover:bg-white/10 hover:text-white"
          >
            ← Về trang chủ công khai
          </Link>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-2xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 lg:hidden"
            >
              ☰
            </button>
            <span className="text-sm font-semibold text-slate-800">
              Bảng điều khiển quản trị SpeakFlow AI
            </span>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-slate-900">{user.fullName}</p>
                <p className="text-[11px] text-slate-500">{user.email}</p>
              </div>
            )}
            <Link
              href="/profile"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hồ sơ
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Đăng xuất
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute requiredRole="Admin">
      <AdminShell>{children}</AdminShell>
    </ProtectedRoute>
  );
}
