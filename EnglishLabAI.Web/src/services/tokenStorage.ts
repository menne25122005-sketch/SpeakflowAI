const ACCESS_TOKEN_KEY = "speakflow_access_token";
const ACCESS_TOKEN_EXPIRES_KEY = "speakflow_access_token_expires_at";
const REFRESH_TOKEN_KEY = "englishlab_refresh_token";
const REFRESH_TOKEN_EXPIRES_KEY = "englishlab_refresh_token_expires_at";

let inMemoryAccessToken: string | null = null;
let inMemoryAccessExpiresAt: string | null = null;
let inMemoryRefreshToken: string | null = null;
let inMemoryRefreshExpiresAt: string | null = null;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function parseTimestamp(expiresAtUtc: string | null): number | null {
  if (!expiresAtUtc) {
    return null;
  }
  const ms = Date.parse(expiresAtUtc);
  return Number.isNaN(ms) ? null : ms;
}

function isExpired(expiresAtUtc: string | null, bufferMs = 0): boolean {
  const expiresMs = parseTimestamp(expiresAtUtc);
  if (expiresMs === null) {
    return false;
  }
  return Date.now() + bufferMs >= expiresMs;
}

function readAccessExpiresAt(): string | null {
  if (inMemoryAccessExpiresAt) {
    return inMemoryAccessExpiresAt;
  }
  if (!isBrowser()) {
    return null;
  }
  try {
    const stored = window.localStorage.getItem(ACCESS_TOKEN_EXPIRES_KEY);
    if (stored) {
      inMemoryAccessExpiresAt = stored;
    }
    return stored;
  } catch {
    return null;
  }
}

export const tokenStorage = {
  getAccessToken(): string | null {
    if (inMemoryAccessToken) {
      if (isExpired(inMemoryAccessExpiresAt)) {
        tokenStorage.clearAccessToken();
        return null;
      }
      return inMemoryAccessToken;
    }

    if (!isBrowser()) {
      return null;
    }

    try {
      const storedToken = window.localStorage.getItem(ACCESS_TOKEN_KEY);
      const storedExpires = window.localStorage.getItem(ACCESS_TOKEN_EXPIRES_KEY);

      if (!storedToken) {
        return null;
      }

      if (isExpired(storedExpires)) {
        tokenStorage.clearAccessToken();
        return null;
      }

      inMemoryAccessToken = storedToken;
      inMemoryAccessExpiresAt = storedExpires;
      return storedToken;
    } catch {
      return inMemoryAccessToken;
    }
  },

  getAccessTokenExpiresAtMs(): number | null {
    return parseTimestamp(readAccessExpiresAt());
  },

  isAccessTokenExpiringSoon(bufferMs = 60_000): boolean {
    const token = tokenStorage.getAccessToken();
    if (!token) {
      return true;
    }
    return isExpired(readAccessExpiresAt(), bufferMs);
  },

  getRefreshToken(): string | null {
    if (inMemoryRefreshToken) {
      if (isExpired(inMemoryRefreshExpiresAt)) {
        tokenStorage.clearRefreshToken();
        return null;
      }
      return inMemoryRefreshToken;
    }

    if (!isBrowser()) {
      return null;
    }

    try {
      const storedToken = window.localStorage.getItem(REFRESH_TOKEN_KEY);
      const storedExpires = window.localStorage.getItem(REFRESH_TOKEN_EXPIRES_KEY);

      if (!storedToken) {
        return null;
      }

      if (isExpired(storedExpires)) {
        tokenStorage.clearRefreshToken();
        return null;
      }

      inMemoryRefreshToken = storedToken;
      inMemoryRefreshExpiresAt = storedExpires;
      return storedToken;
    } catch {
      return inMemoryRefreshToken;
    }
  },

  hasValidRefreshToken(): boolean {
    return tokenStorage.getRefreshToken() !== null;
  },

  setAccessToken(token: string | null | undefined, expiresAtUtc?: string | null): void {
    const cleaned = token?.trim() ?? "";
    if (!cleaned) {
      tokenStorage.clearAccessToken();
      return;
    }

    inMemoryAccessToken = cleaned;
    inMemoryAccessExpiresAt = expiresAtUtc ?? null;

    if (!isBrowser()) {
      return;
    }

    try {
      window.localStorage.setItem(ACCESS_TOKEN_KEY, cleaned);
      if (expiresAtUtc) {
        window.localStorage.setItem(ACCESS_TOKEN_EXPIRES_KEY, expiresAtUtc);
      } else {
        window.localStorage.removeItem(ACCESS_TOKEN_EXPIRES_KEY);
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage (vẫn còn inMemoryAccessToken)
    }
  },

  setRefreshToken(token: string | null | undefined, expiresAtUtc?: string | null): void {
    const cleaned = token?.trim() ?? "";
    if (!cleaned) {
      tokenStorage.clearRefreshToken();
      return;
    }

    inMemoryRefreshToken = cleaned;
    inMemoryRefreshExpiresAt = expiresAtUtc ?? null;

    if (!isBrowser()) {
      return;
    }

    try {
      window.localStorage.setItem(REFRESH_TOKEN_KEY, cleaned);
      if (expiresAtUtc) {
        window.localStorage.setItem(REFRESH_TOKEN_EXPIRES_KEY, expiresAtUtc);
      } else {
        window.localStorage.removeItem(REFRESH_TOKEN_EXPIRES_KEY);
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  },

  setTokens(payload: {
    accessToken: string;
    expiresAtUtc?: string | null;
    refreshToken?: string | null;
    refreshTokenExpiresAtUtc?: string | null;
  }): void {
    tokenStorage.setAccessToken(payload.accessToken, payload.expiresAtUtc);
    if (payload.refreshToken !== undefined) {
      tokenStorage.setRefreshToken(payload.refreshToken, payload.refreshTokenExpiresAtUtc);
    }
  },

  clearAccessToken(): void {
    inMemoryAccessToken = null;
    inMemoryAccessExpiresAt = null;

    if (!isBrowser()) {
      return;
    }

    try {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
      window.localStorage.removeItem(ACCESS_TOKEN_EXPIRES_KEY);
    } catch {
      // Bỏ qua lỗi storage
    }
  },

  clearRefreshToken(): void {
    inMemoryRefreshToken = null;
    inMemoryRefreshExpiresAt = null;

    if (!isBrowser()) {
      return;
    }

    try {
      window.localStorage.removeItem(REFRESH_TOKEN_KEY);
      window.localStorage.removeItem(REFRESH_TOKEN_EXPIRES_KEY);
    } catch {
      // Bỏ qua lỗi storage
    }
  },

  clearAllTokens(): void {
    tokenStorage.clearAccessToken();
    tokenStorage.clearRefreshToken();
  },
};
