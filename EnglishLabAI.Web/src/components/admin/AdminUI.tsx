"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type ComponentPropsWithRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconMoreVertical,
  IconSearch,
} from "./AdminIcons";

// ============================================================================
// BUTTON
// ============================================================================

export type AdminButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "dangerSoft"
  | "success"
  | "warning"
  | "ai";

export type AdminButtonSize = "xs" | "sm" | "md";

const BUTTON_VARIANTS: Record<AdminButtonVariant, string> = {
  primary:
    "bg-blue-700 text-white hover:bg-blue-800 focus-visible:ring-blue-700 border border-transparent",
  secondary:
    "bg-white/85 text-slate-900 border border-slate-200 hover:bg-white hover:border-blue-700/40 focus-visible:ring-blue-700",
  ghost:
    "bg-transparent text-slate-700 border border-transparent hover:bg-slate-100/80 hover:text-slate-900 focus-visible:ring-blue-700",
  danger:
    "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600 border border-transparent",
  dangerSoft:
    "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 focus-visible:ring-red-600",
  success:
    "bg-emerald-500 text-white hover:bg-emerald-600 focus-visible:ring-emerald-500 border border-transparent",
  warning:
    "bg-amber-100 text-amber-800 border border-amber-200 hover:bg-amber-200/70 focus-visible:ring-amber-700",
  ai: "bg-blue-700 text-white hover:bg-blue-800 focus-visible:ring-blue-700 border border-transparent",
};

const BUTTON_SIZES: Record<AdminButtonSize, string> = {
  xs: "h-9 sm:h-7 px-3 sm:px-2.5 text-xs rounded gap-1.5",
  sm: "h-10 sm:h-9 px-3.5 text-xs rounded-md gap-1.5",
  md: "h-10 px-4 text-sm rounded-md gap-2",
};

export interface AdminButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  loading?: boolean;
}

export function AdminButton({
  variant = "primary",
  size = "sm",
  loading = false,
  disabled,
  className = "",
  children,
  ...rest
}: AdminButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}

// ============================================================================
// BADGE
// ============================================================================

export type AdminBadgeVariant =
  | "neutral"
  | "indigo"
  | "violet"
  | "emerald"
  | "amber"
  | "rose"
  | "sky";

const BADGE_VARIANTS: Record<AdminBadgeVariant, { wrap: string; dot: string }> = {
  neutral: {
    wrap: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-500",
  },
  indigo: {
    wrap: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-700",
  },
  violet: {
    wrap: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-700",
  },
  emerald: {
    wrap: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  amber: {
    wrap: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-700",
  },
  rose: {
    wrap: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-600",
  },
  sky: {
    wrap: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-700",
  },
};

export interface AdminBadgeProps {
  variant?: AdminBadgeVariant;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}

export function AdminBadge({
  variant = "neutral",
  dot = false,
  className = "",
  children,
}: AdminBadgeProps) {
  const style = BADGE_VARIANTS[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold ${style.wrap} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />}
      {children}
    </span>
  );
}

