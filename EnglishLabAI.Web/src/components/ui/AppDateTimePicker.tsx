"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

export interface AppDateTimePickerProps {
  /** Local datetime string in `YYYY-MM-DDTHH:mm` format, or `""` when empty. */
  value: string;
  onChange: (nextValue: string) => void;
  /** Minimum allowed local datetime (`YYYY-MM-DDTHH:mm`). */
  min?: string;
  /** If true, selected datetime must be strictly AFTER `min` (at least +1 minute). */
  minExclusive?: boolean;
  /** Maximum allowed local datetime (`YYYY-MM-DDTHH:mm`). */
  max?: string;
  /** If true, selected datetime must be strictly BEFORE `max` (at least -1 minute). */
  maxExclusive?: boolean;
  placeholder?: string;
  /** Default `HH:mm` suggested when selecting a date from an empty field (e.g. `"08:00"` or `"23:59"`). */
  defaultTime?: string;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  className?: string;
}

interface ParsedLocalDateTime {
  year: number;
  month: number; // 0-indexed (0..11)
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
}

const WEEKDAYS_VI = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => i);

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

function parseLocalDateTime(raw?: string | null): ParsedLocalDateTime | null {
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (
    month < 0 ||
    month > 11 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
}

function parseTimeString(raw?: string): { hour: number; minute: number } {
  if (raw) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
    if (m) {
      const h = Math.min(23, Math.max(0, Number(m[1])));
      const min = Math.min(59, Math.max(0, Number(m[2])));
      return { hour: h, minute: min };
    }
  }
  const now = new Date();
  return { hour: now.getHours(), minute: now.getMinutes() };
}

function formatIsoLocal(dt: ParsedLocalDateTime): string {
  return `${dt.year}-${pad2(dt.month + 1)}-${pad2(dt.day)}T${pad2(dt.hour)}:${pad2(dt.minute)}`;
}

function formatDisplayVi(dt: ParsedLocalDateTime): string {
  return `${pad2(dt.day)}/${pad2(dt.month + 1)}/${dt.year} ${pad2(dt.hour)}:${pad2(dt.minute)}`;
}

function compareDateOnly(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number },
): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function compareDateTime(a: ParsedLocalDateTime, b: ParsedLocalDateTime): number {
  const dateDiff = compareDateOnly(a, b);
  if (dateDiff !== 0) return dateDiff;
  if (a.hour !== b.hour) return a.hour - b.hour;
  return a.minute - b.minute;
}

function shiftMinutes(dt: ParsedLocalDateTime, deltaMinutes: number): ParsedLocalDateTime {
  const shifted = new Date(dt.year, dt.month, dt.day, dt.hour, dt.minute + deltaMinutes);
  return {
    year: shifted.getFullYear(),
    month: shifted.getMonth(),
    day: shifted.getDate(),
    hour: shifted.getHours(),
    minute: shifted.getMinutes(),
  };
}

function clampDateTime(
  dt: ParsedLocalDateTime,
  minBound: ParsedLocalDateTime | null,
  maxBound: ParsedLocalDateTime | null,
): ParsedLocalDateTime {
  let result = dt;
  if (minBound && compareDateTime(result, minBound) < 0) {
    result = { ...minBound };
  }
  if (maxBound && compareDateTime(result, maxBound) > 0) {
    result = { ...maxBound };
  }
  return result;
}

