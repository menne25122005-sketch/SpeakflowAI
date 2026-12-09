const ACCESS_TOKEN_KEY = "speakflow_access_token";
const ACCESS_TOKEN_EXPIRES_KEY = "speakflow_access_token_expires_at";

let inMemoryToken: string | null = null;
let inMemoryExpiresAt: string | null = null;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function isExpired(expiresAtUtc: string | null): boolean {
  if (!expiresAtUtc) {
    return false;
  }
  const expiresMs = Date.parse(expiresAtUtc);
  if (Number.isNaN(expiresMs)) {
    return false;
  }
  return Date.now() >= expiresMs;
}

export const tokenStorage = {
  getAccessToken(): string | null {
    if (inMemoryToken) {
      if (isExpired(inMemoryExpiresAt)) {
        tokenStorage.clearAccessToken();
        return null;
      }
      return inMemoryToken;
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

      inMemoryToken = storedToken;
      inMemoryExpiresAt = storedExpires;
      return storedToken;
    } catch {
      return inMemoryToken;
    }
  },

  setAccessToken(token: string | null | undefined, expiresAtUtc?: string | null): void {
    const cleaned = token?.trim() ?? "";
    if (!cleaned) {
      tokenStorage.clearAccessToken();
      return;
    }

    inMemoryToken = cleaned;
    inMemoryExpiresAt = expiresAtUtc ?? null;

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
      // Bỏ qua nếu trình duyệt chặn localStorage (vẫn còn inMemoryToken)
    }
  },

  clearAccessToken(): void {
    inMemoryToken = null;
    inMemoryExpiresAt = null;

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
};