// ============================================================================
// PAGE HEADER & CARDS
// ============================================================================

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h1 className="font-heading text-[24px] leading-[1.3] font-semibold tracking-tight text-slate-900 sm:text-[28px]">
          {title}
        </h1>
        {description && <p className="mt-1 text-sm text-slate-700">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function AdminCard({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={`liquid-glass rounded-lg ${className}`}>{children}</div>;
}

export function AdminCardHeader({
  title,
  subtitle,
  action,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 px-5 py-4 ${className}`}
    >
      <div>
        <h2 className="font-heading text-[18px] leading-[1.35] font-semibold text-slate-900">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-700">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export interface AdminMetricItem {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: "blue" | "emerald" | "amber" | "red" | "slate";
  onClick?: () => void;
}

export function AdminMetricStrip({
  items,
  ariaLabel = "Chỉ số tổng quan",
  className = "",
}: {
  items: AdminMetricItem[];
  ariaLabel?: string;
  className?: string;
}) {
  const dotColor: Record<NonNullable<AdminMetricItem["tone"]>, string> = {
    blue: "bg-blue-700",
    emerald: "bg-emerald-500",
    amber: "bg-amber-700",
    red: "bg-red-600",
    slate: "bg-slate-600",
  };

  const count = items.length;
  const lgColsClass =
    count === 3
      ? "lg:grid-cols-3"
      : count === 5
        ? "lg:grid-cols-5"
        : count === 2
          ? "lg:grid-cols-2"
          : "lg:grid-cols-4";

  return (
    <section
      aria-label={ariaLabel}
      className={`liquid-glass grid grid-cols-2 overflow-hidden rounded-lg ${lgColsClass} ${className}`}
    >
      {items.map((item, idx) => {
        const tone = item.tone ?? "blue";
        const isLast = idx === count - 1;
        const isOddMobile = idx % 2 === 0;
        const isTopRowMobile = count > 2 && idx < count - (count % 2 === 0 ? 2 : 1);
        const spanFullLastOddMobile = count % 2 === 1 && isLast ? "col-span-2 lg:col-span-1" : "";

        const borderClasses = [
          isOddMobile && !spanFullLastOddMobile ? "border-r border-slate-200/75" : "",
          isTopRowMobile ? "border-b border-slate-200/75 lg:border-b-0" : "",
          !isLast ? "lg:border-r lg:border-slate-200/75" : "lg:border-r-0",
        ]
          .filter(Boolean)
          .join(" ");

        const content = (
          <>
            <div className="flex items-center gap-2">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor[tone]}`} />
              <p className="truncate text-xs font-medium text-slate-700">{item.label}</p>
            </div>
            <p className="font-heading mt-1.5 truncate text-[24px] leading-tight font-bold text-slate-900 tabular-nums sm:text-[26px]">
              {typeof item.value === "number" ? item.value.toLocaleString("vi-VN") : item.value}
            </p>
            {item.subtext && (
              <p className="mt-1 truncate text-xs text-slate-700">{item.subtext}</p>
            )}
          </>
        );

        if (item.onClick) {
          return (
            <button
              key={`${item.label}-${idx}`}
              type="button"
              onClick={item.onClick}
              className={`block w-full px-4 py-4 text-left transition-colors hover:bg-white/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-700 sm:px-5 ${borderClasses} ${spanFullLastOddMobile}`}
            >
              {content}
            </button>
          );
        }

        return (
          <div
            key={`${item.label}-${idx}`}
            className={`px-4 py-4 sm:px-5 ${borderClasses} ${spanFullLastOddMobile}`}
          >
            {content}
          </div>
        );
      })}
    </section>
  );
}

