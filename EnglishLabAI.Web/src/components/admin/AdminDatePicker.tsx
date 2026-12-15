"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { IconClose } from "./AdminIcons";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const MONTH_LABELS = [
  "Tháng 1",
  "Tháng 2",
  "Tháng 3",
  "Tháng 4",
  "Tháng 5",
  "Tháng 6",
  "Tháng 7",
  "Tháng 8",
  "Tháng 9",
  "Tháng 10",
  "Tháng 11",
  "Tháng 12",
] as const;
const MONTH_SHORT_LABELS = [
  "Th 1",
  "Th 2",
  "Th 3",
  "Th 4",
  "Th 5",
  "Th 6",
  "Th 7",
  "Th 8",
  "Th 9",
  "Th 10",
  "Th 11",
  "Th 12",
] as const;

const POPOVER_WIDTH = 288;
const POPOVER_ESTIMATED_HEIGHT = 336;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseIsoDate(iso?: string | null): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
  return { year, month, day };
}

function formatDisplayDate(iso?: string | null): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return "";
  return `${pad2(parsed.day)}/${pad2(parsed.month + 1)}/${parsed.year}`;
}

function shiftIsoDays(iso: string, deltaDays: number): string {
  const parsed = parseIsoDate(iso);
  const base = parsed ? new Date(parsed.year, parsed.month, parsed.day) : new Date();
  base.setDate(base.getDate() + deltaDays);
  return toIsoDate(base.getFullYear(), base.getMonth(), base.getDate());
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Monday (0) .. Sunday (6)
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
    });
  }
  return cells;
}

function IconCalendarSmall({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      className={className}
    >
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path strokeLinecap="round" d="M8 2.5v3M16 2.5v3M3 9.5h18" />
    </svg>
  );
}

function IconArrowRightThin({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className={className}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.25 8h9.5m-3.25-3.25L12.75 8 9.5 11.25" />
    </svg>
  );
}

type CalendarViewMode = "day" | "month" | "year";

interface CalendarPopoverProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  selectedDate?: string;
  rangeStart?: string;
  rangeEnd?: string;
  rangeActivePart?: "from" | "to";
  minDate?: string;
  maxDate?: string;
  onSelectDate: (iso: string) => void;
  onClose: (restoreFocus?: boolean) => void;
}

