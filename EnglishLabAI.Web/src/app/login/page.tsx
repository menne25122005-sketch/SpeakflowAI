"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { MascotPreloader } from "@/components/MascotPreloader";
import { PasswordInput } from "@/components/PasswordInput";
import { useAuth } from "@/hooks/useAuth";
import { parseApiError } from "@/lib/format";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, isLoading, login } = useAuth();

  const initialEmail = searchParams.get("email") ?? "";
  const resetSucceeded = searchParams.get("reset") === "1";

  const [email, setEmail] = useState(initialEmail);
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
    <div className="w-full max-w-[380px]">
      <div className="liquid-glass-auth rounded-lg p-5 sm:p-6">
        <div className="mb-4 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo_text.png?v=2"
            alt="English Lab AI"
            className="mb-3 h-11 w-auto max-w-[230px] object-contain mix-blend-multiply sm:h-12"
          />
          <h1 className="font-heading text-[22px] leading-[1.3] font-semibold text-slate-900">
            Đăng nhập tài khoản
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            Tiếp tục lộ trình học tiếng Anh và theo dõi tiến độ của bạn.
          </p>
        </div>

        {resetSucceeded && !errorInfo && (
          <AlertMessage
            variant="success"
            message="Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới."
            className="mb-3.5"
          />
        )}

        {errorInfo && (
          <AlertMessage
            variant="error"
            message={errorInfo.message}
            details={errorInfo.details}
            className="mb-3.5"
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="email" className="mb-1 block text-[13px] font-medium text-slate-900">
              Địa chỉ Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoFocus={!initialEmail}
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hocvien@gmail.com"
              className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label htmlFor="password" className="block text-[13px] font-medium text-slate-900">
                Mật khẩu
              </label>
              <Link
                href={
                  email.trim()
                    ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                    : "/forgot-password"
                }
                className="text-xs font-medium text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <PasswordInput
              id="password"
              required
              autoFocus={Boolean(initialEmail)}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu..."
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {submitting ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <p className="mt-4 text-center text-[13px] text-slate-700">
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
    <Suspense fallback={<MascotPreloader label="Đang tải trang đăng nhập..." />}>
      <LoginFormContent />
    </Suspense>
  );
}
