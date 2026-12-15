"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { useAuth } from "@/hooks/useAuth";
import { parseApiError } from "@/lib/format";
import { authService } from "@/services";

const OTP_LENGTH = 6;
const EMPTY_OTP = Array.from({ length: OTP_LENGTH }, () => "");

export default function RegisterPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, register } = useAuth();

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // OTP state (Step 2)
  const [otpDigits, setOtpDigits] = useState<string[]>(EMPTY_OTP);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ message: string; details: string[] } | null>(null);

  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(user.role === "Admin" ? "/admin" : "/my-courses");
    }
  }, [isLoading, isAuthenticated, user, router]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    if (step !== 2) return;
    const timer = window.setTimeout(() => {
      otpInputRefs.current[0]?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [step]);

  async function requestOtp(isResend = false) {
    setSendingOtp(true);
    setErrorInfo(null);
    if (!isResend) {
      setInfoMessage(null);
      setDevOtpHint(null);
    }

    try {
      const res = await authService.sendRegisterOtp({
        email: email.trim(),
        fullName: fullName.trim() || null,
      });
      setResendSeconds(res.resendAfterSeconds || 60);
      setInfoMessage(res.message);
      setDevOtpHint(res.devMode && res.devOtpCode ? res.devOtpCode : null);
      setOtpDigits(EMPTY_OTP);
      setStep(2);
      if (isResend) {
        window.setTimeout(() => otpInputRefs.current[0]?.focus(), 40);
      }
    } catch (err) {
      setErrorInfo(parseApiError(err, "Không thể gửi mã xác nhận về email."));
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleStep1Submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirmPassword) {
      setErrorInfo({ message: "Mật khẩu xác nhận không khớp.", details: [] });
      return;
    }
    await requestOtp(false);
  }

  async function handleStep2Submit(e: FormEvent) {
    e.preventDefault();
    const otpCode = otpDigits.join("");
    if (otpCode.length !== OTP_LENGTH) {
      setErrorInfo({
        message: "Vui lòng nhập đầy đủ mã xác nhận gồm 6 chữ số.",
        details: [],
      });
      const firstEmpty = otpDigits.findIndex((d) => !d);
      otpInputRefs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus();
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
        otpCode,
      });
      router.push("/my-courses");
    } catch (err) {
      setErrorInfo(parseApiError(err, "Xác nhận mã hoặc đăng ký tài khoản không thành công."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleOtpChange(index: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Trường hợp mobile auto-fill hoặc dán nhiều ký tự vào 1 ô
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, OTP_LENGTH).split("");
      setOtpDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < OTP_LENGTH; i += 1) {
          next[i] = chars[i] ?? "";
        }
        return next;
      });
      const focusIdx = Math.min(chars.length, OTP_LENGTH - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Backspace") {
      if (otpDigits[index]) {
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
      } else if (index > 0) {
        e.preventDefault();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleBackToStep1();
    }
  }

  function handleOtpPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    const chars = pasted.slice(0, OTP_LENGTH).split("");
    setOtpDigits(Array.from({ length: OTP_LENGTH }, (_, i) => chars[i] ?? ""));
    const nextFocus = Math.min(chars.length, OTP_LENGTH - 1);
    otpInputRefs.current[nextFocus]?.focus();
  }

  function handleBackToStep1() {
    setStep(1);
    setOtpDigits(EMPTY_OTP);
    setErrorInfo(null);
    setInfoMessage(null);
    setDevOtpHint(null);
  }

  return (
    <div className="w-full max-w-[440px]">
      <div className="liquid-glass-auth rounded-lg p-5 sm:p-6">
        <div className="mb-4 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo_text.png?v=2"
            alt="English Lab AI"
            className="mb-3 h-11 w-auto max-w-[230px] object-contain mix-blend-multiply sm:h-12"
          />
          <h1 className="font-heading text-[22px] leading-[1.3] font-semibold text-slate-900">
            {step === 1 ? "Đăng ký tài khoản học viên" : "Xác nhận địa chỉ email"}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-700 sm:text-[13px]">
            {step === 1
              ? "Tạo tài khoản miễn phí để học video, làm bài kiểm tra và nhận chứng chỉ."
              : "Nhập mã xác nhận 6 chữ số đã được gửi tới hộp thư của bạn."}
          </p>
        </div>

        {/* Chỉ báo 2 bước phẳng, gọn nhẹ */}
        <div className="mb-4 grid grid-cols-2 gap-2" aria-label="Tiến trình đăng ký">
          <div className="space-y-1">
            <div
              className={`h-1 rounded-full transition-colors ${
                step >= 1 ? "bg-blue-700" : "bg-slate-200"
              }`}
            />
            <p
              className={`text-[11px] font-medium ${
                step === 1 ? "text-blue-700" : "text-slate-600"
              }`}
            >
              1. Thông tin tài khoản
            </p>
          </div>
          <div className="space-y-1">
            <div
              className={`h-1 rounded-full transition-colors ${
                step === 2 ? "bg-blue-700" : "bg-slate-200/90"
              }`}
            />
            <p
              className={`text-[11px] font-medium ${
                step === 2 ? "text-blue-700" : "text-slate-500"
              }`}
            >
              2. Xác nhận mã email
            </p>
          </div>
        </div>

        {errorInfo && (
          <AlertMessage
            variant="error"
            message={errorInfo.message}
            details={errorInfo.details}
            className="mb-3.5"
          />
        )}

        {step === 2 && devOtpHint && (
          <AlertMessage
            variant="warning"
            message={`Chế độ local (chưa cấu hình Gmail App Password) — Mã thử nghiệm: ${devOtpHint}`}
            className="mb-3.5"
          />
        )}

        {step === 2 && infoMessage && !devOtpHint && (
          <AlertMessage variant="success" message={infoMessage} className="mb-3.5" />
        )}

        {step === 1 ? (
          <form onSubmit={handleStep1Submit} className="space-y-3">
            <div>
              <label
                htmlFor="fullName"
                className="mb-1 block text-[13px] font-medium text-slate-900"
              >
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
                className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="email"
                  className="mb-1 block text-[13px] font-medium text-slate-900"
                >
                  Email *
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  maxLength={255}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="hocvien@gmail.com"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="phoneNumber"
                  className="mb-1 block text-[13px] font-medium text-slate-900"
                >
                  Số điện thoại
                </label>
                <input
                  id="phoneNumber"
                  type="tel"
                  maxLength={20}
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Không bắt buộc"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="password"
                  className="mb-1 block text-[13px] font-medium text-slate-900"
                >
                  Mật khẩu *
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  maxLength={100}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-1 block text-[13px] font-medium text-slate-900"
                >
                  Xác nhận mật khẩu *
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-500 transition-all duration-150 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={sendingOtp}
              className="mt-1 h-10 w-full rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {sendingOtp ? "Đang gửi mã xác nhận..." : "Gửi mã xác nhận về email"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleStep2Submit} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 pb-3 text-xs text-slate-700">
              <span>
                Email nhận mã: <strong className="text-slate-900">{email.trim()}</strong>
              </span>
              <button
                type="button"
                onClick={handleBackToStep1}
                className="font-medium text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                Đổi email
              </button>
            </div>

            <div>
              <label className="mb-2 block text-[13px] font-medium text-slate-900">
                Mã xác nhận 6 chữ số *
              </label>
              <div
                className="grid grid-cols-6 gap-1.5 sm:gap-2"
                role="group"
                aria-label="Nhập mã xác nhận 6 chữ số"
              >
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? "one-time-code" : "off"}
                    maxLength={6}
                    value={digit}
                    aria-label={`Chữ số thứ ${idx + 1}`}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    className="liquid-glass-input font-heading h-12 w-full rounded-md text-center text-lg font-bold text-slate-900 tabular-nums transition-all duration-150 focus:outline-none"
                  />
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">
                Bạn có thể dán trực tiếp mã 6 số (<kbd className="font-mono">Ctrl+V</kbd>). Mã có
                hiệu lực trong 5 phút.
              </p>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-700">
              <span>Chưa nhận được email?</span>
              {resendSeconds > 0 ? (
                <span className="font-medium text-slate-500 tabular-nums">
                  Gửi lại sau {resendSeconds}s
                </span>
              ) : (
                <button
                  type="button"
                  disabled={sendingOtp}
                  onClick={() => void requestOtp(true)}
                  className="font-semibold text-blue-700 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
                >
                  {sendingOtp ? "Đang gửi lại..." : "Gửi lại mã xác nhận"}
                </button>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={handleBackToStep1}
                className="h-10 rounded-md border border-slate-200 bg-white/80 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-60"
              >
                Quay lại
              </button>
              <button
                type="submit"
                disabled={submitting || otpDigits.join("").length !== OTP_LENGTH}
                className="h-10 flex-1 rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {submitting ? "Đang xác nhận..." : "Xác nhận & Đăng ký"}
              </button>
            </div>
          </form>
        )}

        <p className="mt-4 text-center text-[13px] text-slate-700">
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
