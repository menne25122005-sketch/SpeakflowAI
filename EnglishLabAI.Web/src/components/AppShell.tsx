"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Footer } from "./Footer";
import { Navbar } from "./Navbar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAuthRoute = pathname === "/login" || pathname === "/register";

  if (isAdminRoute) {
    return (
      <Suspense
        fallback={
          <div className="bg-app-canvas flex min-h-screen items-center justify-center text-sm text-slate-700">
            Đang tải khu vực quản trị...
          </div>
        }
      >
        {children}
      </Suspense>
    );
  }

  return (
    <div
      className={`flex min-h-screen flex-col ${isAuthRoute ? "bg-auth-canvas" : "bg-app-canvas"}`}
    >
      <Navbar />
      <main
        className={
          isAuthRoute
            ? "flex w-full flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-8"
            : "mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
        }
      >
        <Suspense
          fallback={
            <div className="py-12 text-center text-sm text-slate-700">Đang tải nội dung...</div>
          }
        >
          {children}
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
