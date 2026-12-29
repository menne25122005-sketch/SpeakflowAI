import { ApiError } from "@/services";

export const COURSE_LEVELS = [
  "Beginner",
  "Intermediate",
  "Advanced",
  "IELTS",
  "TOEIC",
  "Communication",
] as const;

export function formatCurrencyVnd(amount: number): string {
  if (!amount || amount <= 0) {
    return "Miễn phí";
  }
  return `${new Intl.NumberFormat("vi-VN").format(amount)} đ`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatTotalDurationLabel(seconds: number): string {
  if (!seconds || seconds <= 0) {
    return "Đang cập nhật";
  }
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.max(1, Math.floor((seconds % 3600) / 60));
  return hrs > 0 ? `${hrs}g ${mins}p` : `${mins} phút`;
}

export function formatDateTime(isoString?: string | null): string {
  if (!isoString) {
    return "—";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) {
    return "";
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface ParsedErrorInfo {
  message: string;
  details: string[];
}

export function parseApiError(error: unknown, fallback = "Đã xảy ra lỗi. Vui lòng thử lại."): ParsedErrorInfo {
  if (error instanceof ApiError) {
    const details: string[] = [];
    if (error.errors) {
      for (const messages of Object.values(error.errors)) {
        for (const msg of messages) {
          if (msg && !details.includes(msg)) {
            details.push(msg);
          }
        }
      }
    }
    return {
      message: error.detail || error.message || error.title || fallback,
      details: details.filter((d) => d !== (error.detail || error.message)),
    };
  }

  if (error instanceof Error && error.message) {
    return { message: error.message, details: [] };
  }

  return { message: fallback, details: [] };
}

export function getCourseStatusLabel(status: string): string {
  switch (status) {
    case "Published":
      return "Đang xuất bản";
    case "Hidden":
      return "Đã ẩn";
    case "Draft":
      return "Bản nháp";
    default:
      return status;
  }
}

export function getProgressStatusLabel(status?: string | null): string {
  switch (status) {
    case "Completed":
      return "Hoàn thành";
    case "InProgress":
      return "Đang học";
    default:
      return "Chưa học";
  }
}

/**
 * Đọc metadata thời lượng video (giây) từ File cục bộ trên trình duyệt
 * bằng phần tử <video preload="metadata"> tạm thời và tự giải phóng Object URL.
 */
export function readVideoDurationSeconds(file: File): Promise<number | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";

    let settled = false;
    const cleanup = (result: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => cleanup(null), 5000);

    video.onloadedmetadata = () => {
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0) {
        cleanup(Math.round(duration));
      } else {
        cleanup(null);
      }
    };

    video.onerror = () => cleanup(null);
    video.src = objectUrl;
  });
}

/**
 * Tạo URL xác thực chứng chỉ công khai (dùng cho mã QR và nút Sao chép link).
 * Ưu tiên biến môi trường công khai `NEXT_PUBLIC_APP_URL` (khi deploy domain thật
 * hoặc cấu hình IP LAN) rồi fallback về `window.location.origin`.
 */
export function getCertificateVerifyUrl(certificateCode: string): string {
  const path = `/certificates/${encodeURIComponent(certificateCode || "PREVIEW")}`;
  const configuredOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  if (configuredOrigin) {
    return `${configuredOrigin}${path}`;
  }
  if (typeof window !== "undefined" && window.location.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

/**
 * Định dạng tên Chương học mà không lặp tiền tố "Chương X:" nếu tiêu đề đã có sẵn.
 */
export function formatSectionTitle(sortOrder: number | null | undefined, title: string): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return sortOrder ? `Chương ${sortOrder}` : "";
  if (/^chương\s+\d+/i.test(trimmed)) return trimmed;
  return sortOrder ? `Chương ${sortOrder}: ${trimmed}` : trimmed;
}

/**
 * Định dạng tên Bài học mà không lặp tiền tố "Bài X:" nếu tiêu đề đã có sẵn.
 */
export function formatLessonTitle(sortOrder: number | null | undefined, title: string): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return sortOrder ? `Bài ${sortOrder}` : "";
  if (/^bài\s+\d+/i.test(trimmed)) return trimmed;
  return sortOrder ? `Bài ${sortOrder}: ${trimmed}` : trimmed;
}
