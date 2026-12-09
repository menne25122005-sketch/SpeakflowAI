"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError, authService, subscribeUnauthorized, tokenStorage } from "@/services";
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

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<ProfileResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<ProfileResponse | null> => {
    try {
      const profile = await authService.getProfile({ suppressUnauthorizedEvent: true });
      setUser(profile);
      return profile;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        return null;
      }
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function bootstrapSession() {
      try {
        const profile = await authService.getProfile({ suppressUnauthorizedEvent: true });
        if (isMounted) {
          setUser(profile);
        }
      } catch (error) {
        if (isMounted) {
          if (error instanceof ApiError && error.status === 401) {
            setUser(null);
          } else {
            setUser(null);
          }
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapSession();

    const unsubscribe = subscribeUnauthorized(() => {
      tokenStorage.clearAccessToken();
      if (isMounted) {
        setUser(null);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(
    async (payload: LoginRequest): Promise<ProfileResponse | null> => {
      const tokenResponse = await authService.login(payload);
      tokenStorage.setAccessToken(tokenResponse.accessToken, tokenResponse.expiresAtUtc);
      return refreshUser();
    },
    [refreshUser],
  );

  const register = useCallback(
    async (payload: RegisterRequest): Promise<ProfileResponse | null> => {
      const tokenResponse = await authService.register(payload);
      tokenStorage.setAccessToken(tokenResponse.accessToken, tokenResponse.expiresAtUtc);
      return refreshUser();
    },
    [refreshUser],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout();
    } finally {
      tokenStorage.clearAccessToken();
      setUser(null);
    }
  }, []);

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
