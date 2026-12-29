import type { AdminBadgeVariant } from "@/components/admin";
import type { AcademicEvaluationSummary, GradingScale } from "@/types";

export interface GradingScaleMeta {
  value: GradingScale;
  label: string;
  shortLabel: string;
  maxScore: number;
  step: number;
  defaultThresholds: { a: number; b: number; c: number; d: number };
  sampleScore: number;
  sampleFormattedScore: string;
  sampleGradeLetter: string;
  sampleGradeLabel: string;
  sampleGradeDisplay: string;
  tierLabels: { a: string; b: string; c: string; d: string };
}

export const GRADING_SCALE_OPTIONS: GradingScaleMeta[] = [
  {
    value: "Scale100",
    label: "Thang điểm 100 (Xếp loại A, B, C, D)",
    shortLabel: "Thang 100",
    maxScore: 100,
    step: 1,
    defaultThresholds: { a: 85, b: 75, c: 65, d: 50 },
    sampleScore: 88.5,
    sampleFormattedScore: "88.5/100",
    sampleGradeLetter: "A",
    sampleGradeLabel: "Xuất sắc",
    sampleGradeDisplay: "Xuất sắc (Loại A)",
    tierLabels: { a: "Loại A ≥", b: "Loại B ≥", c: "Loại C ≥", d: "Loại D ≥" },
  },
  {
    value: "Scale10",
    label: "Thang điểm 10 (Chuẩn đại học VN)",
    shortLabel: "Thang 10",
    maxScore: 10,
    step: 0.1,
    defaultThresholds: { a: 8.5, b: 7.5, c: 6.5, d: 5.0 },
    sampleScore: 8.9,
    sampleFormattedScore: "8.9/10",
    sampleGradeLetter: "A",
    sampleGradeLabel: "Xuất sắc",
    sampleGradeDisplay: "Xuất sắc (Loại A)",
    tierLabels: { a: "Loại A ≥", b: "Loại B ≥", c: "Loại C ≥", d: "Loại D ≥" },
  },
  {
    value: "IeltsBand",
    label: "Thang Band IELTS (0.0 – 9.0, bước 0.5)",
    shortLabel: "IELTS 9.0",
    maxScore: 9,
    step: 0.5,
    defaultThresholds: { a: 8.0, b: 7.0, c: 6.0, d: 5.0 },
    sampleScore: 8.0,
    sampleFormattedScore: "Band 8.0/9.0",
    sampleGradeLetter: "A",
    sampleGradeLabel: "Xuất sắc",
    sampleGradeDisplay: "Band 8.0 · Xuất sắc",
    tierLabels: { a: "Xuất sắc ≥", b: "Giỏi ≥", c: "Khá ≥", d: "Đạt ≥" },
  },
  {
    value: "Toeic990",
    label: "Thang điểm TOEIC (0 – 990, bội số 5)",
    shortLabel: "TOEIC 990",
    maxScore: 990,
    step: 5,
    defaultThresholds: { a: 850, b: 750, c: 600, d: 450 },
    sampleScore: 880,
    sampleFormattedScore: "880/990",
    sampleGradeLetter: "A",
    sampleGradeLabel: "Xuất sắc",
    sampleGradeDisplay: "880/990 · Xuất sắc",
    tierLabels: { a: "Xuất sắc ≥", b: "Giỏi ≥", c: "Khá ≥", d: "Đạt ≥" },
  },
  {
    value: "PassFail",
    label: "Đạt / Chưa đạt (Không phân hạng A/B/C/D)",
    shortLabel: "Đạt / Chưa đạt",
    maxScore: 100,
    step: 1,
    defaultThresholds: { a: 100, b: 80, c: 65, d: 50 },
    sampleScore: 88.5,
    sampleFormattedScore: "88.5%",
    sampleGradeLetter: "PASS",
    sampleGradeLabel: "Đạt",
    sampleGradeDisplay: "Đạt hoàn thành",
    tierLabels: { a: "Loại A ≥", b: "Loại B ≥", c: "Loại C ≥", d: "Điểm Đạt tối thiểu (%) ≥" },
  },
];

