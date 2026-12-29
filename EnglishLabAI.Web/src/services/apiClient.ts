import type { AuthTokenResponse, ProblemDetails } from "@/types";
import { tokenStorage } from "./tokenStorage";

export class ApiError extends Error {
  public readonly status: number;
  public readonly title: string;
  public readonly detail: string | null;
  public readonly errors?: Record<string, string[]>;
  public readonly traceId?: string | null;
  public readonly instance?: string | null;

  constructor(params: {
    status: number;
    title: string;
    detail?: string | null;
    errors?: Record<string, string[]>;
    traceId?: string | null;
    instance?: string | null;
  }) {
    const firstValidationMessage = params.errors
      ? Object.values(params.errors).flat().find((m) => m && m.trim().length > 0)
      : undefined;

    const resolvedMessage =
      firstValidationMessage || params.detail || params.title || `Lỗi HTTP ${params.status}`;

    super(resolvedMessage);
    this.name = "ApiError";
    this.status = params.status;
    this.title = params.title;
    this.detail = params.detail ?? null;
    this.errors = params.errors;
    this.traceId = params.traceId;
    this.instance = params.instance;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /**
   * Đặt true khi gọi kiểm tra phiên đăng nhập ban đầu (ví dụ getProfile lúc khởi động)
   * để tránh kích hoạt callback 401 toàn cục đối với khách truy cập.
   */
  suppressUnauthorizedEvent?: boolean;
  /**
   * Đặt true cho các endpoint công khai không cần gắn header Authorization: Bearer
   * (ví dụ login, register).
   */
  skipAuthHeader?: boolean;
  /**
   * Đặt true để bỏ qua tự động refresh token khi nhận 401 (dùng nội bộ cho chính endpoint refresh/logout).
   */
  skipAuthRefresh?: boolean;
}

export interface RequestInterceptorContext {
  url: string;
  headers: Headers;
  options: ApiRequestOptions;
}

export type RequestInterceptor = (
  context: RequestInterceptorContext,
) => void | Promise<void>;

export type ResponseErrorInterceptor = (
  error: ApiError,
  context: RequestInterceptorContext,
) => void | Promise<void>;

type UnauthorizedListener = (error: ApiError) => void;
type TokenRefreshedListener = (payload: AuthTokenResponse) => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();
const tokenRefreshedListeners = new Set<TokenRefreshedListener>();
const requestInterceptors: RequestInterceptor[] = [];
const responseErrorInterceptors: ResponseErrorInterceptor[] = [];

export function subscribeUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function subscribeTokenRefreshed(listener: TokenRefreshedListener): () => void {
  tokenRefreshedListeners.add(listener);
  return () => {
    tokenRefreshedListeners.delete(listener);
  };
}

function notifyUnauthorized(error: ApiError): void {
  for (const listener of unauthorizedListeners) {
    try {
      listener(error);
    } catch {
      // Không để lỗi từ một subscriber làm gián đoạn các subscriber khác
    }
  }
}

function notifyTokenRefreshed(payload: AuthTokenResponse): void {
  for (const listener of tokenRefreshedListeners) {
    try {
      listener(payload);
    } catch {
      // Không để lỗi từ một subscriber làm gián đoạn các subscriber khác
    }
  }
}

export function addRequestInterceptor(interceptor: RequestInterceptor): () => void {
  requestInterceptors.push(interceptor);
  return () => {
    const idx = requestInterceptors.indexOf(interceptor);
    if (idx >= 0) {
      requestInterceptors.splice(idx, 1);
    }
  };
}

export function addResponseErrorInterceptor(interceptor: ResponseErrorInterceptor): () => void {
  responseErrorInterceptors.push(interceptor);
  return () => {
    const idx = responseErrorInterceptors.indexOf(interceptor);
    if (idx >= 0) {
      responseErrorInterceptors.splice(idx, 1);
    }
  };
}

// ============================================================================
// CORE URL & QUERY HELPERS
// ============================================================================

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
const PROACTIVE_REFRESH_BUFFER_MS = 60_000;

function resolveUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (
    typeof window !== "undefined" &&
    API_BASE_URL &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_BASE_URL) &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return normalizedPath;
  }
  return `${API_BASE_URL}${normalizedPath}`;
}

export function buildQueryString(
  params?: Record<string, string | number | boolean | null | undefined>,
): string {
  if (!params) {
    return "";
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      searchParams.set(key, String(value));
    }
  }

  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

// ============================================================================
// SINGLE-FLIGHT AUTO REFRESH TOKEN
// ============================================================================

let inFlightRefreshPromise: Promise<string | null> | null = null;

async function performRefreshTokenRequest(): Promise<string | null> {
  try {
    const storedRefreshToken = tokenStorage.getRefreshToken();
    const url = resolveUrl("/api/v1/auth/refresh");
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        refreshToken: storedRefreshToken ?? null,
      }),
      credentials: "include",
    });

    if (!response.ok) {
      tokenStorage.clearAllTokens();
      return null;
    }

    const data = (await response.json()) as AuthTokenResponse;
    if (!data?.accessToken) {
      tokenStorage.clearAllTokens();
      return null;
    }

    tokenStorage.setTokens({
      accessToken: data.accessToken,
      expiresAtUtc: data.expiresAtUtc,
      refreshToken: data.refreshToken,
      refreshTokenExpiresAtUtc: data.refreshTokenExpiresAtUtc,
    });
    notifyTokenRefreshed(data);
    return data.accessToken;
  } catch {
    return null;
  }
}

