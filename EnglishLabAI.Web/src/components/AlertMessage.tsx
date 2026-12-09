"use client";

interface AlertMessageProps {
  variant: "success" | "error" | "warning" | "info";
  message: string;
  details?: string[];
  onClose?: () => void;
  className?: string;
}

const VARIANT_STYLES: Record<AlertMessageProps["variant"], string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  error: "border-rose-200 bg-rose-50 text-rose-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  info: "border-indigo-200 bg-indigo-50 text-indigo-900",
};

export function AlertMessage({
  variant,
  message,
  details,
  onClose,
  className = "",
}: AlertMessageProps) {
  if (!message) {
    return null;
  }

  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 text-sm shadow-xs ${VARIANT_STYLES[variant]} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="font-medium leading-relaxed">{message}</p>
          {details && details.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs opacity-90">
              {details.map((item, idx) => (
                <li key={`${idx}-${item}`}>{item}</li>
              ))}
            </ul>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thông báo"
            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold opacity-70 transition hover:opacity-100"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
