"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Footer } from "./Footer";
import { MascotPreloader } from "./MascotPreloader";
import { Navbar } from "./Navbar";
import { StudentRealtimeToaster } from "./StudentRealtimeToaster";
import { AiAssistantWidget } from "./support/AiAssistantWidget";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isLoading } = useAuth();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAuthRoute =
    pathname === "/login" ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/forgot-password");

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  if (isAdminRoute) {
    return (
      <Suspense
        fallback={
          <MascotPreloader
            fullScreen
            canvasClass="bg-app-canvas"
            label="Đang tải khu vực quản trị..."
          />
        }
      >
        {children}
      </Suspense>
    );
  }

  return (
    <div
      className={`fixed inset-0 flex flex-col overflow-clip print:static print:h-auto print:overflow-visible ${
        isAuthRoute ? "bg-auth-canvas" : "bg-student-canvas"
      }`}
    >
      <Navbar />
      <div
        ref={scrollContainerRef}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto print:overflow-visible"
      >
        <main
          className={
            isAuthRoute
              ? "flex w-full flex-1 items-center justify-center px-4 py-3 sm:px-6 sm:py-4"
              : "mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8"
          }
        >
          <Suspense fallback={<MascotPreloader label="Đang tải nội dung..." />}>
            {children}
          </Suspense>
        </main>
        <Footer />
      </div>

      {!isAuthRoute && <StudentRealtimeToaster />}
      {!isAuthRoute && <AiAssistantWidget />}

      {isLoading && (
        <MascotPreloader
          fullScreen
          canvasClass={isAuthRoute ? "bg-auth-canvas" : "bg-student-canvas"}
          label="Đang tải English Lab AI..."
        />
      )}
    </div>
  );
}