export function refreshAccessToken(): Promise<string | null> {
  if (!inFlightRefreshPromise) {
    inFlightRefreshPromise = performRefreshTokenRequest().finally(() => {
      inFlightRefreshPromise = null;
    });
  }
  return inFlightRefreshPromise;
}

/**
 * Đảm bảo luôn trả về Access Token còn hạn (tự động refresh nếu sắp hết hạn hoặc vừa hết hạn).
 * Hữu ích cho SignalR WebSocket reconnect và hẹn giờ gia hạn nền trong AuthContext.
 */
export async function ensureFreshAccessToken(bufferMs = PROACTIVE_REFRESH_BUFFER_MS): Promise<string | null> {
  const current = tokenStorage.getAccessToken();
  if (current && !tokenStorage.isAccessTokenExpiringSoon(bufferMs)) {
    return current;
  }

  if (!tokenStorage.hasValidRefreshToken() && !current) {
    // Có thể vẫn còn HttpOnly Refresh Cookie khi F5 → chỉ thử refresh nếu người dùng đã từng có phiên
    return null;
  }

  const refreshed = await refreshAccessToken();
  return refreshed ?? tokenStorage.getAccessToken();
}

// ============================================================================
// DEFAULT INTERCEPTORS (Auto-attach JWT Bearer Token & Handle 401)
// ============================================================================

addRequestInterceptor(({ headers, options }) => {
  if (options.skipAuthHeader || headers.has("Authorization")) {
    return;
  }

  const accessToken = tokenStorage.getAccessToken();
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
});

addResponseErrorInterceptor((apiError, { options }) => {
  if (apiError.status === 401) {
    tokenStorage.clearAllTokens();
    if (!options.suppressUnauthorizedEvent) {
      notifyUnauthorized(apiError);
    }
  }
});

// ============================================================================
// CORE HTTP CLIENT
// ============================================================================

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("json")) {
    try {
      const problem = (await response.json()) as ProblemDetails;
      return new ApiError({
        status: problem.status ?? response.status,
        title: problem.title || response.statusText || `HTTP ${response.status}`,
        detail: problem.detail ?? null,
        errors: problem.errors,
        traceId: problem.traceId ?? null,
        instance: problem.instance ?? null,
      });
    } catch {
      // Fall through nếu JSON không hợp lệ
    }
  }

  let rawText: string | null = null;
  try {
    rawText = (await response.text()).trim() || null;
  } catch {
    rawText = null;
  }

  return new ApiError({
    status: response.status,
    title: response.statusText || `Lỗi HTTP ${response.status}`,
    detail: rawText,
  });
}

async function request<T>(
  path: string,
  options: ApiRequestOptions = {},
  isRetryAfterRefresh = false,
): Promise<T> {
  const {
    body,
    headers: customHeaders,
    suppressUnauthorizedEvent,
    skipAuthHeader,
    skipAuthRefresh,
    ...rest
  } = options;

  const canAttemptRefresh = !skipAuthHeader && !skipAuthRefresh && !isRetryAfterRefresh;

  // Chủ động làm mới token trước khi gửi request nếu access token sắp/đã hết hạn và có refresh token
  if (
    canAttemptRefresh &&
    tokenStorage.hasValidRefreshToken() &&
    tokenStorage.isAccessTokenExpiringSoon(PROACTIVE_REFRESH_BUFFER_MS)
  ) {
    await refreshAccessToken();
  }

  const headers = new Headers(customHeaders);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  let preparedBody: BodyInit | undefined;
  if (body instanceof FormData) {
    headers.delete("Content-Type");
    preparedBody = body;
  } else if (body !== undefined && body !== null) {
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    preparedBody = typeof body === "string" ? body : JSON.stringify(body);
  }

  const url = resolveUrl(path);
  const interceptorContext: RequestInterceptorContext = {
    url,
    headers,
    options: {
      ...rest,
      body,
      headers: customHeaders,
      suppressUnauthorizedEvent,
      skipAuthHeader,
      skipAuthRefresh,
    },
  };

  for (const interceptor of requestInterceptors) {
    await interceptor(interceptorContext);
  }

  const response = await fetch(interceptorContext.url, {
    ...rest,
    headers: interceptorContext.headers,
    body: preparedBody,
    credentials: "include",
  });

  // Tự động refresh token & gửi lại đúng request ban đầu 1 lần duy nhất nếu nhận 401
  if (response.status === 401 && canAttemptRefresh) {
    const newAccessToken = await refreshAccessToken();
    if (newAccessToken) {
      return request<T>(path, options, true);
    }
  }

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    for (const errorInterceptor of responseErrorInterceptors) {
      await errorInterceptor(apiError, interceptorContext);
    }
    throw apiError;
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("json")) {
    return JSON.parse(text) as T;
  }

  return text as unknown as T;
}

export const apiClient = {
  get<T>(path: string, options?: Omit<ApiRequestOptions, "method" | "body">): Promise<T> {
    return request<T>(path, { ...options, method: "GET" });
  },

  post<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ): Promise<T> {
    return request<T>(path, { ...options, method: "POST", body });
  },

  put<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ): Promise<T> {
    return request<T>(path, { ...options, method: "PUT", body });
  },

  patch<T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ): Promise<T> {
    return request<T>(path, { ...options, method: "PATCH", body });
  },

  delete<T = void>(
    path: string,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ): Promise<T> {
    return request<T>(path, { ...options, method: "DELETE" });
  },
};
