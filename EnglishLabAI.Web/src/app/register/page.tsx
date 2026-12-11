"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { BrandMascot } from "@/components/BrandMascot";
import { useAuth } from "@/hooks/useAuth";
import { parseApiError } from "@/lib/format";

export default function RegisterPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, register } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; details: string[] } | null>(null);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(user.role === "Admin" ? "/admin" : "/my-courses");
    }
  }, [isLoading, isAuthenticated, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirmPassword) {
      setErrorInfo({ message: "Mật khẩu xác nhận không khớp.", details: [] });
      return;
    }

    setSubmitting(true);
    setErrorInfo(null);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim() || null,
        password,
        confirmPassword,
      });
      router.push("/my-courses");
    } catch (err) {
      setErrorInfo(parseApiError(err, "Đăng ký tài khoản không thành công."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="liquid-glass rounded-lg p-6 sm:p-8">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex items-center gap-3">
            <BrandMascot className="h-14 w-14" alt="Mascot SpeakFlow AI" />
            <img
              src="/logo_text.png"
              alt="SpeakFlow AI"
              className="h-10 w-auto object-contain mix-blend-multiply"
            />
          </div>
          <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-slate-900">
            Đăng ký tài khoản học viên
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Tạo tài khoản miễn phí để học video, làm bài kiểm tra và nhận chứng chỉ.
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="fullName" className="mb-1 block text-sm font-medium text-slate-900">
              Họ và tên *
            </label>
            <input
              id="fullName"
              type="text"
              required
              autoFocus
              minLength={2}
              maxLength={150}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn A"
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-900">
              Email *
            </label>
            <input
              id="email"
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hocvien@example.com"
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label htmlFor="phoneNumber" className="mb-1 block text-sm font-medium text-slate-900">
              Số điện thoại (tùy chọn)
            </label>
            <input
              id="phoneNumber"
              type="tel"
              maxLength={20}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="0901234567"
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-900">
              Mật khẩu (tối thiểu 6 ký tự) *
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="mb-1 block text-sm font-medium text-slate-900">
              Xác nhận mật khẩu *
            </label>
            <input
              id="confirmPassword"
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {submitting ? "Đang đăng ký..." : "Tạo tài khoản"}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-700">
          Đã có tài khoản?{" "}
          <Link
            href="/login"
            className="font-medium text-blue-700 hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
