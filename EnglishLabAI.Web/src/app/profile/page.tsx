"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { PasswordInput } from "@/components/PasswordInput";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useToast } from "@/contexts/ToastContext";
import { useAuth } from "@/hooks/useAuth";
import {
  formatCurrencyVnd,
  formatDateTime,
  getCertificateVerifyUrl,
  parseApiError,
} from "@/lib/format";
import { authService, certificateService, learningService, orderService } from "@/services";
import type {
  MyCertificatesDashboardResponse,
  MyCourseItemResponse,
  MyOrderListResponse,
} from "@/types";

type ProfileTab = "info" | "courses" | "certificates" | "orders";
type OrderFilterStatus = "ALL" | "Paid" | "Pending" | "Other";

const ORDERS_PAGE_SIZE = 8;

function getOrderStatusMeta(status: string): { label: string; badgeClass: string; dotClass: string } {
  switch (status) {
    case "Paid":
      return {
        label: "Đã thanh toán",
        badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
        dotClass: "bg-emerald-500",
      };
    case "Pending":
      return {
        label: "Chờ thanh toán",
        badgeClass: "border-amber-200 bg-amber-100 text-amber-800",
        dotClass: "bg-amber-700",
      };
    case "Failed":
      return {
        label: "Thất bại",
        badgeClass: "border-red-200 bg-red-50 text-red-700",
        dotClass: "bg-red-600",
      };
    case "Cancelled":
      return {
        label: "Đã hủy",
        badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-500",
      };
    default:
      return {
        label: status,
        badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-500",
      };
  }
}

function parseTabParam(raw: string | null): ProfileTab {
  if (raw === "courses" || raw === "certificates" || raw === "orders") {
    return raw;
  }
  return "info";
}

function ProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isStudent, refreshUser } = useAuth();
  const toast = useToast();

  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<ProfileTab>(() => parseTabParam(tabParam));

  // Profile & password forms
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<{ message: string; details: string[] } | null>(
    null,
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<{ message: string; details: string[] } | null>(
    null,
  );

  // Student learning/certificate/invoice data
  const [studentLoading, setStudentLoading] = useState(false);
  const [courses, setCourses] = useState<MyCourseItemResponse[]>([]);
  const [coursesError, setCoursesError] = useState<string | null>(null);

  const [certDashboard, setCertDashboard] = useState<MyCertificatesDashboardResponse | null>(null);
  const [certsError, setCertsError] = useState<string | null>(null);
  const [claimingCourseId, setClaimingCourseId] = useState<number | null>(null);

  const [orderData, setOrderData] = useState<MyOrderListResponse | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderFilterStatus>("ALL");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderPage, setOrderPage] = useState(1);

  const orderSearchRef = useRef<HTMLInputElement | null>(null);

  // Đồng bộ tab từ query param
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const next = parseTabParam(tabParam);
      setActiveTab(isStudent ? next : "info");
    });
    return () => {
      active = false;
    };
  }, [tabParam, isStudent]);

  // Tải song song dữ liệu Khóa học, Chứng chỉ và Hóa đơn cho Học viên
  const loadStudentHubData = useCallback(async () => {
    if (!isStudent) return;
    setStudentLoading(true);
    setCoursesError(null);
    setCertsError(null);
    setOrdersError(null);

    const [coursesRes, certsRes, ordersRes] = await Promise.allSettled([
      learningService.getMyCourses(),
      certificateService.getMyCertificates(),
      orderService.getMyOrders(),
    ]);

    if (coursesRes.status === "fulfilled") {
      setCourses(coursesRes.value ?? []);
    } else {
      setCoursesError(parseApiError(coursesRes.reason, "Không thể tải danh sách khóa học.").message);
    }

    if (certsRes.status === "fulfilled") {
      setCertDashboard(certsRes.value);
    } else {
      setCertsError(parseApiError(certsRes.reason, "Không thể tải danh sách chứng chỉ.").message);
    }

    if (ordersRes.status === "fulfilled") {
      setOrderData(ordersRes.value);
    } else {
      setOrdersError(parseApiError(ordersRes.reason, "Không thể tải danh sách hóa đơn.").message);
    }

    setStudentLoading(false);
  }, [isStudent]);

  useEffect(() => {
    if (!isStudent) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadStudentHubData();
    });
    return () => {
      active = false;
    };
  }, [isStudent, loadStudentHubData]);

  // Phím tắt `/` focus tìm kiếm hóa đơn khi đang ở tab Hóa đơn
  useEffect(() => {
    if (activeTab !== "orders") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const target = event.target as HTMLElement | null;
      const isEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        orderSearchRef.current?.focus();
        return;
      }
      if (!isEditable && event.key === "/") {
        event.preventDefault();
        orderSearchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab]);

  const switchTab = (next: ProfileTab) => {
    setActiveTab(next);
    router.replace(next === "info" ? "/profile" : `/profile?tab=${next}`, { scroll: false });
  };

  const tabOrder: ProfileTab[] = ["info", "courses", "certificates", "orders"];

  const handleTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, current: ProfileTab) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const idx = tabOrder.indexOf(current);
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const next = tabOrder[(idx + delta + tabOrder.length) % tabOrder.length];
    switchTab(next);
  };

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileError(null);
    try {
      await authService.updateProfile({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
      });
      await refreshUser();
      toast.success("Cập nhật thông tin hồ sơ thành công.");
    } catch (err) {
      const parsed = parseApiError(err, "Không thể cập nhật hồ sơ cá nhân.");
      setProfileError(parsed);
      toast.error(parsed.message);
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      setPasswordError({ message: "Mật khẩu xác nhận không khớp.", details: [] });
      return;
    }

    setPasswordSaving(true);
    setPasswordError(null);
    try {
      const res = await authService.changePassword({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      toast.success(res.message || "Đổi mật khẩu thành công.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      const parsed = parseApiError(err, "Không thể đổi mật khẩu.");
      setPasswordError(parsed);
      toast.error(parsed.message);
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  async function handleClaimCertificate(courseId: number) {
    if (claimingCourseId !== null) return;
    setClaimingCourseId(courseId);
    try {
      const res = await certificateService.claimCertificate(courseId);
      if (res.issued && res.certificate) {
        const code = res.certificate.certificateCode;
        toast.success(res.message || "Chúc mừng! Chứng chỉ English Lab AI của bạn đã được cấp.", {
          duration: 6000,
          actionLabel: "Mở xem & in PDF",
          onAction: () => router.push(`/certificates/${encodeURIComponent(code)}`),
        });
        await loadStudentHubData();
      } else {
        toast.warning(res.message || "Khóa học chưa đủ điều kiện cấp chứng chỉ.");
      }
    } catch (err) {
      toast.error(parseApiError(err, "Không thể yêu cầu cấp chứng chỉ.").message);
    } finally {
      setClaimingCourseId(null);
    }
  }

  const certificates = certDashboard?.certificates ?? [];
  const eligibleProgressCourses = useMemo(
    () => (certDashboard?.enrolledProgress ?? []).filter((c) => c.isEligible),
    [certDashboard],
  );
  const allOrders = useMemo(() => orderData?.orders ?? [], [orderData]);

  const filteredOrders = useMemo(() => {
    const kw = orderSearch.trim().toLowerCase();
    return allOrders.filter((order) => {
      if (orderStatusFilter === "Paid" && order.status !== "Paid") return false;
      if (orderStatusFilter === "Pending" && order.status !== "Pending") return false;
      if (
        orderStatusFilter === "Other" &&
        order.status !== "Failed" &&
        order.status !== "Cancelled"
      ) {
        return false;
      }
      if (!kw) return true;
      return (
        order.orderCode.toLowerCase().includes(kw) ||
        order.courseTitle.toLowerCase().includes(kw)
      );
    });
  }, [allOrders, orderStatusFilter, orderSearch]);

  const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
  const safeOrderPage = Math.min(orderPage, orderTotalPages);
  const pagedOrders = useMemo(() => {
    const start = (safeOrderPage - 1) * ORDERS_PAGE_SIZE;
    return filteredOrders.slice(start, start + ORDERS_PAGE_SIZE);
  }, [filteredOrders, safeOrderPage]);

  const validCertCount = certDashboard?.validCertificateCount ?? certificates.length;
  const totalOrdersCount = orderData?.totalOrders ?? allOrders.length;
  const totalSpent = orderData?.totalSpent ?? 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="font-heading text-[26px] leading-[1.3] font-bold text-slate-900">
          Hồ sơ cá nhân
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          {isStudent
            ? "Quản lý thông tin tài khoản, theo dõi khóa học đã đăng ký, chứng chỉ và hóa đơn thanh toán của bạn."
            : "Quản lý thông tin tài khoản và bảo mật mật khẩu đăng nhập của bạn."}
        </p>
      </div>

      {/* Header tài khoản + Dải tóm tắt (1 bề mặt Liquid Glass phẳng, 0 lồng card) */}
      <section className="liquid-glass overflow-hidden rounded-lg">
        {user && (
          <div className="flex flex-wrap items-center gap-4 px-5 py-5 sm:px-6">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                className="h-14 w-14 rounded-full border border-white/80 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-700 text-lg font-bold text-white">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-heading truncate text-[18px] leading-[1.35] font-semibold text-slate-900">
                {user.fullName}
              </h2>
              <p className="truncate text-sm text-slate-700">{user.email}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold tracking-[0.06em] uppercase ${
                    user.role === "Admin"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-blue-50 text-blue-700"
                  }`}
                >
                  {user.role === "Admin" ? "ADMIN" : "Học viên"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {user.status}
                </span>
                <span className="text-xs italic text-slate-700">
                  Ngày tạo: {formatDateTime(user.createdAt)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Dải 3 chỉ số bấm chuyển nhanh cho Học viên */}
        {isStudent && (
          <div className="grid grid-cols-3 divide-x divide-slate-200/75 border-t border-slate-200/75 bg-white/30">
            <button
              type="button"
              onClick={() => switchTab("courses")}
              className={`px-3 py-3 text-left transition-colors hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-6 sm:py-3.5 ${
                activeTab === "courses" ? "bg-blue-50/55" : ""
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-700" aria-hidden="true" />
                <span className="truncate">Khóa học</span>
              </span>
              <p className="font-heading mt-1 text-[22px] leading-tight font-bold text-slate-900 tabular-nums sm:text-[24px]">
                {studentLoading && courses.length === 0 ? "—" : courses.length}
              </p>
            </button>

            <button
              type="button"
              onClick={() => switchTab("certificates")}
              className={`px-3 py-3 text-left transition-colors hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-6 sm:py-3.5 ${
                activeTab === "certificates" ? "bg-blue-50/55" : ""
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                <span className="truncate">Chứng chỉ</span>
              </span>
              <p className="font-heading mt-1 text-[22px] leading-tight font-bold text-slate-900 tabular-nums sm:text-[24px]">
                {studentLoading && !certDashboard ? "—" : validCertCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => switchTab("orders")}
              className={`px-3 py-3 text-left transition-colors hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-6 sm:py-3.5 ${
                activeTab === "orders" ? "bg-blue-50/55" : ""
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-700" aria-hidden="true" />
                <span className="truncate">Hóa đơn</span>
              </span>
              <p className="font-heading mt-1 text-[22px] leading-tight font-bold text-slate-900 tabular-nums sm:text-[24px]">
                {studentLoading && !orderData ? "—" : totalOrdersCount}
              </p>
            </button>
          </div>
        )}
      </section>

      {/* Thanh 4 Tab cho Học viên */}
      {isStudent && (
        <div
          role="tablist"
          aria-label="Khu vực hồ sơ học viên"
          className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
        >
          {(
            [
              { key: "info", label: "Thông tin & Bảo mật" },
              { key: "courses", label: "Khóa học đã đăng ký", count: courses.length },
              { key: "certificates", label: "Chứng chỉ", count: certificates.length },
              { key: "orders", label: "Hóa đơn & Đơn hàng", count: totalOrdersCount },
            ] as Array<{ key: ProfileTab; label: string; count?: number }>
          ).map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => switchTab(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, tab.key)}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:text-sm ${
                  selected
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200/90 bg-white/75 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                <span className="truncate">{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      selected ? "bg-blue-800 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: THÔNG TIN & BẢO MẬT */}
      {activeTab === "info" && (
        <div className="liquid-glass overflow-hidden rounded-lg">
          <div className="grid divide-y divide-slate-200/75 md:grid-cols-2 md:divide-x md:divide-y-0">
            {/* Update Profile */}
            <section className="p-5 sm:p-6">
              <h2 className="font-heading mb-4 text-[16px] font-semibold text-slate-900">
                Cập nhật thông tin
              </h2>
              {profileError && (
                <AlertMessage
                  variant="error"
                  message={profileError.message}
                  details={profileError.details}
                  className="mb-4"
                />
              )}

              <form onSubmit={handleUpdateProfile} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="profile-fullname"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Họ và tên *
                  </label>
                  <input
                    id="profile-fullname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 transition-colors focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Số điện thoại
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    maxLength={20}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Không bắt buộc"
                    className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-600 transition-colors focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-avatar"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Đường dẫn ảnh đại diện (URL)
                  </label>
                  <input
                    id="profile-avatar"
                    type="url"
                    maxLength={500}
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-600 transition-colors focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:opacity-60"
                  >
                    {profileSaving ? "Đang lưu..." : "Lưu thay đổi"}
                  </button>
                </div>
              </form>
            </section>

            {/* Change Password */}
            <section className="p-5 sm:p-6">
              <h2 className="font-heading mb-4 text-[16px] font-semibold text-slate-900">
                Đổi mật khẩu
              </h2>
              {passwordError && (
                <AlertMessage
                  variant="error"
                  message={passwordError.message}
                  details={passwordError.details}
                  className="mb-4"
                />
              )}

              <form onSubmit={handleChangePassword} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="current-password"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Mật khẩu hiện tại *
                  </label>
                  <PasswordInput
                    id="current-password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Mật khẩu mới *
                  </label>
                  <PasswordInput
                    id="new-password"
                    required
                    minLength={6}
                    maxLength={100}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                  />
                </div>

                <div>
                  <label
                    htmlFor="confirm-new-password"
                    className="mb-1 block text-xs font-medium text-slate-900"
                  >
                    Xác nhận mật khẩu mới *
                  </label>
                  <PasswordInput
                    id="confirm-new-password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="h-10 rounded-md bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:opacity-60"
                  >
                    {passwordSaving ? "Đang cập nhật..." : "Đổi mật khẩu"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: KHÓA HỌC ĐÃ ĐĂNG KÝ CỦA TÔI */}
      {isStudent && activeTab === "courses" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-heading text-base font-semibold text-slate-900">
                Khóa học đã đăng ký ({courses.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-700">
                Theo dõi tiến độ học tập và mở nhanh phòng học video hoặc trung tâm thi của từng khóa.
              </p>
            </div>
            <Link
              href="/my-courses"
              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Mở trang Khóa học của tôi
            </Link>
          </div>

          {coursesError && (
            <div className="border-b border-slate-200/75 p-5">
              <AlertMessage variant="error" message={coursesError} />
            </div>
          )}

          {studentLoading && courses.length === 0 ? (
            <div className="space-y-3 p-5 sm:p-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-md bg-slate-200/70" />
              ))}
            </div>
          ) : courses.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                Bạn chưa đăng ký khóa học nào
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                Khám phá các khóa học tiếng Anh miễn phí và trả phí trên English Lab AI để bắt đầu lộ trình học của bạn.
              </p>
              <div className="mt-4">
                <Link
                  href="/courses"
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                >
                  Khám phá khóa học
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {courses.map((course) => {
                const progress = Math.min(100, Math.max(0, Math.round(course.progressPercent)));
                const isCompleted = progress >= 100;
                const targetLessonId = course.lastLessonId ?? course.nextLessonId;
                const learnHref = targetLessonId
                  ? `/learn/${course.courseId}/${targetLessonId}`
                  : `/learn/${course.courseId}`;

                return (
                  <div
                    key={course.courseId}
                    className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-white/45 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      {course.thumbnailUrl ? (
                        <img
                          src={course.thumbnailUrl}
                          alt={course.title}
                          className="h-16 w-24 shrink-0 rounded-md border border-slate-200/80 object-cover sm:h-16 sm:w-28"
                        />
                      ) : (
                        <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-blue-50 text-xs font-bold text-blue-700 sm:w-28">
                          {course.level}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {course.level}
                          </span>
                          {course.certificateCode && (
                            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Đã có chứng chỉ
                            </span>
                          )}
                        </div>

                        <Link
                          href={`/courses/${course.slug || course.courseId}`}
                          className="font-heading block truncate text-sm font-semibold text-slate-900 transition-colors hover:text-blue-700 sm:text-[15px]"
                        >
                          {course.title}
                        </Link>

                        <div className="max-w-md space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-700 tabular-nums">
                            <span>
                              Tiến độ:{" "}
                              <strong className="text-slate-900">
                                {course.completedLessons}/{course.totalLessons} bài
                              </strong>
                            </span>
                            <span
                              className={`font-semibold ${
                                isCompleted ? "text-emerald-700" : "text-blue-700"
                              }`}
                            >
                              {progress}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isCompleted ? "bg-emerald-500" : "bg-blue-700"
                              }`}
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>

                        {course.lastAccessedAt && (
                          <p className="text-[11px] text-slate-600 tabular-nums">
                            Học gần nhất: {formatDateTime(course.lastAccessedAt)}
                            {course.lastLessonTitle ? ` · ${course.lastLessonTitle}` : ""}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Link
                        href={`/my-exams?courseId=${course.courseId}`}
                        className="inline-flex h-10 items-center justify-center rounded-md border border-slate-200 bg-white/90 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Thi &amp; Ôn luyện
                      </Link>
                      {course.certificateCode && (
                        <Link
                          href={`/certificates/${encodeURIComponent(course.certificateCode)}`}
                          className="inline-flex h-10 items-center justify-center rounded-md border border-amber-200 bg-amber-100/80 px-3 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
                        >
                          Xem chứng chỉ
                        </Link>
                      )}
                      <Link
                        href={learnHref}
                        className="inline-flex h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                      >
                        {progress > 0 ? "Vào học tiếp" : "Bắt đầu học"}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CHỨNG CHỈ CỦA TÔI */}
      {isStudent && activeTab === "certificates" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 px-5 py-4 sm:px-6">
            <div>
              <h2 className="font-heading text-base font-semibold text-slate-900">
                Danh sách chứng chỉ của tôi ({certificates.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-700">
                Xem phôi chứng chỉ PDF A4, sao chép mã xác thực QR công khai hoặc nhận chứng chỉ mới khi đủ điều kiện.
              </p>
            </div>
            <Link
              href="/my-certificates"
              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Mở trang Chứng chỉ đầy đủ
            </Link>
          </div>

          {certsError && (
            <div className="border-b border-slate-200/75 p-5">
              <AlertMessage variant="error" message={certsError} />
            </div>
          )}

          {studentLoading && !certDashboard ? (
            <div className="space-y-3 p-5 sm:p-6">
              {[1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-md bg-slate-200/70" />
              ))}
            </div>
          ) : certificates.length === 0 && eligibleProgressCourses.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                Bạn chưa có chứng chỉ nào
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                Hoàn thành bài học video và đạt các bài kiểm tra bắt buộc của khóa học để được cấp chứng chỉ PDF kèm mã QR xác thực.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => switchTab("courses")}
                  className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Xem khóa học đang học
                </button>
                <Link
                  href="/my-certificates"
                  className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Kiểm tra điều kiện nhận bằng
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/75">
              {/* Chứng chỉ đã cấp */}
              {certificates.map((cert) => {
                const isValid = cert.status === "Valid";
                const verifyLink = cert.verifyUrl || getCertificateVerifyUrl(cert.certificateCode);
                return (
                  <div
                    key={cert.certificateId}
                    className="flex flex-col gap-3.5 px-5 py-4 transition-colors hover:bg-white/45 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {cert.certificateNumber && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                            Số {cert.certificateNumber}
                          </span>
                        )}
                        <span className="font-mono text-xs font-bold text-blue-700">
                          {cert.certificateCode}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {cert.courseLevel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            isValid
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isValid ? "bg-emerald-500" : "bg-red-600"
                            }`}
                          />
                          {isValid ? "Hợp lệ" : "Đã thu hồi"}
                        </span>
                      </div>

                      <p className="font-heading text-sm font-semibold text-slate-900 sm:text-[15px]">
                        {cert.certificateTitle || cert.courseTitle}
                      </p>
                      <p className="text-xs text-slate-700">
                        Khóa học: <span className="font-medium text-slate-900">{cert.courseTitle}</span>{" "}
                        · Ngày cấp:{" "}
                        <span className="tabular-nums">{formatDateTime(cert.issuedAt)}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(cert.certificateCode, "mã chứng chỉ")}
                        className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/90 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Sao chép mã
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(verifyLink, "link xác thực")}
                        className="inline-flex h-10 items-center rounded-md border border-slate-200 bg-white/90 px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                      >
                        Sao chép link
                      </button>
                      <Link
                        href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}
                        className="inline-flex h-10 items-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1"
                      >
                        Xem &amp; In PDF
                      </Link>
                    </div>
                  </div>
                );
              })}

              {/* Khóa học đã đủ điều kiện chờ nhận bằng */}
              {eligibleProgressCourses.length > 0 && (
                <div className="bg-amber-50/40 px-5 py-4 sm:px-6">
                  <p className="text-xs font-semibold text-amber-800">
                    Khóa học đã đủ điều kiện nhận chứng chỉ ({eligibleProgressCourses.length})
                  </p>
                  <div className="mt-3 divide-y divide-amber-200/70 border-t border-amber-200/70">
                    {eligibleProgressCourses.map((item) => (
                      <div
                        key={item.courseId}
                        className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="font-heading text-sm font-semibold text-slate-900">
                            {item.courseTitle}
                          </p>
                          <p className="text-xs text-slate-700 tabular-nums">
                            Hoàn thành {item.completedLessons}/{item.totalLessons} bài (
                            {item.lessonProgressPercent}%) · Đạt {item.passedQuizzes}/
                            {item.totalRequiredQuizzes} bài kiểm tra bắt buộc
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={claimingCourseId === item.courseId}
                          onClick={() => void handleClaimCertificate(item.courseId)}
                          className="inline-flex h-10 shrink-0 items-center justify-center rounded-md bg-blue-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-60"
                        >
                          {claimingCourseId === item.courseId
                            ? "Đang cấp chứng chỉ..."
                            : "Yêu cầu cấp chứng chỉ ngay"}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: HÓA ĐƠN & ĐƠN HÀNG CỦA TÔI */}
      {isStudent && activeTab === "orders" && (
        <section className="liquid-glass overflow-hidden rounded-lg">
          <div className="flex flex-col gap-3 border-b border-slate-200/75 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-heading text-base font-semibold text-slate-900">
                Hóa đơn &amp; Lịch sử thanh toán ({totalOrdersCount})
              </h2>
              <p className="mt-0.5 text-xs text-slate-700 tabular-nums">
                Tổng chi tiêu đã thanh toán:{" "}
                <strong className="text-slate-900">
                  {totalSpent > 0 ? formatCurrencyVnd(totalSpent) : "0 đ"}
                </strong>
              </p>
            </div>
            <Link
              href="/my-orders"
              className="inline-flex h-9 w-fit items-center rounded-md border border-slate-200 bg-white/85 px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-700/40 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              Mở trang Đơn hàng đầy đủ
            </Link>
          </div>

          {/* Thanh lọc hóa đơn */}
          <div className="flex flex-col gap-2.5 border-b border-slate-200/75 bg-white/30 px-5 py-3.5 sm:px-6 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "ALL", label: "Tất cả" },
                  { key: "Paid", label: "Đã thanh toán" },
                  { key: "Pending", label: "Chờ thanh toán" },
                  { key: "Other", label: "Thất bại / Đã hủy" },
                ] as Array<{ key: OrderFilterStatus; label: string }>
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setOrderStatusFilter(opt.key);
                    setOrderPage(1);
                  }}
                  className={`h-9 rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    orderStatusFilter === opt.key
                      ? "bg-blue-700 text-white"
                      : "border border-slate-200 bg-white/85 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <label htmlFor="profile-order-search" className="sr-only">
                Tìm kiếm mã hóa đơn hoặc tên khóa học
              </label>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
              >
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={orderSearchRef}
                id="profile-order-search"
                type="text"
                value={orderSearch}
                onChange={(e) => {
                  setOrderSearch(e.target.value);
                  setOrderPage(1);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape") {
                    if (orderSearch) {
                      setOrderSearch("");
                      setOrderPage(1);
                    } else {
                      e.currentTarget.blur();
                    }
                  }
                }}
                placeholder="Tìm mã hóa đơn, khóa học..."
                className="liquid-glass-input h-10 w-full rounded-md pr-12 pl-9 text-xs text-slate-900 placeholder:text-slate-500"
              />
              {orderSearch ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm hóa đơn"
                  onClick={() => {
                    setOrderSearch("");
                    setOrderPage(1);
                    orderSearchRef.current?.focus();
                  }}
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                >
                  ×
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-slate-300 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 sm:inline-block">
                  /
                </kbd>
              )}
            </div>
          </div>

          {ordersError && (
            <div className="border-b border-slate-200/75 p-5">
              <AlertMessage variant="error" message={ordersError} />
            </div>
          )}

          {studentLoading && !orderData ? (
            <div className="space-y-3 p-5 sm:p-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-md bg-slate-200/70" />
              ))}
            </div>
          ) : pagedOrders.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="font-heading text-base font-semibold text-slate-900">
                {allOrders.length === 0
                  ? "Bạn chưa có hóa đơn thanh toán nào"
                  : "Không có hóa đơn phù hợp bộ lọc"}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {allOrders.length === 0
                  ? "Khi bạn đăng ký hoặc mua khóa học trên English Lab AI, hóa đơn sẽ hiển thị tại đây."
                  : "Thử thay đổi trạng thái lọc hoặc xóa từ khóa tìm kiếm."}
              </p>
              {allOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilter("ALL");
                    setOrderSearch("");
                    setOrderPage(1);
                  }}
                  className="mt-4 inline-flex h-10 items-center rounded-md border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/75 bg-white/40 text-[11px] font-semibold tracking-[0.06em] text-slate-600 uppercase">
                    <th className="px-5 py-3">Mã hóa đơn</th>
                    <th className="px-4 py-3">Khóa học</th>
                    <th className="px-4 py-3">Thời gian</th>
                    <th className="px-4 py-3 text-right">Số tiền</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75">
                  {pagedOrders.map((order) => {
                    const meta = getOrderStatusMeta(order.status);
                    return (
                      <tr key={order.orderId} className="transition-colors hover:bg-white/45">
                        <td className="px-5 py-3.5 align-middle">
                          <button
                            type="button"
                            onClick={() => void handleCopyText(order.orderCode, "mã hóa đơn")}
                            title="Bấm để sao chép mã hóa đơn"
                            className="font-mono text-xs font-bold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                          >
                            {order.orderCode}
                          </button>
                        </td>
                        <td className="max-w-[240px] px-4 py-3.5 align-middle">
                          <Link
                            href={`/courses/${order.courseSlug || order.courseId}`}
                            className="block truncate font-medium text-slate-900 hover:text-blue-700"
                          >
                            {order.courseTitle}
                          </Link>
                          <span className="text-[11px] text-slate-600">{order.courseLevel}</span>
                        </td>
                        <td className="px-4 py-3.5 align-middle text-xs text-slate-700 tabular-nums">
                          {formatDateTime(order.paidAt || order.createdAt)}
                        </td>
                        <td className="px-4 py-3.5 text-right align-middle text-xs font-semibold text-slate-900 tabular-nums">
                          {order.totalAmount <= 0 ? "Miễn phí" : formatCurrencyVnd(order.totalAmount)}
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right align-middle">
                          <Link
                            href={`/orders/${order.orderId}`}
                            className={`inline-flex h-9 items-center justify-center rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                              order.status === "Pending"
                                ? "bg-blue-700 text-white hover:bg-blue-800"
                                : "border border-slate-200 bg-white/90 text-slate-800 hover:border-blue-700/40 hover:text-blue-700"
                            }`}
                          >
                            {order.status === "Pending" ? "Thanh toán ngay" : "Xem hóa đơn"}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Footer phân trang bắt buộc — luôn hiển thị kể cả khi có 1 trang */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/75 bg-white/40 px-5 py-3 text-xs text-slate-700">
            <span>
              Trang <strong className="text-slate-900 tabular-nums">{safeOrderPage}</strong> /{" "}
              <strong className="text-slate-900 tabular-nums">{orderTotalPages}</strong> · Tổng{" "}
              <strong className="text-slate-900 tabular-nums">{filteredOrders.length}</strong> hóa đơn
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeOrderPage <= 1}
                onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Trước
              </button>
              {Array.from({ length: orderTotalPages }, (_, idx) => idx + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setOrderPage(p)}
                  className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-xs font-semibold tabular-nums transition-colors ${
                    p === safeOrderPage
                      ? "bg-blue-700 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                disabled={safeOrderPage >= orderTotalPages}
                onClick={() => setOrderPage((p) => Math.min(orderTotalPages, p + 1))}
                className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Sau
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="liquid-glass h-32 animate-pulse rounded-lg" />
            <div className="liquid-glass h-64 animate-pulse rounded-lg" />
          </div>
        }
      >
        <ProfileContent />
      </Suspense>
    </ProtectedRoute>
  );
}