function CalendarPopover({
  open,
  anchorRef,
  selectedDate,
  rangeStart,
  rangeEnd,
  rangeActivePart,
  minDate,
  maxDate,
  onSelectDate,
  onClose,
}: CalendarPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const todayIso = useMemo(() => getTodayIso(), []);

  const initialAnchorDate = useMemo(() => {
    return (
      parseIsoDate(selectedDate) ??
      parseIsoDate(rangeStart) ??
      parseIsoDate(minDate) ??
      parseIsoDate(todayIso)!
    );
  }, [selectedDate, rangeStart, minDate, todayIso]);

  const [viewYear, setViewYear] = useState(initialAnchorDate.year);
  const [viewMonth, setViewMonth] = useState(initialAnchorDate.month);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("day");
  const [focusedIso, setFocusedIso] = useState<string>(
    selectedDate || rangeStart || todayIso,
  );
  const [keyboardNavActive, setKeyboardNavActive] = useState(false);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });

  const updatePosition = useCallback(() => {
    const anchorEl = anchorRef.current;
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const margin = 10;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp =
      spaceBelow < POPOVER_ESTIMATED_HEIGHT && rect.top > POPOVER_ESTIMATED_HEIGHT;

    let left = rect.left;
    if (left + POPOVER_WIDTH > window.innerWidth - margin) {
      left = rect.right - POPOVER_WIDTH;
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - POPOVER_WIDTH - margin));

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      openUp,
    });
  }, [anchorRef]);

  useEffect(() => {
    if (!open) return;
    const next =
      parseIsoDate(selectedDate) ??
      parseIsoDate(rangeStart) ??
      parseIsoDate(minDate) ??
      parseIsoDate(todayIso)!;
    const raf = window.requestAnimationFrame(() => {
      setViewYear(next.year);
      setViewMonth(next.month);
      setViewMode("day");
      setFocusedIso(selectedDate || rangeStart || minDate || todayIso);
      setKeyboardNavActive(false);
      setHoverIso(null);
      updatePosition();
      gridRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, selectedDate, rangeStart, minDate, todayIso, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      const anchorEl = anchorRef.current;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        (!anchorEl || !anchorEl.contains(target))
      ) {
        onClose(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose(true);
      }
    }

    function handleViewport() {
      updatePosition();
    }

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleViewport, true);
    window.addEventListener("resize", handleViewport);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleViewport, true);
      window.removeEventListener("resize", handleViewport);
    };
  }, [open, anchorRef, onClose, updatePosition]);

  const cells = useMemo(() => buildCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const isDisabled = useCallback(
    (iso: string) => {
      if (minDate && iso < minDate) return true;
      if (maxDate && iso > maxDate) return true;
      return false;
    },
    [minDate, maxDate],
  );

  const isMonthDisabled = useCallback(
    (year: number, monthIndex: number) => {
      const monthFirst = toIsoDate(year, monthIndex, 1);
      const lastDay = new Date(year, monthIndex + 1, 0).getDate();
      const monthLast = toIsoDate(year, monthIndex, lastDay);
      if (minDate && monthLast < minDate) return true;
      if (maxDate && monthFirst > maxDate) return true;
      return false;
    },
    [minDate, maxDate],
  );

  const isYearDisabled = useCallback(
    (year: number) => {
      if (minDate && `${year}-12-31` < minDate) return true;
      if (maxDate && `${year}-01-01` > maxDate) return true;
      return false;
    },
    [minDate, maxDate],
  );

  const decadeStart = Math.floor(viewYear / 12) * 12;

  function stepMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function handleGridKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || viewMode !== "day") return;
    let delta = 0;
    if (e.key === "ArrowLeft") delta = -1;
    else if (e.key === "ArrowRight") delta = 1;
    else if (e.key === "ArrowUp") delta = -7;
    else if (e.key === "ArrowDown") delta = 7;
    else if (e.key === "PageUp") {
      e.preventDefault();
      stepMonth(-1);
      return;
    } else if (e.key === "PageDown") {
      e.preventDefault();
      stepMonth(1);
      return;
    } else if (e.key === "Enter" || e.key === " ") {
      if (focusedIso && !isDisabled(focusedIso)) {
        e.preventDefault();
        onSelectDate(focusedIso);
      }
      return;
    } else {
      return;
    }

    e.preventDefault();
    setKeyboardNavActive(true);
    const nextIso = shiftIsoDays(focusedIso || todayIso, delta);
    const parsed = parseIsoDate(nextIso);
    if (parsed) {
      setFocusedIso(nextIso);
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }

  // Range preview on hover when choosing End Date
  const previewEnd =
    rangeActivePart === "to" &&
    rangeStart &&
    hoverIso &&
    hoverIso >= rangeStart &&
    !isDisabled(hoverIso)
      ? hoverIso
      : undefined;
  const effectiveStart = rangeStart;
  const effectiveEnd = rangeEnd || previewEnd;
  const hasRangeBand = Boolean(effectiveStart && effectiveEnd && effectiveEnd > effectiveStart);

  if (!open || typeof document === "undefined") return null;

  const canPickToday = !isDisabled(todayIso);

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Chọn ngày"
      style={{
        position: "fixed",
        top: coords.top,
        left: coords.left,
        width: POPOVER_WIDTH,
        transform: coords.openUp ? "translateY(-100%)" : undefined,
      }}
      className="z-[70] overflow-hidden rounded-lg border border-slate-200/90 bg-white/[0.98] shadow-[0_12px_32px_rgba(15,23,42,0.10),0_2px_6px_rgba(15,23,42,0.04)] backdrop-blur-xl select-none"
    >
      {/* Header điều hướng tháng / năm */}
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() =>
              viewMode === "year"
                ? setViewYear((y) => y - 12)
                : setViewYear((y) => y - 1)
            }
            aria-label={viewMode === "year" ? "12 năm trước" : "Năm trước"}
            title={viewMode === "year" ? "12 năm trước" : "Năm trước"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.65} className="h-3.5 w-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="m10.5 14-4-4 4-4M14.5 14l-4-4 4-4" />
            </svg>
          </button>
          {viewMode === "day" && (
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              aria-label="Tháng trước"
              title="Tháng trước"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.65} className="h-3.5 w-3.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="m12 14-4-4 4-4" />
              </svg>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          {viewMode !== "year" && (
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === "month" ? "day" : "month"))}
              className={`rounded-md px-1.5 py-0.5 font-heading text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none ${
                viewMode === "month"
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-900 hover:bg-slate-100 hover:text-blue-700"
              }`}
            >
              {MONTH_SHORT_LABELS[viewMonth]}
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === "year" ? "day" : "year"))}
            className={`rounded-md px-1.5 py-0.5 font-heading text-sm font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none ${
              viewMode === "year"
                ? "bg-blue-50 text-blue-700"
                : "text-slate-900 hover:bg-slate-100 hover:text-blue-700"
            }`}
          >
            {viewMode === "year" ? `${decadeStart} – ${decadeStart + 11}` : viewYear}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          {viewMode === "day" && (
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Tháng sau"
              title="Tháng sau"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none"
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.65} className="h-3.5 w-3.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8 6 4 4-4 4" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              viewMode === "year"
                ? setViewYear((y) => y + 12)
                : setViewYear((y) => y + 1)
            }
            aria-label={viewMode === "year" ? "12 năm sau" : "Năm sau"}
            title={viewMode === "year" ? "12 năm sau" : "Năm sau"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none"
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.65} className="h-3.5 w-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="m5.5 6 4 4-4 4M9.5 6l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>

      {/* Thân lịch — lưới 4px thoáng sáng */}
      {viewMode === "day" && (
        <div
          ref={gridRef}
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          onMouseLeave={() => setHoverIso(null)}
          className="px-[18px] py-3 focus:outline-none"
        >
          <div className="mb-2 grid grid-cols-7 text-center">
            {WEEKDAY_LABELS.map((dayLabel, idx) => (
              <span
                key={dayLabel}
                className={`text-xs font-medium ${
                  idx === 6 ? "text-slate-400" : "text-slate-600"
                }`}
              >
                {dayLabel}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1 text-center">
            {cells.map((cell, index) => {
              const disabled = isDisabled(cell.iso);
              const prevDisabled = index % 7 > 0 && isDisabled(cells[index - 1].iso);
              const nextDisabled = index % 7 < 6 && isDisabled(cells[index + 1].iso);

              const isStart = Boolean(effectiveStart && cell.iso === effectiveStart);
              const isConfirmedEnd = Boolean(rangeEnd && cell.iso === rangeEnd);
              const isPreviewEnd = Boolean(!rangeEnd && previewEnd && cell.iso === previewEnd);
              const isSingleSelected = Boolean(
                !rangeActivePart && selectedDate && cell.iso === selectedDate,
              );
              const isSolidEndpoint = isSingleSelected || isStart || isConfirmedEnd;

              const isBetween = Boolean(
                hasRangeBand &&
                  effectiveStart &&
                  effectiveEnd &&
                  cell.iso > effectiveStart &&
                  cell.iso < effectiveEnd,
              );
              const isToday = cell.iso === todayIso;
              const isKbFocused = keyboardNavActive && cell.iso === focusedIso;
              const colIdx = index % 7;

              const showLeftHalf = hasRangeBand && (isConfirmedEnd || isPreviewEnd) && colIdx > 0;
              const showRightHalf = hasRangeBand && isStart && colIdx < 6;

              const disabledBandClass = disabled
                ? `bg-slate-100/70 ${!prevDisabled ? "rounded-l-md" : ""} ${!nextDisabled ? "rounded-r-md" : ""}`
                : "";

              const betweenBandClass =
                !disabled && isBetween
                  ? `bg-blue-50 ${colIdx === 0 ? "rounded-l-md" : ""} ${colIdx === 6 ? "rounded-r-md" : ""}`
                  : "";

              return (
                <div
                  key={cell.iso}
                  className={`relative flex h-8 items-center justify-center ${disabledBandClass} ${betweenBandClass}`}
                >
                  {showLeftHalf && !disabled && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-blue-50"
                    />
                  )}
                  {showRightHalf && !disabled && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-blue-50"
                    />
                  )}

                  <button
                    type="button"
                    disabled={disabled}
                    onMouseEnter={() => {
                      setKeyboardNavActive(false);
                      if (!disabled) setHoverIso(cell.iso);
                    }}
                    onClick={() => {
                      if (!disabled) onSelectDate(cell.iso);
                    }}
                    className={`relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-md text-[13px] tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none ${
                      isKbFocused ? "ring-2 ring-blue-700/45" : ""
                    } ${
                      disabled
                        ? "cursor-not-allowed text-slate-300"
                        : isSolidEndpoint
                          ? "bg-blue-700 font-semibold text-white hover:bg-blue-800"
                          : isPreviewEnd
                            ? "border border-blue-700/50 bg-blue-100/90 font-semibold text-blue-800"
                            : isToday
                              ? "border border-blue-700 font-semibold text-blue-700 hover:bg-blue-50"
                              : isBetween
                                ? "font-medium text-blue-800 hover:bg-blue-100/80"
                                : cell.inCurrentMonth
                                  ? "text-slate-900 hover:bg-slate-100"
                                  : "text-slate-300 hover:bg-slate-100/70 hover:text-slate-500"
                    }`}
                  >
                    {cell.day}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === "month" && (
        <div className="grid grid-cols-3 gap-1.5 p-3">
          {MONTH_LABELS.map((label, idx) => {
            const active = idx === viewMonth;
            const disabled = isMonthDisabled(viewYear, idx);
            return (
              <button
                key={label}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (disabled) return;
                  setViewMonth(idx);
                  setViewMode("day");
                }}
                className={`h-9 rounded-md text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none ${
                  disabled
                    ? "cursor-not-allowed bg-slate-50 text-slate-300"
                    : active
                      ? "bg-blue-700 text-white"
                      : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {viewMode === "year" && (
        <div className="grid grid-cols-3 gap-1.5 p-3">
          {Array.from({ length: 12 }, (_, idx) => decadeStart + idx).map((yr) => {
            const active = yr === viewYear;
            const disabled = isYearDisabled(yr);
            return (
              <button
                key={yr}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (disabled) return;
                  setViewYear(yr);
                  setViewMode("month");
                }}
                className={`h-9 rounded-md text-xs font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none ${
                  disabled
                    ? "cursor-not-allowed bg-slate-50 text-slate-300"
                    : active
                      ? "bg-blue-700 text-white"
                      : "text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                {yr}
              </button>
            );
          })}
        </div>
      )}

      {/* Footer tối giản — 1 nút Hôm nay sạch sẽ */}
      <div className="border-t border-slate-100 px-3 py-2 text-center">
        <button
          type="button"
          disabled={!canPickToday}
          onClick={() => {
            if (!canPickToday) return;
            onSelectDate(todayIso);
          }}
          className="inline-flex h-7 items-center justify-center rounded-md px-3 text-[13px] font-medium text-blue-700 transition-colors duration-150 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent motion-reduce:transition-none"
        >
          Hôm nay
        </button>
      </div>
    </div>,
    document.body,
  );
}

// ============================================================================
// ADMIN DATE PICKER (Single Date — Vietnamese Calendar Popover)
// ============================================================================

export interface AdminDatePickerProps {
  value: string;
  onChange: (nextIso: string) => void;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  disabled?: boolean;
  clearable?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function AdminDatePicker({
  value,
  onChange,
  placeholder = "Chọn ngày",
  minDate,
  maxDate,
  disabled = false,
  clearable = true,
  ariaLabel,
  className = "",
}: AdminDatePickerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const displayText = formatDisplayDate(value);
  const hasValue = Boolean(displayText);

  const handleClose = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      buttonRef.current?.focus();
    }
  }, []);

  return (
    <div ref={triggerRef} className={`group relative w-full ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel ?? placeholder}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" && !open && !disabled) {
            e.preventDefault();
            setOpen(true);
          } else if (e.key === "Escape" && hasValue && clearable && !open) {
            e.preventDefault();
            onChange("");
          }
        }}
        className={`flex h-10 w-full items-center justify-between rounded-md border bg-white/95 pr-8 pl-3 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 motion-reduce:transition-none ${
          open
            ? "border-blue-700 ring-2 ring-blue-700/15"
            : "border-slate-200 hover:border-slate-300 focus-visible:border-blue-700"
        }`}
      >
        <span
          className={`truncate tabular-nums ${
            hasValue ? "font-medium text-slate-900" : "text-slate-400"
          }`}
        >
          {hasValue ? displayText : placeholder}
        </span>
      </button>

      <IconCalendarSmall
        className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400 transition-opacity duration-150 motion-reduce:transition-none ${
          hasValue && clearable && !disabled
            ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
            : ""
        }`}
      />

      {hasValue && clearable && !disabled && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
            setOpen(false);
            buttonRef.current?.focus();
          }}
          aria-label={`Xóa ${ariaLabel ?? placeholder}`}
          title="Bỏ lọc ngày (Esc)"
          className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400/80 transition-all duration-150 hover:bg-slate-200/75 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <IconClose className="h-3 w-3" />
        </button>
      )}

      <CalendarPopover
        open={open}
        anchorRef={triggerRef}
        selectedDate={value}
        minDate={minDate}
        maxDate={maxDate}
        onSelectDate={(iso) => {
          onChange(iso);
          setOpen(false);
          buttonRef.current?.focus();
        }}
        onClose={handleClose}
      />
    </div>
  );
}

