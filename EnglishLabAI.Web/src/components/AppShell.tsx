"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Footer } from "./Footer";
import { MascotPreloader } from "./MascotPreloader";
import { Navbar } from "./Navbar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isLoading } = useAuth();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAuthRoute = pathname === "/login" || pathname.startsWith("/register");

  if (isLoading) {
    return (
      <MascotPreloader
        fullScreen
        label={isAdminRoute ? "Đang tải khu vực quản trị..." : "Đang tải SpeakFlow AI..."}
      />
    );
  }

  if (isAdminRoute) {
    return (
      <Suspense fallback={<MascotPreloader fullScreen label="Đang tải khu vực quản trị..." />}>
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
        <Suspense fallback={<MascotPreloader label="Đang tải nội dung..." />}>
          {children}
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
