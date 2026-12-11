"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { BrandMascot } from "@/components/BrandMascot";
import { useAuth } from "@/hooks/useAuth";
import { parseApiError } from "@/lib/format";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading, login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; details: string[] } | null>(null);

  const rawRedirect = searchParams.get("redirect");
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
      ? rawRedirect
      : null;

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      if (safeRedirect) {
        router.replace(safeRedirect);
      } else {
        router.replace(user.role === "Admin" ? "/admin" : "/my-courses");
      }
    }
  }, [isLoading, isAuthenticated, user, safeRedirect, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorInfo(null);
    try {
      const profile = await login({ email: email.trim(), password });
      if (safeRedirect) {
        router.push(safeRedirect);
      } else if (profile?.role === "Admin") {
        router.push("/admin");
      } else {
        router.push("/my-courses");
      }
    } catch (err) {
      setErrorInfo(parseApiError(err, "Đăng nhập không thành công."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="liquid-glass rounded-lg p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex items-center gap-3">
            <BrandMascot className="h-14 w-14" alt="Mascot SpeakFlow AI" />
            <img
              src="/logo_text.png"
              alt="SpeakFlow AI"
              className="h-10 w-auto object-contain mix-blend-multiply"
            />
          </div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900">
            Đăng nhập tài khoản
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tiếp tục lộ trình học tiếng Anh và theo dõi tiến độ của bạn.
          </p>
        </div>

        {errorInfo && (
          <AlertMessage
            variant="error"
            message={errorInfo.message}
            details={errorInfo.details}
            className="mb-4"
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-900">
              Địa chỉ Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hocvien@example.com"
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-900">
              Mật khẩu
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu..."
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {submitting ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-700">
          Chưa có tài khoản học viên?{" "}
          <Link
            href="/register"
            className="font-medium text-blue-700 hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md py-12 text-center text-sm text-slate-700">
          Đang tải trang đăng nhập...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
