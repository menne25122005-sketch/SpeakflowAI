import type {
  AuthTokenResponse,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  MessageResponse,
  ProfileResponse,
  RegisterRequest,
  ResetPasswordRequest,
  SendRegisterOtpRequest,
  SendRegisterOtpResponse,
  UpdateProfileRequest,
} from "@/types";
import { apiClient, type ApiRequestOptions } from "./apiClient";
import { tokenStorage } from "./tokenStorage";

const AUTH_BASE = "/api/v1/auth";

export const authService = {
  sendRegisterOtp(payload: SendRegisterOtpRequest): Promise<SendRegisterOtpResponse> {
    return apiClient.post<SendRegisterOtpResponse>(`${AUTH_BASE}/send-register-otp`, payload, {
      skipAuthHeader: true,
    });
  },

  sendForgotPasswordOtp(payload: ForgotPasswordRequest): Promise<SendRegisterOtpResponse> {
    return apiClient.post<SendRegisterOtpResponse>(`${AUTH_BASE}/forgot-password`, payload, {
      skipAuthHeader: true,
    });
  },

  resetPassword(payload: ResetPasswordRequest): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>(`${AUTH_BASE}/reset-password`, payload, {
      skipAuthHeader: true,
    });
  },

  async register(payload: RegisterRequest): Promise<AuthTokenResponse> {
    const response = await apiClient.post<AuthTokenResponse>(`${AUTH_BASE}/register`, payload, {
      skipAuthHeader: true,
      skipAuthRefresh: true,
    });
    tokenStorage.setTokens(response);
    return response;
  },

  async login(payload: LoginRequest): Promise<AuthTokenResponse> {
    const response = await apiClient.post<AuthTokenResponse>(`${AUTH_BASE}/login`, payload, {
      skipAuthHeader: true,
      skipAuthRefresh: true,
    });
    tokenStorage.setTokens(response);
    return response;
  },

  async logout(): Promise<MessageResponse> {
    const refreshToken = tokenStorage.getRefreshToken();
    try {
      return await apiClient.post<MessageResponse>(
        `${AUTH_BASE}/logout`,
        { refreshToken },
        { skipAuthRefresh: true, suppressUnauthorizedEvent: true },
      );
    } finally {
      tokenStorage.clearAllTokens();
    }
  },

  getProfile(
    options?: Pick<ApiRequestOptions, "suppressUnauthorizedEvent" | "signal">,
  ): Promise<ProfileResponse> {
    return apiClient.get<ProfileResponse>(`${AUTH_BASE}/profile`, options);
  },

  updateProfile(payload: UpdateProfileRequest): Promise<ProfileResponse> {
    return apiClient.put<ProfileResponse>(`${AUTH_BASE}/profile`, payload);
  },

  changePassword(payload: ChangePasswordRequest): Promise<MessageResponse> {
    return apiClient.post<MessageResponse>(`${AUTH_BASE}/change-password`, payload);
  },
};
