"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { MascotPreloader } from "@/components/MascotPreloader";
import { useAuth } from "@/hooks/useAuth";
import type { UserRole } from "@/types";

interface ProtectedRouteProps {
  children: ReactNode;
  requiredRole?: UserRole;
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (!isAuthenticated) {
      const redirect = encodeURIComponent(pathname || "/");
      router.replace(`/login?redirect=${redirect}`);
      return;
    }

    if (requiredRole && user?.role !== requiredRole) {
      router.replace("/");
    }
  }, [isLoading, isAuthenticated, requiredRole, user, pathname, router]);

  if (isLoading) {
    const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
    return (
      <MascotPreloader
        fullScreen
        canvasClass={isAdminRoute ? "bg-app-canvas" : "bg-student-canvas"}
        label={isAdminRoute ? "Đang tải khu vực quản trị..." : "Đang kiểm tra phiên đăng nhập..."}
      />
    );
  }

  if (!isAuthenticated || (requiredRole && user?.role !== requiredRole)) {
    return null;
  }

  return <>{children}</>;
}