export function getGradingScaleMeta(scale: string | null | undefined): GradingScaleMeta {
  const normalized = (scale ?? "Scale100").trim().toLowerCase();
  return (
    GRADING_SCALE_OPTIONS.find((item) => item.value.toLowerCase() === normalized) ??
    GRADING_SCALE_OPTIONS[0]
  );
}

export function formatScoreValue(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score)) return "—";
  return Number.isInteger(score) ? `${score}` : score.toFixed(1);
}

export function getFormattedEvaluationScore(
  evaluation: AcademicEvaluationSummary | null | undefined,
): string {
  if (!evaluation) return "—";
  if (evaluation.formattedFinalScore) return evaluation.formattedFinalScore;
  return `${formatScoreValue(evaluation.finalScore)}/100`;
}

export function formatThresholdRuleSummary(evaluation: AcademicEvaluationSummary): string {
  const scale = getGradingScaleMeta(evaluation.gradingScale);
  const cfg = evaluation.gradingConfig;
  if (scale.value === "PassFail") {
    return `${scale.label} · Đạt ≥ ${formatScoreValue(cfg.gradeDMinScore)}%`;
  }
  if (scale.value === "IeltsBand") {
    return `${scale.shortLabel}: Xuất sắc ≥ ${cfg.gradeAMinScore.toFixed(1)} · Giỏi ≥ ${cfg.gradeBMinScore.toFixed(1)} · Khá ≥ ${cfg.gradeCMinScore.toFixed(1)} · Đạt ≥ ${cfg.gradeDMinScore.toFixed(1)}`;
  }
  if (scale.value === "Toeic990") {
    return `${scale.shortLabel}: Xuất sắc ≥ ${cfg.gradeAMinScore} · Giỏi ≥ ${cfg.gradeBMinScore} · Khá ≥ ${cfg.gradeCMinScore} · Đạt ≥ ${cfg.gradeDMinScore}`;
  }
  return `${scale.shortLabel}: A ≥ ${formatScoreValue(cfg.gradeAMinScore)} · B ≥ ${formatScoreValue(cfg.gradeBMinScore)} · C ≥ ${formatScoreValue(cfg.gradeCMinScore)} · D ≥ ${formatScoreValue(cfg.gradeDMinScore)}`;
}

/**
 * Class badge theo bảng màu khóa:
 * A / PASS: Emerald | B: Royal Academic Blue | C: Warm Amber | D: Slate | F / FAIL: Red
 */
export function getGradeBadgeClassName(gradeLetter: string | null | undefined, isGraduated = true): string {
  if (!isGraduated) {
    return "border-slate-200 bg-slate-100 text-slate-700";
  }
  switch ((gradeLetter ?? "").toUpperCase()) {
    case "A":
    case "PASS":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "B":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "C":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "D":
      return "border-slate-200 bg-slate-100 text-slate-700";
    default:
      return "border-red-200 bg-red-50 text-red-700";
  }
}

export function getGradeAdminBadgeVariant(
  evaluation: AcademicEvaluationSummary | null | undefined,
): AdminBadgeVariant {
  if (!evaluation) return "neutral";
  if (!evaluation.isGraduated) {
    return evaluation.graduationStatus === "NotPassed" ? "rose" : "neutral";
  }
  switch (evaluation.gradeLetter.toUpperCase()) {
    case "A":
    case "PASS":
      return "emerald";
    case "B":
      return "indigo";
    case "C":
      return "amber";
    case "D":
      return "neutral";
    default:
      return "rose";
  }
}

export function getShortGradeBadgeLabel(evaluation: AcademicEvaluationSummary): string {
  const scale = getGradingScaleMeta(evaluation.gradingScale);
  if (evaluation.isGraduated) {
    if (scale.value === "PassFail") return "Đạt hoàn thành";
    if (scale.value === "IeltsBand" || scale.value === "Toeic990") {
      return evaluation.gradeLabel;
    }
    return `Loại ${evaluation.gradeLetter} · ${evaluation.gradeLabel}`;
  }
  if (evaluation.graduationStatus === "NotPassed") {
    return "Chưa đạt tốt nghiệp";
  }
  if (scale.value === "PassFail") {
    return "Đang học";
  }
  return `Tạm tính: ${evaluation.gradeLetter}`;
}
