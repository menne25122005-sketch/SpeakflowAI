import type { AdminBadgeVariant } from "@/components/admin";
import type {
  ExamAssessmentType,
  ExamResultDisplayPolicy,
  ExamSessionState,
} from "@/types";

export const ASSESSMENT_TYPE_OPTIONS: Array<{ value: ExamAssessmentType; label: string }> = [
  { value: "Placement", label: "Đánh giá đầu vào" },
  { value: "Progress", label: "Thi quá trình (theo chương)" },
  { value: "Midterm", label: "Giữa khóa" },
  { value: "Final", label: "Thi cuối khóa" },
  { value: "Practice", label: "Thi thử / Luyện tập" },
];

export const SESSION_STATE_OPTIONS: Array<{ value: ExamSessionState; label: string }> = [
  { value: "Draft", label: "Bản nháp" },
  { value: "Upcoming", label: "Sắp diễn ra" },
  { value: "Open", label: "Đang mở thi" },
  { value: "Closed", label: "Đã kết thúc" },
];

export const RESULT_DISPLAY_POLICY_OPTIONS: Array<{
  value: ExamResultDisplayPolicy;
  label: string;
  hint: string;
}> = [
  {
    value: "FullWithAI",
    label: "Đầy đủ (Điểm + Đáp án + Giải thích AI)",
    hint: "Hiển thị điểm, đáp án đúng/sai và phân tích lỗi sai từ English Lab AI.",
  },
  {
    value: "ScoreAndAnswers",
    label: "Điểm & Đáp án đúng (Ẩn giải thích AI)",
    hint: "Hiển thị điểm và đối chiếu đáp án đúng/sai, không gọi giải thích AI.",
  },
  {
    value: "ScoreOnly",
    label: "Chỉ hiện điểm số & Đạt/Chưa đạt",
    hint: "Bảo mật đề thi nghiêm ngặt: học viên chỉ xem điểm tổng và kết quả Đạt/Chưa đạt.",
  },
];

export function getAssessmentTypeMeta(type?: string | null): {
  label: string;
  variant: AdminBadgeVariant;
  studentClassName: string;
} {
  switch (type) {
    case "Placement":
      return {
        label: "Đầu vào",
        variant: "indigo",
        studentClassName: "border-blue-200 bg-blue-50 text-blue-700",
      };
    case "Progress":
      return {
        label: "Thi quá trình",
        variant: "indigo",
        studentClassName: "border-blue-200 bg-blue-50 text-blue-700",
      };
    case "Midterm":
      return {
        label: "Giữa khóa",
        variant: "amber",
        studentClassName: "border-amber-200 bg-amber-100 text-amber-800",
      };
    case "Final":
      return {
        label: "Thi cuối khóa",
        variant: "emerald",
        studentClassName: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    default:
      return {
        label: "Thi thử",
        variant: "neutral",
        studentClassName: "border-slate-200 bg-slate-100 text-slate-700",
      };
  }
}

export function getSessionStateMeta(state?: string | null): {
  label: string;
  variant: AdminBadgeVariant;
  studentClassName: string;
} {
  switch (state) {
    case "Open":
      return {
        label: "Đang mở thi",
        variant: "emerald",
        studentClassName: "border-emerald-200 bg-emerald-50 text-emerald-800",
      };
    case "Upcoming":
      return {
        label: "Sắp diễn ra",
        variant: "amber",
        studentClassName: "border-amber-200 bg-amber-100 text-amber-800",
      };
    case "Closed":
      return {
        label: "Đã kết thúc",
        variant: "rose",
        studentClassName: "border-red-200 bg-red-50 text-red-700",
      };
    default:
      return {
        label: "Bản nháp",
        variant: "neutral",
        studentClassName: "border-slate-200 bg-slate-100 text-slate-700",
      };
  }
}

export function getResultPolicyLabel(policy?: string | null): string {
  const found = RESULT_DISPLAY_POLICY_OPTIONS.find((p) => p.value === policy);
  return found?.label ?? "Đầy đủ (Điểm + Đáp án + Giải thích AI)";
}

/** Chuyển ISO UTC từ API -> giá trị input datetime-local (giờ địa phương trình duyệt) */
export function isoToDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Chuyển giá trị input datetime-local -> ISO UTC để gửi API */
export function datetimeLocalToIsoUtc(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function formatAttemptsSummary(used: number, maxAttempts: number): string {
  if (!maxAttempts || maxAttempts <= 0) {
    return used > 0
      ? `Đã thi ${used} lần · Không giới hạn`
      : "Không giới hạn lượt (lưu số lần)";
  }
  const remaining = Math.max(0, maxAttempts - used);
  if (maxAttempts === 1) {
    return used >= 1 ? "Đã dùng 1 / 1 lượt (hết lượt)" : "1 lượt duy nhất (không thi lại)";
  }
  return remaining > 0
    ? `Đã thi ${used} / ${maxAttempts} lượt (còn ${remaining})`
    : `Đã hết ${used} / ${maxAttempts} lượt`;
}

export function describeMaxAttemptsRule(maxAttempts: number): string {
  if (!maxAttempts || maxAttempts <= 0) {
    return "Thi lại vô số lần — hệ thống vẫn lưu đầy đủ số lần đã thi và lịch sử từng lần.";
  }
  if (maxAttempts === 1) {
    return "Chỉ được thi 1 lần duy nhất (không cho phép thi lại).";
  }
  return `Tối đa ${maxAttempts} lượt (1 lần thi chính + ${maxAttempts - 1} lần thi lại).`;
}