interface CalendarCell {
  year: number;
  month: number;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(viewYear: number, viewMonth: number): CalendarCell[] {
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  // Monday=0..Sunday=6
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInCurrent = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

  const prevMonthDate = new Date(viewYear, viewMonth - 1, 1);
  const nextMonthDate = new Date(viewYear, viewMonth + 1, 1);

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i -= 1) {
    cells.push({
      year: prevMonthDate.getFullYear(),
      month: prevMonthDate.getMonth(),
      day: daysInPrev - i,
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInCurrent; d += 1) {
    cells.push({
      year: viewYear,
      month: viewMonth,
      day: d,
      inCurrentMonth: true,
    });
  }

  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      year: nextMonthDate.getFullYear(),
      month: nextMonthDate.getMonth(),
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
}

export function AppDateTimePicker({
  value,
  onChange,
  min,
  minExclusive = false,
  max,
  maxExclusive = false,
  placeholder = "dd/mm/yyyy --:--",
  defaultTime,
  disabled = false,
  id,
  "aria-label": ariaLabel,
  className = "",
}: AppDateTimePickerProps) {
  const reactId = useId();
  const popoverId = `app-datetime-popover-${reactId}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);

  const committed = useMemo(() => parseLocalDateTime(value), [value]);
  const minBound = useMemo(() => {
    const parsed = parseLocalDateTime(min);
    if (!parsed) return null;
    return minExclusive ? shiftMinutes(parsed, 1) : parsed;
  }, [min, minExclusive]);
  const maxBound = useMemo(() => {
    const parsed = parseLocalDateTime(max);
    if (!parsed) return null;
    return maxExclusive ? shiftMinutes(parsed, -1) : parsed;
  }, [max, maxExclusive]);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [draft, setDraft] = useState<ParsedLocalDateTime | null>(null);
  const [hasModifiedDraft, setHasModifiedDraft] = useState(false);
  const [rangeWarning, setRangeWarning] = useState<string | null>(null);
  const [scrollSyncTick, setScrollSyncTick] = useState(0);

  const computeCoords = useCallback((): PopoverCoords | null => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return null;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const isDesktop = vw >= 640;
    const width = isDesktop ? Math.min(416, vw - margin * 2) : Math.min(340, vw - margin * 2);
    const estHeight = isDesktop ? 344 : 456;

    const left = Math.max(margin, Math.min(rect.left, vw - width - margin));
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let top: number;
    if (spaceBelow >= estHeight) {
      top = rect.bottom + 6;
    } else if (spaceAbove >= estHeight) {
      top = rect.top - estHeight - 6;
    } else {
      top = Math.max(margin, Math.min(rect.bottom + 6, vh - estHeight - margin));
    }

    return { top, left, width };
  }, []);

  const openPopover = useCallback(() => {
    if (disabled) return;
    const nextCoords = computeCoords();
    if (!nextCoords) return;

    const now = new Date();
    const fallbackTime = parseTimeString(defaultTime);
    const seedDate = minBound ?? maxBound;
    const initialDraft: ParsedLocalDateTime = committed ?? {
      year: seedDate ? seedDate.year : now.getFullYear(),
      month: seedDate ? seedDate.month : now.getMonth(),
      day: seedDate ? seedDate.day : now.getDate(),
      hour: fallbackTime.hour,
      minute: fallbackTime.minute,
    };

    const safeInitial = clampDateTime(initialDraft, minBound, maxBound);

    setDraft(safeInitial);
    setViewYear(safeInitial.year);
    setViewMonth(safeInitial.month);
    setHasModifiedDraft(false);
    setRangeWarning(null);
    setCoords(nextCoords);
    setScrollSyncTick((t) => t + 1);
    setOpen(true);
  }, [committed, computeCoords, defaultTime, disabled, maxBound, minBound]);

  const closeWithoutSaving = useCallback((restoreFocus = true) => {
    setOpen(false);
    setRangeWarning(null);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const isWithinBounds = useCallback(
    (dt: ParsedLocalDateTime): boolean => {
      if (minBound && compareDateTime(dt, minBound) < 0) return false;
      if (maxBound && compareDateTime(dt, maxBound) > 0) return false;
      return true;
    },
    [maxBound, minBound],
  );

  const commitAndClose = useCallback(
    (restoreFocus = true) => {
      if (!draft) {
        closeWithoutSaving(restoreFocus);
        return;
      }
      if (minBound && compareDateTime(draft, minBound) < 0) {
        setRangeWarning(`Thời điểm phải từ ${formatDisplayVi(minBound)} trở đi.`);
        return;
      }
      if (maxBound && compareDateTime(draft, maxBound) > 0) {
        setRangeWarning(`Thời điểm không được vượt quá ${formatDisplayVi(maxBound)}.`);
        return;
      }
      onChange(formatIsoLocal(draft));
      setOpen(false);
      setRangeWarning(null);
      if (restoreFocus) {
        triggerRef.current?.focus();
      }
    },
    [closeWithoutSaving, draft, maxBound, minBound, onChange],
  );

  const handleClear = useCallback(() => {
    onChange("");
    setOpen(false);
    setRangeWarning(null);
    triggerRef.current?.focus();
  }, [onChange]);

  const handleSelectNow = useCallback(() => {
    const now = new Date();
    const nowDt: ParsedLocalDateTime = {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
    const safeNow = clampDateTime(nowDt, minBound, maxBound);
    setDraft(safeNow);
    setViewYear(safeNow.year);
    setViewMonth(safeNow.month);
    setHasModifiedDraft(true);
    setRangeWarning(null);
    setScrollSyncTick((t) => t + 1);
  }, [maxBound, minBound]);

  // Center selected hour & minute inside their scrollable columns on open or "Hiện tại"
  useEffect(() => {
    if (!open || !draft) return;
    const raf = window.requestAnimationFrame(() => {
      const hourEl = hourListRef.current?.querySelector<HTMLElement>(
        `[data-hour="${draft.hour}"]`,
      );
      const minEl = minuteListRef.current?.querySelector<HTMLElement>(
        `[data-minute="${draft.minute}"]`,
      );
      hourEl?.scrollIntoView({ block: "center" });
      minEl?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scrollSyncTick]);

  // Global listeners while popover is open
  useEffect(() => {
    if (!open) return;

    function handleMouseDownOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      if (hasModifiedDraft && draft && isWithinBounds(draft)) {
        onChange(formatIsoLocal(draft));
      }
      setOpen(false);
      setRangeWarning(null);
    }

    function handleCaptureKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeWithoutSaving(true);
      }
    }

    function handleViewportChange(e: Event) {
      if (
        e.type === "scroll" &&
        popoverRef.current &&
        e.target instanceof Node &&
        popoverRef.current.contains(e.target)
      ) {
        return;
      }
      const next = computeCoords();
      if (next) setCoords(next);
    }

    document.addEventListener("mousedown", handleMouseDownOutside);
    window.addEventListener("keydown", handleCaptureKeyDown, true);
    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      document.removeEventListener("mousedown", handleMouseDownOutside);
      window.removeEventListener("keydown", handleCaptureKeyDown, true);
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [closeWithoutSaving, computeCoords, draft, hasModifiedDraft, isWithinBounds, onChange, open]);

  const calendarCells = useMemo(() => buildCalendarGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const today = useMemo(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
  }, []);

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handlePickDate(cell: CalendarCell) {
    const rawNext: ParsedLocalDateTime = {
      year: cell.year,
      month: cell.month,
      day: cell.day,
      hour: draft?.hour ?? 8,
      minute: draft?.minute ?? 0,
    };

    const clamped = clampDateTime(rawNext, minBound, maxBound);
    if (clamped.hour !== rawNext.hour || clamped.minute !== rawNext.minute) {
      setScrollSyncTick((t) => t + 1);
    }

    setDraft(clamped);
    setViewYear(clamped.year);
    setViewMonth(clamped.month);
    setHasModifiedDraft(true);
    setRangeWarning(null);
  }

  function isHourDisabled(hour: number): boolean {
    if (!draft) return false;
    if (minBound && compareDateOnly(draft, minBound) === 0 && hour < minBound.hour) {
      return true;
    }
    if (maxBound && compareDateOnly(draft, maxBound) === 0 && hour > maxBound.hour) {
      return true;
    }
    return false;
  }

  function isMinuteDisabled(minute: number): boolean {
    if (!draft) return false;
    if (
      minBound &&
      compareDateOnly(draft, minBound) === 0 &&
      draft.hour === minBound.hour &&
      minute < minBound.minute
    ) {
      return true;
    }
    if (
      maxBound &&
      compareDateOnly(draft, maxBound) === 0 &&
      draft.hour === maxBound.hour &&
      minute > maxBound.minute
    ) {
      return true;
    }
    return false;
  }

  function handlePickHour(hour: number) {
    if (isHourDisabled(hour)) return;
    setDraft((prev) => {
      const base: ParsedLocalDateTime = prev
        ? { ...prev, hour }
        : { year: today.year, month: today.month, day: today.day, hour, minute: 0 };
      const clamped = clampDateTime(base, minBound, maxBound);
      if (clamped.minute !== base.minute) {
        setScrollSyncTick((t) => t + 1);
      }
      return clamped;
    });
    setHasModifiedDraft(true);
    setRangeWarning(null);
  }

  function handlePickMinute(minute: number) {
    if (isMinuteDisabled(minute)) return;
    setDraft((prev) => {
      const base: ParsedLocalDateTime = prev
        ? { ...prev, minute }
        : { year: today.year, month: today.month, day: today.day, hour: 8, minute };
      return clampDateTime(base, minBound, maxBound);
    });
    setHasModifiedDraft(true);
    setRangeWarning(null);
  }

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (!open && e.key === "Escape" && committed) {
      e.preventDefault();
      e.stopPropagation();
      handleClear();
      return;
    }
    if (!open && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) {
      e.preventDefault();
      openPopover();
    }
  }

  const hasValue = Boolean(committed);

  return (
    <div className={`group relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => (open ? closeWithoutSaving(false) : openPopover())}
        onKeyDown={handleTriggerKeyDown}
        className={`flex h-10 w-full items-center rounded-md border bg-white/90 pl-3 text-left text-sm transition-colors focus:outline-none focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
          open
            ? "border-blue-700 bg-white ring-2 ring-blue-700/15"
            : "border-slate-200 hover:border-slate-300"
        } ${hasValue ? "pr-9 font-medium text-slate-900" : "pr-9 text-slate-400"}`}
      >
        <span className="block min-w-0 flex-1 truncate tabular-nums">
          {committed ? formatDisplayVi(committed) : placeholder}
        </span>
      </button>

      {/* Calendar icon */}
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 transition-opacity duration-150 ${
          open ? "text-blue-700" : "text-slate-500"
        } ${
          hasValue && !open && !disabled
            ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
            : ""
        }`}
      >
        <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
        <path strokeLinecap="round" d="M6.5 2.75v3M13.5 2.75v3M3 8.25h14" />
      </svg>

      {/* Quick clear button */}
      {hasValue && !open && !disabled && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleClear();
          }}
          aria-label="Xóa thời điểm"
          title="Xóa thời điểm (Esc)"
          className="absolute top-1/2 right-2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-slate-400/90 transition-all duration-150 hover:bg-slate-200/80 hover:text-slate-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            className="h-3 w-3"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
          </svg>
        </button>
      )}

      {/* Liquid Glass Date + Scrollable 24h Time Columns Portal */}
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={ariaLabel || "Chọn ngày và giờ"}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
            className="liquid-glass-elevated z-[120] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-lg border border-slate-200/95"
          >
            <div className="flex flex-col sm:flex-row">
              {/* Left: Monthly calendar */}
              <div className="flex-1 p-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={goPrevMonth}
                    aria-label="Tháng trước"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200/80 bg-white/80 text-slate-700 transition hover:border-blue-700/40 hover:bg-white hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      className="h-4 w-4"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="m12 5-5 5 5 5" />
                    </svg>
                  </button>

                  <span className="font-heading text-sm font-semibold text-slate-900 tabular-nums">
                    Tháng {viewMonth + 1}, {viewYear}
                  </span>

                  <button
                    type="button"
                    onClick={goNextMonth}
                    aria-label="Tháng sau"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200/80 bg-white/80 text-slate-700 transition hover:border-blue-700/40 hover:bg-white hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      className="h-4 w-4"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="m8 5 5 5-5 5" />
                    </svg>
                  </button>
                </div>

                {/* Weekday headers */}
                <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
                  {WEEKDAYS_VI.map((wd) => (
                    <span
                      key={wd}
                      className="py-1 text-[11px] font-semibold text-slate-500"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                {/* 42-day grid */}
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarCells.map((cell) => {
                    const isSelected =
                      draft !== null && compareDateOnly(cell, draft) === 0;
                    const isToday = compareDateOnly(cell, today) === 0;
                    const isOutOfRange =
                      (minBound !== null && compareDateOnly(cell, minBound) < 0) ||
                      (maxBound !== null && compareDateOnly(cell, maxBound) > 0);

                    return (
                      <button
                        key={`${cell.year}-${cell.month}-${cell.day}`}
                        type="button"
                        disabled={isOutOfRange}
                        onClick={() => handlePickDate(cell)}
                        className={`inline-flex h-9 w-full items-center justify-center rounded-md text-xs tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8 ${
                          isOutOfRange
                            ? "cursor-not-allowed text-slate-300"
                            : isSelected
                              ? "bg-blue-700 font-semibold text-white hover:bg-blue-800"
                              : isToday
                                ? "border border-blue-700/50 bg-blue-50/70 font-semibold text-blue-700 hover:bg-blue-100/70"
                                : cell.inCurrentMonth
                                  ? "font-medium text-slate-800 hover:bg-slate-100"
                                  : "text-slate-400 hover:bg-slate-100/70"
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Scrollable Hour (00-23) & Minute (00-59) columns */}
              <div className="flex flex-col border-t border-slate-200/80 sm:w-[144px] sm:border-t-0 sm:border-l">
                <div className="grid grid-cols-2 border-b border-slate-200/75 bg-slate-50/70 text-center text-[11px] font-semibold text-slate-500">
                  <span className="py-2">Giờ</span>
                  <span className="border-l border-slate-200/75 py-2">Phút</span>
                </div>

                <div className="grid h-[160px] grid-cols-2 divide-x divide-slate-200/75 sm:h-[252px]">
                  <div
                    ref={hourListRef}
                    className="overflow-y-auto p-1"
                    aria-label="Chọn giờ"
                  >
                    {HOURS_24.map((h) => {
                      const active = draft?.hour === h;
                      const hourDisabled = isHourDisabled(h);
                      return (
                        <button
                          key={h}
                          data-hour={h}
                          type="button"
                          disabled={hourDisabled}
                          onClick={() => handlePickHour(h)}
                          className={`mb-0.5 flex h-8 w-full items-center justify-center rounded-md text-xs tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                            hourDisabled
                              ? "cursor-not-allowed text-slate-300"
                              : active
                                ? "bg-blue-700 font-semibold text-white"
                                : "font-medium text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {pad2(h)}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    ref={minuteListRef}
                    className="overflow-y-auto p-1"
                    aria-label="Chọn phút"
                  >
                    {MINUTES_60.map((m) => {
                      const active = draft?.minute === m;
                      const minuteDisabled = isMinuteDisabled(m);
                      return (
                        <button
                          key={m}
                          data-minute={m}
                          type="button"
                          disabled={minuteDisabled}
                          onClick={() => handlePickMinute(m)}
                          className={`mb-0.5 flex h-8 w-full items-center justify-center rounded-md text-xs tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                            minuteDisabled
                              ? "cursor-not-allowed text-slate-300"
                              : active
                                ? "bg-blue-700 font-semibold text-white"
                                : "font-medium text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {pad2(m)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {rangeWarning && (
              <div className="border-t border-red-200/80 bg-red-50/90 px-3 py-1.5 text-xs font-medium text-red-700">
                {rangeWarning}
              </div>
            )}

            {/* Action footer: Left [Hiện tại] | Right [Hủy] [Xác nhận] */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-white/70 px-3 py-2.5">
              <button
                type="button"
                onClick={handleSelectNow}
                className="inline-flex h-9 items-center rounded-md px-2.5 text-xs font-medium text-blue-700 transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8"
              >
                Hiện tại
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => closeWithoutSaving(true)}
                  className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:h-8"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => commitAndClose(true)}
                  className="inline-flex h-9 items-center rounded-md bg-blue-700 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 sm:h-8"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