export function AdminStatCard({
  label,
  value,
  subtext,
  tone = "indigo",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: ReactNode;
  tone?: "indigo" | "emerald" | "amber" | "rose" | "sky" | "violet" | "slate";
}) {
  const dotColor: Record<typeof tone, string> = {
    indigo: "bg-blue-700",
    violet: "bg-blue-700",
    sky: "bg-blue-700",
    emerald: "bg-emerald-500",
    amber: "bg-amber-700",
    rose: "bg-red-600",
    slate: "bg-slate-600",
  };

  return (
    <div className="liquid-glass rounded-lg px-5 py-4">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor[tone]}`} />
        <p className="truncate text-xs font-medium text-slate-700">{label}</p>
      </div>
      <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
        {value}
      </p>
      {subtext && <p className="mt-1.5 text-xs text-slate-700">{subtext}</p>}
    </div>
  );
}

// ============================================================================
// FORM CONTROLS (INPUT, SEARCH, SELECT)
// ============================================================================

export interface AdminSearchInputProps extends InputHTMLAttributes<HTMLInputElement> {
  onClear?: () => void;
  enableShortcut?: boolean;
}

export function AdminSearchInput({
  className = "",
  value,
  onChange,
  onClear,
  onKeyDown,
  enableShortcut = true,
  ...props
}: AdminSearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasValue = typeof value === "string" ? value.length > 0 : Boolean(value);

  useEffect(() => {
    if (!enableShortcut) return;

    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      const el = inputRef.current;
      if (!el || el.offsetParent === null || el.disabled) return;

      const openDialog = document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (openDialog && !openDialog.contains(el)) return;

      const isCtrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
      const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!isCtrlK && !isSlash) return;

      const target = e.target as HTMLElement | null;
      if (
        isSlash &&
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      el.focus();
      el.select();
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [enableShortcut]);

  function triggerClear() {
    if (onClear) {
      onClear();
    } else if (onChange && inputRef.current) {
      const synthetic = {
        target: { value: "" },
        currentTarget: { value: "" },
      } as ChangeEvent<HTMLInputElement>;
      onChange(synthetic);
    }
    inputRef.current?.focus();
  }

  return (
    <div className={`relative ${className}`}>
      <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={onChange}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            if (hasValue) {
              e.preventDefault();
              triggerClear();
            } else {
              inputRef.current?.blur();
            }
          }
        }}
        className={`h-10 w-full rounded-md border border-slate-200 bg-white/90 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 ${
          hasValue ? "pr-9" : "pr-3.5"
        }`}
        {...props}
      />
      {hasValue && (
        <button
          type="button"
          onClick={triggerClear}
          aria-label="Xóa từ khóa tìm kiếm"
          title="Xóa tìm kiếm (Esc)"
          className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <IconClose className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function AdminInput({
  className = "",
  ref,
  ...props
}: ComponentPropsWithRef<"input">) {
  return (
    <input
      ref={ref}
      className={`h-10 w-full rounded-md border border-slate-200 bg-white/90 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100 disabled:text-slate-500 ${className}`}
      {...props}
    />
  );
}

function hasOptionWithValue(children: ReactNode, targetValue: string): boolean {
  let found = false;
  Children.forEach(children, (child) => {
    if (found || !isValidElement(child)) return;
    if (child.type === "option") {
      const optProps = child.props as { value?: string | number };
      if (String(optProps.value ?? "") === targetValue) {
        found = true;
      }
      return;
    }
    const nested = child.props as { children?: ReactNode };
    if (nested?.children && hasOptionWithValue(nested.children, targetValue)) {
      found = true;
    }
  });
  return found;
}

export interface AdminSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  clearable?: boolean;
  clearValue?: string;
  onClear?: () => void;
}

export function AdminSelect({
  className = "",
  children,
  clearable,
  clearValue = "",
  onClear,
  value,
  onChange,
  onKeyDown,
  disabled,
  required,
  ...props
}: AdminSelectProps) {
  const selectRef = useRef<HTMLSelectElement>(null);

  const canClear = useMemo(() => {
    if (disabled || required) return false;
    if (typeof clearable === "boolean") return clearable;
    return hasOptionWithValue(children, clearValue);
  }, [children, clearValue, clearable, disabled, required]);

  const isFiltered = canClear && value !== undefined && String(value) !== clearValue;
  const isPlaceholder = canClear && !isFiltered;

  function triggerClear() {
    if (onClear) {
      onClear();
    } else if (onChange) {
      const synthetic = {
        target: { value: clearValue },
        currentTarget: { value: clearValue },
      } as ChangeEvent<HTMLSelectElement>;
      onChange(synthetic);
    }
    selectRef.current?.focus();
  }

  return (
    <div className={`group relative ${className}`}>
      <select
        ref={selectRef}
        value={value}
        onChange={onChange}
        disabled={disabled}
        required={required}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && isFiltered) {
            e.preventDefault();
            triggerClear();
          }
        }}
        className={`h-10 w-full appearance-none rounded-md border border-slate-200 bg-white/90 pr-8 pl-3 text-sm transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100 disabled:text-slate-400 [&>option]:font-normal [&>option]:text-slate-900 ${
          isPlaceholder
            ? "text-slate-400"
            : isFiltered
              ? "font-medium text-slate-900"
              : "text-slate-900"
        }`}
        {...props}
      >
        {children}
      </select>

      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-500 transition-opacity duration-150 ${
          isFiltered
            ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
            : ""
        }`}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="m6 8 4 4 4-4" />
      </svg>

      {isFiltered && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerClear();
          }}
          aria-label="Bỏ lọc"
          title="Bỏ lọc (Esc)"
          className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400/80 transition-all duration-150 hover:bg-slate-200/75 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <IconClose className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

// ============================================================================
// TABLE, PAGINATION, SKELETON, EMPTY STATE
// ============================================================================

export function AdminTableContainer({
  children,
  footer,
  className = "",
}: {
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`liquid-glass overflow-hidden rounded-lg ${className}`}>
      <div className="overflow-x-auto">{children}</div>
      {footer}
    </div>
  );
}

