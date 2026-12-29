"use client";

import { useMemo } from "react";

type SectionTone = "error" | "warning" | "success" | "action" | "neutral";

interface ParsedAiSection {
  label?: string;
  body: string;
  tone: SectionTone;
}

interface ParsedAiDiagnosis {
  skillPoint: string | null;
  sections: ParsedAiSection[];
}

const TONE_META: Record<SectionTone, { dot: string; labelColor: string }> = {
  error: { dot: "bg-red-600", labelColor: "text-red-700" },
  warning: { dot: "bg-amber-700", labelColor: "text-amber-800" },
  success: { dot: "bg-emerald-500", labelColor: "text-emerald-700" },
  action: { dot: "bg-blue-700", labelColor: "text-blue-700" },
  neutral: { dot: "bg-slate-500", labelColor: "text-slate-900" },
};

function inferTone(label: string, index: number): SectionTone {
  const lower = label.toLowerCase();
  if (lower.includes("sai ở đâu") || lower.includes("chẩn đoán")) return "error";
  if (lower.includes("chọn sai") || lower.includes("chưa đúng")) return "warning";
  if (lower.includes("đáp án đúng") || lower.includes("chính xác")) return "success";
  if (
    lower.includes("cần làm") ||
    lower.includes("lần sau") ||
    lower.includes("mẹo") ||
    lower.includes("khắc phục")
  ) {
    return "action";
  }
  if (index === 0) return "error";
  if (index === 1) return "warning";
  if (index === 2) return "success";
  return "action";
}

function formatReadableSteps(body: string, tone: SectionTone): string {
  if (tone !== "action") return body;
  return body
    .replace(/\s+(?=Bước\s+[2-9]\s*:)/gi, "\n")
    .replace(/\s+(?=Ví dụ(?:\s+áp dụng)?\s*:)/gi, "\n")
    .trim();
}

export function parseSpecialistAiDiagnosis(text: string): ParsedAiDiagnosis {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let skillPoint: string | null = null;
  const sections: ParsedAiSection[] = [];

  for (const rawLine of lines) {
    const cleaned = rawLine.replace(/^[-*•]\s*/, "").replace(/\*\*/g, "");

    const skillMatch = cleaned.match(/^(?:chủ điểm(?:\s+kiến thức)?|kiến thức trọng tâm)\s*:\s*(.+)$/i);
    if (skillMatch && !skillPoint) {
      skillPoint = skillMatch[1].trim();
      continue;
    }

    const match = cleaned.match(/^(\d+\.\s*[^:]{3,75}):\s*(.*)$/);
    if (match) {
      const label = match[1].trim();
      const body = match[2].trim();
      sections.push({
        label,
        body,
        tone: inferTone(label, sections.length),
      });
    } else if (sections.length > 0) {
      const last = sections[sections.length - 1];
      last.body = last.body ? `${last.body}\n${cleaned}` : cleaned;
    } else {
      sections.push({
        body: cleaned,
        tone: "neutral",
      });
    }
  }

  for (const section of sections) {
    section.body = formatReadableSteps(section.body, section.tone);
  }

  return { skillPoint, sections };
}

export function isLegacyShallowExplanation(text: string | null | undefined): boolean {
  if (!text) return false;
  const { skillPoint, sections } = parseSpecialistAiDiagnosis(text);
  const hasWhereWrong = sections.some((s) =>
    (s.label ?? "").toLowerCase().includes("sai ở đâu"),
  );
  const hasHowToFix = sections.some((s) =>
    (s.label ?? "").toLowerCase().includes("cần làm"),
  );
  return !skillPoint || !hasWhereWrong || !hasHowToFix;
}

interface AiExplanationPanelProps {
  explanation: string | null | undefined;
  retrying?: boolean;
  onRetryMissing?: () => void;
  onRegenerateDeep?: () => void;
}

export function AiExplanationPanel({
  explanation,
  retrying = false,
  onRetryMissing,
  onRegenerateDeep,
}: AiExplanationPanelProps) {
  const parsed = useMemo(
    () => (explanation ? parseSpecialistAiDiagnosis(explanation) : { skillPoint: null, sections: [] }),
    [explanation],
  );
  const isLegacy = useMemo(
    () => Boolean(explanation && isLegacyShallowExplanation(explanation)),
    [explanation],
  );

  return (
    <div className="rounded-r-md border-l-2 border-blue-700 bg-blue-50/55 px-4 py-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-bold tracking-[0.06em] text-blue-800 uppercase">
            Phân tích chuyên môn từ English Lab AI
          </p>
          {parsed.skillPoint && (
            <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded bg-amber-100/90 px-2.5 py-1 text-xs leading-snug font-semibold text-amber-800">
              <span>Chủ điểm:</span>
              <span className="font-bold">{parsed.skillPoint}</span>
            </div>
          )}
        </div>

        {onRegenerateDeep && explanation && isLegacy && (
          <button
            type="button"
            disabled={retrying}
            onClick={onRegenerateDeep}
            className="inline-flex h-9 w-fit shrink-0 items-center justify-center rounded-md border border-blue-700/40 bg-white px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50 sm:h-8"
          >
            {retrying ? "Đang phân tích sâu..." : "Nâng cấp phân tích chuyên sâu"}
          </button>
        )}
      </div>

      {parsed.sections.length > 0 ? (
        <div className="mt-2.5 divide-y divide-blue-200/60">
          {parsed.sections.map((section, idx) => {
            const meta = TONE_META[section.tone];
            return (
              <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                {section.label && (
                  <p
                    className={`flex items-center gap-1.5 text-xs font-semibold ${meta.labelColor}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
                    />
                    <span>{section.label}</span>
                  </p>
                )}
                {section.body && (
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-800">
                    {section.body}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-600">
            Chưa có phân tích chuyên môn AI cho câu này. Bạn có thể đối chiếu với đáp án đúng hoặc tạo phân tích chuyên sâu AI.
          </p>
          {onRetryMissing && (
            <button
              type="button"
              disabled={retrying}
              onClick={onRetryMissing}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-blue-700 bg-white px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:opacity-50"
            >
              {retrying ? "Đang phân tích..." : "Tạo phân tích chuyên sâu AI"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
