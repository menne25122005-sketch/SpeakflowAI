"use client";

import type { KeyboardEvent } from "react";

const STAR_LABELS: Record<number, string> = {
  1: "Rất chưa hài lòng",
  2: "Cần cải thiện nhiều",
  3: "Tạm ổn",
  4: "Tốt, hài lòng",
  5: "Rất hài lòng, xuất sắc",
};

function StarGlyph({ filled, sizeClass }: { filled: boolean; sizeClass: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`${sizeClass} shrink-0 ${filled ? "text-amber-500" : "text-slate-300"}`}
      fill="currentColor"
    >
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.168 3.595a1 1 0 0 0 .95.69h3.78c.969 0 1.371 1.24.588 1.81l-3.058 2.222a1 1 0 0 0-.364 1.118l1.168 3.595c.3.921-.755 1.688-1.54 1.118l-3.058-2.222a1 1 0 0 0-1.175 0l-3.058 2.222c-.784.57-1.838-.197-1.539-1.118l1.168-3.595a1 1 0 0 0-.364-1.118L2.563 9.022c-.783-.57-.38-1.81.588-1.81h3.78a1 1 0 0 0 .95-.69l1.168-3.595Z" />
    </svg>
  );
}

export function StarRatingDisplay({
  rating,
  size = "sm",
}: {
  rating: number;
  size?: "xs" | "sm" | "md";
}) {
  const rounded = Math.round(rating);
  const sizeClass = size === "xs" ? "h-3.5 w-3.5" : size === "md" ? "h-5 w-5" : "h-4 w-4";

  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`Đánh giá ${rating} trên 5 sao`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarGlyph key={star} filled={star <= rounded} sizeClass={sizeClass} />
      ))}
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
  ariaLabel = "Chọn số sao đánh giá",
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, star: number) {
    if (e.nativeEvent.isComposing || disabled) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Math.min(5, star + 1));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(1, star - 1));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={ariaLabel} className="inline-flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => {
          const checked = value === star;
          const filled = star <= value;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${star} sao — ${STAR_LABELS[star]}`}
              disabled={disabled}
              onClick={() => onChange(star)}
              onKeyDown={(e) => handleKeyDown(e, star)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-transparent transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <StarGlyph filled={filled} sizeClass="h-6 w-6" />
            </button>
          );
        })}
      </div>
      <span className="text-xs font-semibold text-amber-800">
        {value}/5 · {STAR_LABELS[value] ?? ""}
      </span>
    </div>
  );
}
