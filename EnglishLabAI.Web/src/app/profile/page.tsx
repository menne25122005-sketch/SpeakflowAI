"use client";

import { useState, type FormEvent } from "react";
import { AlertMessage } from "@/components/AlertMessage";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime, parseApiError } from "@/lib/format";
import { authService } from "@/services";

function ProfileContent() {
  const { user, refreshUser } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<{ message: string; details: string[] } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<{ message: string; details: string[] } | null>(null);

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileSuccess(null);
    setProfileError(null);
    try {
      await authService.updateProfile({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
      });
      await refreshUser();
      setProfileSuccess("Cập nhật thông tin hồ sơ thành công.");
    } catch (err) {
      setProfileError(parseApiError(err, "Không thể cập nhật hồ sơ cá nhân."));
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
    setPasswordSuccess(null);
    setPasswordError(null);
    try {
      const res = await authService.changePassword({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      setPasswordSuccess(res.message || "Đổi mật khẩu thành công.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      setPasswordError(parseApiError(err, "Không thể đổi mật khẩu."));
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading text-[26px] leading-[1.3] font-bold text-slate-900">
          Hồ sơ cá nhân
        </h1>
        <p className="mt-1 text-sm text-slate-700">
          Quản lý thông tin tài khoản và bảo mật mật khẩu đăng nhập của bạn.
        </p>
      </div>

      {/* 1 bề mặt Liquid Glass phẳng: header tài khoản trên, 2 cột form chia bằng đường kẻ mảnh (0 lồng card) */}
      <div className="liquid-glass overflow-hidden rounded-lg">
        {user && (
          <div className="flex flex-wrap items-center gap-4 border-b border-slate-200/75 px-6 py-5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                className="h-14 w-14 rounded-full border border-white/80 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-700 text-lg font-bold text-white">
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

        <div className="grid divide-y divide-slate-200/75 md:grid-cols-2 md:divide-x md:divide-y-0">
          {/* Update Profile */}
          <section className="p-6">
            <h2 className="font-heading mb-4 text-[16px] font-semibold text-slate-900">
              Cập nhật thông tin
            </h2>
            {profileSuccess && (
              <AlertMessage variant="success" message={profileSuccess} className="mb-4" />
            )}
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
                <label htmlFor="profile-fullname" className="mb-1 block text-xs font-medium text-slate-900">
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
                <label htmlFor="profile-phone" className="mb-1 block text-xs font-medium text-slate-900">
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
                <label htmlFor="profile-avatar" className="mb-1 block text-xs font-medium text-slate-900">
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
          <section className="p-6">
            <h2 className="font-heading mb-4 text-[16px] font-semibold text-slate-900">
              Đổi mật khẩu
            </h2>
            {passwordSuccess && (
              <AlertMessage variant="success" message={passwordSuccess} className="mb-4" />
            )}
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
                <label htmlFor="current-password" className="mb-1 block text-xs font-medium text-slate-900">
                  Mật khẩu hiện tại *
                </label>
                <input
                  id="current-password"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 transition-colors focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-password" className="mb-1 block text-xs font-medium text-slate-900">
                  Mật khẩu mới *
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={6}
                  maxLength={100}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-600 transition-colors focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="confirm-new-password" className="mb-1 block text-xs font-medium text-slate-900">
                  Xác nhận mật khẩu mới *
                </label>
                <input
                  id="confirm-new-password"
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                  className="liquid-glass-input h-10 w-full rounded-md px-3 text-sm text-slate-900 placeholder:text-slate-600 transition-colors focus:outline-none"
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
    </div>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <ProfileContent />
    </ProtectedRoute>
  );
}