// ============================================================================
// ADMIN DATE RANGE INPUT (Unified [ Từ ngày → Đến ngày ] with Strict Range Lock)
// ============================================================================

export interface AdminDateRangeInputProps {
  fromDate: string;
  toDate: string;
  onChange: (nextFrom: string, nextTo: string) => void;
  fromLabel?: string;
  toLabel?: string;
  fromPlaceholder?: string;
  toPlaceholder?: string;
  clearLabel?: string;
  className?: string;
  disabled?: boolean;
}

export function AdminDateRangeInput({
  fromDate,
  toDate,
  onChange,
  fromLabel = "Từ ngày",
  toLabel = "Đến ngày",
  fromPlaceholder = "Từ ngày",
  toPlaceholder = "Đến ngày",
  clearLabel = "Xóa khoảng ngày",
  className = "",
  disabled = false,
}: AdminDateRangeInputProps) {
  const [activePart, setActivePart] = useState<"from" | "to" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fromBtnRef = useRef<HTMLButtonElement>(null);
  const toBtnRef = useRef<HTMLButtonElement>(null);

  const fromDisplay = formatDisplayDate(fromDate);
  const toDisplay = formatDisplayDate(toDate);
  const hasValue = Boolean(fromDate || toDate);
  const isOpen = activePart !== null;

  const handleClose = useCallback(
    (restoreFocus = false) => {
      const lastPart = activePart;
      setActivePart(null);
      if (restoreFocus) {
        if (lastPart === "to") toBtnRef.current?.focus();
        else fromBtnRef.current?.focus();
      }
    },
    [activePart],
  );

  function handleSelectDate(iso: string) {
    if (activePart === "from") {
      // Nếu chọn ngày bắt đầu lớn hơn ngày kết thúc cũ -> xóa ngày kết thúc cũ để chọn lại >= ngày bắt đầu mới
      if (toDate && iso > toDate) {
        onChange(iso, "");
      } else {
        onChange(iso, toDate);
      }
      setActivePart("to");
      return;
    }

    if (activePart === "to") {
      // Khóa chặt: không cho phép ngày kết thúc < ngày bắt đầu
      if (fromDate && iso < fromDate) return;
      onChange(fromDate, iso);
      setActivePart(null);
      toBtnRef.current?.focus();
    }
  }

  function handleClearAll() {
    onChange("", "");
    setActivePart(null);
    fromBtnRef.current?.focus();
  }

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={`${fromLabel} – ${toLabel}`}
      className={`group relative flex h-10 w-full items-center gap-1 rounded-md border bg-white/95 py-1 pr-8 pl-1 transition-colors duration-150 sm:inline-flex sm:w-auto sm:shrink-0 motion-reduce:transition-none ${
        isOpen
          ? "border-blue-700 ring-2 ring-blue-700/15"
          : "border-slate-200 hover:border-slate-300 focus-within:border-blue-700 focus-within:ring-2 focus-within:ring-blue-700/15"
      } ${disabled ? "cursor-not-allowed bg-slate-100 opacity-75" : ""} ${className}`}
    >
      <button
        ref={fromBtnRef}
        type="button"
        disabled={disabled}
        aria-label={fromLabel}
        aria-haspopup="dialog"
        aria-expanded={activePart === "from"}
        onClick={() => {
          if (disabled) return;
          setActivePart((prev) => (prev === "from" ? null : "from"));
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" && !disabled) {
            e.preventDefault();
            setActivePart("from");
          } else if (e.key === "Escape" && fromDate && !isOpen) {
            e.preventDefault();
            onChange("", toDate);
          }
        }}
        className={`flex h-full min-w-0 flex-1 items-center rounded px-2 text-left text-[13px] tabular-nums transition-colors duration-150 focus-visible:outline-none sm:w-[98px] sm:flex-none motion-reduce:transition-none ${
          activePart === "from"
            ? "bg-blue-50/90 font-medium text-blue-700"
            : fromDisplay
              ? "font-medium text-slate-900 hover:bg-slate-100/75"
              : "text-slate-400 hover:bg-slate-100/75"
        }`}
      >
        <span className="truncate">{fromDisplay || fromPlaceholder}</span>
      </button>

      <IconArrowRightThin className="h-3.5 w-3.5 shrink-0 text-slate-300" />

      <button
        ref={toBtnRef}
        type="button"
        disabled={disabled}
        aria-label={toLabel}
        aria-haspopup="dialog"
        aria-expanded={activePart === "to"}
        onClick={() => {
          if (disabled) return;
          setActivePart((prev) => (prev === "to" ? null : "to"));
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" && !disabled) {
            e.preventDefault();
            setActivePart("to");
          } else if (e.key === "Escape" && toDate && !isOpen) {
            e.preventDefault();
            onChange(fromDate, "");
          }
        }}
        className={`flex h-full min-w-0 flex-1 items-center rounded px-2 text-left text-[13px] tabular-nums transition-colors duration-150 focus-visible:outline-none sm:w-[98px] sm:flex-none motion-reduce:transition-none ${
          activePart === "to"
            ? "bg-blue-50/90 font-medium text-blue-700"
            : toDisplay
              ? "font-medium text-slate-900 hover:bg-slate-100/75"
              : "text-slate-400 hover:bg-slate-100/75"
        }`}
      >
        <span className="truncate">{toDisplay || toPlaceholder}</span>
      </button>

      <IconCalendarSmall
        className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400 transition-opacity duration-150 motion-reduce:transition-none ${
          hasValue && !disabled
            ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
            : ""
        }`}
      />

      {hasValue && !disabled && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleClearAll();
          }}
          aria-label={clearLabel}
          title={`${clearLabel} (Esc)`}
          className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400/80 transition-all duration-150 hover:bg-slate-200/75 hover:text-slate-600 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 motion-reduce:transition-none [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <IconClose className="h-3 w-3" />
        </button>
      )}

      <CalendarPopover
        open={isOpen}
        anchorRef={rootRef}
        selectedDate={activePart === "to" ? toDate : fromDate}
        rangeStart={fromDate || undefined}
        rangeEnd={toDate || undefined}
        rangeActivePart={activePart ?? undefined}
        minDate={activePart === "to" && fromDate ? fromDate : undefined}
        onSelectDate={handleSelectDate}
        onClose={handleClose}
      />
    </div>
  );
}