function buildPaginationPages(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function AdminPagination({
  page,
  totalPages,
  totalItems,
  itemLabel = "bản ghi",
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const pageNumbers = buildPaginationPages(safePage, safeTotalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/75 bg-white/40 px-4 py-3 text-xs text-slate-700">
      <span>
        Trang <strong className="text-slate-900 tabular-nums">{safePage}</strong> /{" "}
        <strong className="text-slate-900 tabular-nums">{safeTotalPages}</strong> · Tổng{" "}
        <strong className="text-slate-900 tabular-nums">{totalItems.toLocaleString("vi-VN")}</strong>{" "}
        {itemLabel}
      </span>
      <nav aria-label="Phân trang bảng dữ liệu" className="flex items-center gap-1">
        <AdminButton
          type="button"
          variant="secondary"
          size="xs"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          <IconChevronLeft className="h-3.5 w-3.5" />
          <span>Trước</span>
        </AdminButton>

        <div className="hidden items-center gap-1 sm:flex">
          {pageNumbers.map((item, idx) =>
            item === "ellipsis" ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-500 select-none">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === safePage ? "page" : undefined}
                disabled={item === safePage}
                onClick={() => onPageChange(item)}
                className={`inline-flex h-9 min-w-9 items-center justify-center rounded px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-7 sm:min-w-7 ${
                  item === safePage
                    ? "bg-blue-700 text-white"
                    : "border border-slate-200 bg-white/80 text-slate-700 hover:border-blue-700/40 hover:text-blue-700"
                }`}
              >
                {item}
              </button>
            ),
          )}
        </div>

        <AdminButton
          type="button"
          variant="secondary"
          size="xs"
          disabled={safePage >= safeTotalPages}
          onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
        >
          <span>Sau</span>
          <IconChevronRight className="h-3.5 w-3.5" />
        </AdminButton>
      </nav>
    </div>
  );
}

export function AdminTableSkeleton({ rows = 5, columns = 6 }: { rows?: number; columns?: number }) {
  return (
    <div className="liquid-glass overflow-hidden rounded-lg">
      <div className="border-b border-slate-200/70 bg-slate-50/70 px-4 py-3.5">
        <div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-200" />
      </div>
      <div className="divide-y divide-slate-200/70">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="grid gap-4 px-4 py-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: columns }).map((__, colIdx) => (
              <div
                key={colIdx}
                className="h-4 animate-pulse rounded bg-slate-200/60"
                style={{ width: colIdx === 0 ? "60%" : "85%" }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminEmptyState({
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="liquid-glass flex flex-col items-center justify-center rounded-lg border-dashed border-slate-300 px-6 py-12 text-center">
      <p className="font-heading text-base font-semibold text-slate-900">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-700">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ============================================================================
// MODAL & CONFIRMATION DIALOG
// ============================================================================

export function AdminModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-2xl",
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`liquid-glass-elevated flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-lg border border-slate-200/80 ${maxWidthClass}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-heading text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-700">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8 sm:w-8"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/70 bg-slate-50/70 px-4 py-3 sm:gap-2.5 sm:px-6 sm:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  variant = "danger",
  loading = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary" | "success" | "warning";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape" && !loading) onCancel();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const iconStyle =
    variant === "danger"
      ? "bg-red-50 text-red-600"
      : variant === "success"
        ? "bg-emerald-50 text-emerald-600"
        : variant === "warning"
          ? "bg-amber-100 text-amber-800"
          : "bg-blue-50 text-blue-700";

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div className="liquid-glass-elevated w-full max-w-md overflow-hidden rounded-lg border border-slate-200/80">
        <div className="flex items-start gap-4 p-6">
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${iconStyle}`}>
            <IconAlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-heading text-base font-semibold text-slate-900">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{description}</p>
            {children}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/70 bg-slate-50/70 px-6 py-3.5">
          <AdminButton type="button" variant="secondary" size="sm" disabled={loading} onClick={onCancel}>
            {cancelLabel}
          </AdminButton>
          <AdminButton
            type="button"
            variant={variant === "warning" ? "primary" : variant}
            size="sm"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AdminButton>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// DROPDOWN
// ============================================================================

export function AdminDropdown({
  trigger,
  children,
  align = "right",
  widthClass = "sm:w-64",
}: {
  trigger: (isOpen: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  widthClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        setOpen(false);
        rootRef.current?.querySelector<HTMLElement>("button, a")?.focus();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <div onClick={() => setOpen((prev) => !prev)}>{trigger(open)}</div>
      {open && (
        <div
          className={`liquid-glass-elevated fixed inset-x-3 top-[80px] z-50 overflow-hidden rounded-lg border border-slate-200/80 sm:absolute sm:inset-x-auto sm:top-auto sm:mt-2 ${
            align === "right" ? "sm:right-0" : "sm:left-0"
          } ${widthClass}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function AdminRowActionMenu({
  ariaLabel = "Thao tác",
  disabled = false,
  widthClass = "w-48",
  children,
}: {
  ariaLabel?: string;
  disabled?: boolean;
  widthClass?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number; openUp: boolean }>({
    top: 0,
    right: 0,
    openUp: false,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function handleViewportChange() {
      setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [open]);

  function handleToggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 220 && rect.top > 220;
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
      openUp,
    });
    setOpen(true);
  }

  return (
    <div className="inline-flex">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={handleToggle}
        className={`inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-8 ${
          open
            ? "border-blue-700/40 bg-blue-50 text-blue-700"
            : "border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        <IconMoreVertical className="h-4 w-4" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: coords.top,
              right: coords.right,
              transform: coords.openUp ? "translateY(-100%)" : undefined,
            }}
            className={`liquid-glass-elevated z-[70] overflow-hidden rounded-lg border border-slate-200/90 p-1.5 ${widthClass}`}
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </div>
  );
}
