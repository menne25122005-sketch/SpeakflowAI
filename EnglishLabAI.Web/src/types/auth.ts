export type UserRole = "Admin" | "Student";
export type UserStatus = "Active" | "Locked";

export interface SendRegisterOtpRequest {
  email: string;
  fullName?: string | null;
}

export interface SendRegisterOtpResponse {
  email: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
  message: string;
  devMode: boolean;
  devOtpCode: string | null;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  password: string;
  confirmPassword: string;
  otpCode: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UpdateProfileRequest {
  fullName: string;
  phoneNumber?: string | null;
  avatarUrl?: string | null;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  otpCode: string;
  newPassword: string;
  confirmNewPassword: string;
}

export interface AuthUserDto {
  userId: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: string;
  expiresAtUtc: string;
  refreshToken?: string;
  refreshTokenExpiresAtUtc?: string;
  user: AuthUserDto;
}

export interface ProfileResponse {
  userId: number;
  email: string;
  fullName: string;
  phoneNumber: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}
