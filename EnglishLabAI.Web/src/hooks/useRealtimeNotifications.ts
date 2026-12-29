"use client";

import { useEffect, useRef, useState } from "react";
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from "@microsoft/signalr";
import { useAuth } from "@/hooks/useAuth";
import { ensureFreshAccessToken, tokenStorage } from "@/services";
import type { RealtimeNotificationPayload } from "@/types";

export const ADMIN_NOTIFICATION_RECEIVED_EVENT = "admin:notification-received";
export const USER_NOTIFICATION_RECEIVED_EVENT = "user:notification-received";

const RAW_API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

function resolveNotificationHubUrl(): string {
  const path = "/hubs/notifications";
  if (typeof window === "undefined") {
    return `${RAW_API_BASE_URL || "http://localhost:5129"}${path}`;
  }

  // Nếu trang đang được mở từ thiết bị khác qua LAN / domain công khai trong khi env là localhost
  if (
    RAW_API_BASE_URL &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(RAW_API_BASE_URL) &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return `${window.location.origin}${path}`;
  }

  if (RAW_API_BASE_URL) {
    return `${RAW_API_BASE_URL}${path}`;
  }

  return `${window.location.origin}${path}`;
}

export interface UseRealtimeNotificationsOptions {
  enabled?: boolean;
  onAdminNotification?: (payload: RealtimeNotificationPayload) => void;
  onUserNotification?: (payload: RealtimeNotificationPayload) => void;
}

export function useRealtimeNotifications(options?: UseRealtimeNotificationsOptions) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const enabled = options?.enabled ?? true;
  const [connected, setConnected] = useState(false);

  const onAdminRef = useRef(options?.onAdminNotification);
  const onUserRef = useRef(options?.onUserNotification);

  useEffect(() => {
    onAdminRef.current = options?.onAdminNotification;
  }, [options?.onAdminNotification]);

  useEffect(() => {
    onUserRef.current = options?.onUserNotification;
  }, [options?.onUserNotification]);

  const userId = user?.userId ?? null;

  useEffect(() => {
    if (!enabled || isLoading || !isAuthenticated || !userId) {
      return;
    }

    let disposed = false;
    let connection: HubConnection | null = null;

    const hubUrl = resolveNotificationHubUrl();

    connection = new HubConnectionBuilder()
      .withUrl(hubUrl, {
        accessTokenFactory: async () =>
          (await ensureFreshAccessToken()) ?? tokenStorage.getAccessToken() ?? "",
        withCredentials: true,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build();

    connection.on("ReceiveAdminNotification", (payload: RealtimeNotificationPayload) => {
      if (disposed || !payload) return;
      onAdminRef.current?.(payload);
    });

    connection.on("ReceiveUserNotification", (payload: RealtimeNotificationPayload) => {
      if (disposed || !payload) return;
      onUserRef.current?.(payload);
    });

    connection.onreconnected(() => {
      if (!disposed) setConnected(true);
    });

    connection.onreconnecting(() => {
      if (!disposed) setConnected(false);
    });

    connection.onclose(() => {
      if (!disposed) setConnected(false);
    });

    const startConnection = async () => {
      if (!connection || disposed) return;
      try {
        await connection.start();
        if (!disposed) {
          setConnected(true);
        }
      } catch {
        // Im lặng khi kết nối bị hủy hoặc server tạm khởi động lại (không gây lỗi console đỏ)
        if (!disposed) {
          setConnected(false);
        }
      }
    };

    void startConnection();

    return () => {
      disposed = true;
      setConnected(false);
      if (connection && connection.state !== HubConnectionState.Disconnected) {
        void connection.stop().catch(() => undefined);
      }
    };
  }, [enabled, isLoading, isAuthenticated, userId]);

  return { connected };
}
