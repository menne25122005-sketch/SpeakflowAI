"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  authService,
  ensureFreshAccessToken,
  subscribeTokenRefreshed,
  subscribeUnauthorized,
  tokenStorage,
} from "@/services";
import type { LoginRequest, ProfileResponse, RegisterRequest } from "@/types";

export interface AuthContextValue {
  user: ProfileResponse | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isStudent: boolean;
  isLoading: boolean;
  login: (payload: LoginRequest) => Promise<ProfileResponse | null>;
  register: (payload: RegisterRequest) => Promise<ProfileResponse | null>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<ProfileResponse | null>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

const PROACTIVE_TIMER_LEAD_MS = 120_000; // Tự động gia hạn trước khi Access Token hết hạn 2 phút
const MIN_TIMER_DELAY_MS = 10_000;

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<ProfileResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const refreshTimerRef = useRef<number | null>(null);

  const clearScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const scheduleProactiveRefresh = useCallback(() => {
    if (typeof window === "undefined") return;
    clearScheduledRefresh();

    const expiresAtMs = tokenStorage.getAccessTokenExpiresAtMs();
    if (expiresAtMs === null || !tokenStorage.hasValidRefreshToken()) {
      return;
    }

    const delayMs = Math.max(MIN_TIMER_DELAY_MS, expiresAtMs - Date.now() - PROACTIVE_TIMER_LEAD_MS);
    refreshTimerRef.current = window.setTimeout(() => {
      void ensureFreshAccessToken(PROACTIVE_TIMER_LEAD_MS);
    }, delayMs);
  }, [clearScheduledRefresh]);

  const refreshUser = useCallback(async (): Promise<ProfileResponse | null> => {
    try {
      const profile = await authService.getProfile({ suppressUnauthorizedEvent: true });
      setUser(profile);
      scheduleProactiveRefresh();
      return profile;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        return null;
      }
      setUser(null);
      return null;
    }
  }, [scheduleProactiveRefresh]);

  useEffect(() => {
    let isMounted = true;

    async function bootstrapSession() {
      try {
        const profile = await authService.getProfile({ suppressUnauthorizedEvent: true });
        if (isMounted) {
          setUser(profile);
          scheduleProactiveRefresh();
        }
      } catch {
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapSession();

    const unsubscribeUnauthorized = subscribeUnauthorized(() => {
      clearScheduledRefresh();
      tokenStorage.clearAllTokens();
      if (isMounted) {
        setUser(null);
      }
    });

    const unsubscribeRefreshed = subscribeTokenRefreshed(() => {
      if (isMounted) {
        scheduleProactiveRefresh();
      }
    });

    return () => {
      isMounted = false;
      clearScheduledRefresh();
      unsubscribeUnauthorized();
      unsubscribeRefreshed();
    };
  }, [clearScheduledRefresh, scheduleProactiveRefresh]);

  // Kiểm tra gia hạn token khi người dùng quay lại tab sau thời gian dài không tương tác
  useEffect(() => {
    if (!user || typeof window === "undefined") return;

    const handleResume = () => {
      if (document.visibilityState === "hidden") return;
      if (
        tokenStorage.hasValidRefreshToken() &&
        tokenStorage.isAccessTokenExpiringSoon(PROACTIVE_TIMER_LEAD_MS)
      ) {
        void ensureFreshAccessToken(PROACTIVE_TIMER_LEAD_MS);
      } else {
        scheduleProactiveRefresh();
      }
    };

    window.addEventListener("focus", handleResume);
    document.addEventListener("visibilitychange", handleResume);
    return () => {
      window.removeEventListener("focus", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [user, scheduleProactiveRefresh]);

  const login = useCallback(
    async (payload: LoginRequest): Promise<ProfileResponse | null> => {
      const tokenResponse = await authService.login(payload);
      tokenStorage.setTokens(tokenResponse);
      return refreshUser();
    },
    [refreshUser],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<ProfileResponse | null> => {
      const tokenResponse = await authService.register(payload);
      tokenStorage.setTokens(tokenResponse);
      return refreshUser();
    },
    [refreshUser],
  );

  const logout = useCallback(async (): Promise<void> => {
    clearScheduledRefresh();
    try {
      await authService.logout();
    } finally {
      tokenStorage.clearAllTokens();
      setUser(null);
    }
  }, [clearScheduledRefresh]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isAdmin: user?.role === "Admin",
      isStudent: user?.role === "Student",
      isLoading,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, isLoading, login, register, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
