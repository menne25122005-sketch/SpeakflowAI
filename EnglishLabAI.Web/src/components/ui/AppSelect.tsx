"use client";

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";

interface ParsedOption {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

function extractPlainText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join("");
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return extractPlainText(props.children);
  }
  return "";
}

function parseSelectOptions(children: ReactNode, groupLabel?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (Array.isArray(child)) {
      result.push(...parseSelectOptions(child, groupLabel));
      return;
    }
    if (!isValidElement(child)) return;

    if (child.type === Fragment) {
      const fragProps = child.props as { children?: ReactNode };
      result.push(...parseSelectOptions(fragProps.children, groupLabel));
      return;
    }

    if (child.type === "optgroup") {
      const groupProps = child.props as { label?: string; disabled?: boolean; children?: ReactNode };
      const groupOptions = parseSelectOptions(groupProps.children, groupProps.label ?? "");
      if (groupProps.disabled) {
        result.push(...groupOptions.map((o) => ({ ...o, disabled: true })));
      } else {
        result.push(...groupOptions);
      }
      return;
    }

    if (child.type === "option") {
      const optProps = child.props as {
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: ReactNode;
      };
      const label = extractPlainText(optProps.children).replace(/\s+/g, " ").trim();
      const rawValue =
        optProps.value !== undefined && optProps.value !== null
          ? Array.isArray(optProps.value)
            ? String(optProps.value[0] ?? "")
            : String(optProps.value)
          : label;
      result.push({
        value: rawValue,
        label: label || rawValue,
        disabled: Boolean(optProps.disabled),
        group: groupLabel,
      });
      return;
    }

    const nested = child.props as { children?: ReactNode };
    if (nested?.children) {
      result.push(...parseSelectOptions(nested.children, groupLabel));
    }
  });
  return result;
}

export interface AppSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  clearable?: boolean;
  clearValue?: string;
  onClear?: () => void;
  /** Compact height (`h-9 text-xs`) vs standard (`h-10 text-sm`). Defaults to `"md"`. */
  controlSize?: "sm" | "md";
  /** Surface styling: `"default"` (`bg-white/90 border-slate-200`) or `"glass"` (`.liquid-glass-input`). */
  surface?: "default" | "glass";
  /** Extra classes applied directly to the trigger button. */
  triggerClassName?: string;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

export function AppSelect({
  className = "",
  triggerClassName = "",
  children,
  clearable,
  clearValue = "",
  onClear,
  controlSize = "md",
  surface = "default",
  value,
  defaultValue,
  onChange,
  onKeyDown,
  disabled = false,
  required = false,
  id,
  name,
  title,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: AppSelectProps) {
  const reactId = useId();
  const listboxId = `app-select-listbox-${reactId}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: "",
    timer: null,
  });

  const options = useMemo(() => parseSelectOptions(children), [children]);

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? "",
  );
  const currentValue = isControlled ? String(value ?? "") : uncontrolledValue;

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === currentValue),
    [options, currentValue],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : options[0];
  const displayLabel = selectedOption?.label ?? "";

  const canClear = useMemo(() => {
    if (disabled || required) return false;
    if (typeof clearable === "boolean") return clearable;
    return options.some((opt) => opt.value === clearValue && !opt.disabled);
  }, [clearValue, clearable, disabled, options, required]);

  const isFiltered = canClear && currentValue !== clearValue;
  const isPlaceholder = canClear && !isFiltered;

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuCoords, setMenuCoords] = useState<MenuCoords | null>(null);
  const [tooltip, setTooltip] = useState<{ text: string; coords: TooltipCoords } | null>(null);

  const emitChange = useCallback(
    (nextVal: string) => {
      if (!isControlled) {
        setUncontrolledValue(nextVal);
      }
      if (onChange) {
        const synthetic = {
          target: { value: nextVal, name: name ?? "" },
          currentTarget: { value: nextVal, name: name ?? "" },
        } as ChangeEvent<HTMLSelectElement>;
        onChange(synthetic);
      }
    },
    [isControlled, name, onChange],
  );

  const triggerClear = useCallback(() => {
    setOpen(false);
    setTooltip(null);
    if (onClear) {
      onClear();
    } else {
      emitChange(clearValue);
    }
    triggerRef.current?.focus();
  }, [clearValue, emitChange, onClear]);

  const computeMenuCoords = useCallback((): MenuCoords | null => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return null;

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const maxViewportW = Math.max(200, viewportW - margin * 2);
    // Allow narrow multi-column selects to breathe slightly wider when opened so long Vietnamese labels wrap cleanly
    const idealMax = Math.min(440, maxViewportW);
    const desiredWidth = Math.min(idealMax, Math.max(rect.width, Math.min(320, maxViewportW)));
    const width = viewportW < 640 ? Math.min(maxViewportW, Math.max(rect.width, 240)) : desiredWidth;

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableSpace = openUp ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(288, availableSpace - 8));

    const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));
    const top = openUp ? rect.top - 4 : rect.bottom + 4;

    return { top, left, width, maxHeight, openUp };
  }, []);

  const findNextEnabledIndex = useCallback(
    (start: number, direction: 1 | -1): number => {
      if (options.length === 0) return -1;
      let idx = start;
      for (let step = 0; step < options.length; step += 1) {
        idx = (idx + direction + options.length) % options.length;
        if (!options[idx].disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const findEdgeEnabledIndex = useCallback(
    (fromEnd: boolean): number => {
      if (fromEnd) {
        for (let i = options.length - 1; i >= 0; i -= 1) {
          if (!options[i].disabled) return i;
        }
        return -1;
      }
      for (let i = 0; i < options.length; i += 1) {
        if (!options[i].disabled) return i;
      }
      return -1;
    },
    [options],
  );

  const openMenu = useCallback(
    (initialHighlight?: number) => {
      if (disabled || options.length === 0) return;
      const coords = computeMenuCoords();
      if (!coords) return;
      setTooltip(null);
      setMenuCoords(coords);
      const defaultIdx =
        initialHighlight !== undefined && initialHighlight >= 0 && !options[initialHighlight]?.disabled
          ? initialHighlight
          : selectedIndex >= 0 && !options[selectedIndex]?.disabled
            ? selectedIndex
            : findEdgeEnabledIndex(false);
      setHighlightedIndex(defaultIdx);
      setOpen(true);
    },
    [computeMenuCoords, disabled, findEdgeEnabledIndex, options, selectedIndex],
  );

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const selectIndex = useCallback(
    (idx: number) => {
      const opt = options[idx];
      if (!opt || opt.disabled) return;
      if (opt.value !== currentValue) {
        emitChange(opt.value);
      }
      closeMenu(true);
    },
    [closeMenu, currentValue, emitChange, options],
  );

  // Instant tooltip when text overflows trigger OR explicit `title` prop is provided
  const showTooltipIfNeeded = useCallback(() => {
    if (open) return;
    const span = labelRef.current;
    const trigger = triggerRef.current;
    if (!trigger) return;

    const isTruncated = span ? span.scrollWidth > span.clientWidth + 1 : false;
    const explicitTitle = title?.trim();
    const tooltipText = isTruncated
      ? explicitTitle && explicitTitle !== displayLabel
        ? `${displayLabel} — ${explicitTitle}`
        : displayLabel
      : explicitTitle || "";

    if (!tooltipText) {
      setTooltip(null);
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    const maxW = Math.min(360, window.innerWidth - margin * 2);
    // Prefer placing below the input so we never cover the field label above it
    const placement: "top" | "bottom" =
      window.innerHeight - rect.bottom >= 64 ? "bottom" : "top";
    const clampedLeft = Math.max(margin, Math.min(rect.left, window.innerWidth - maxW - margin));
    const top = placement === "top" ? rect.top - 6 : rect.bottom + 6;

    setTooltip({
      text: tooltipText,
      coords: { top, left: clampedLeft, placement },
    });
  }, [displayLabel, open, title]);

  const hideTooltip = useCallback(() => {
    setTooltip(null);
  }, []);

  // Scroll highlighted option into view inside listbox
  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    const el = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [open, highlightedIndex]);

  // Global listeners while menu is open: outside click, capture-phase Escape (so parent AdminModal stays open), external scroll/resize
  useEffect(() => {
    if (!open) return;

    function handleMouseDownOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleCaptureKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeMenu(true);
      }
    }

    function handleScrollOrResize(e: Event) {
      // Allow scrolling freely INSIDE the dropdown menu itself
      if (e.type === "scroll" && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const next = computeMenuCoords();
      if (next) setMenuCoords(next);
    }

    document.addEventListener("mousedown", handleMouseDownOutside);
    window.addEventListener("keydown", handleCaptureKeyDown, true);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleMouseDownOutside);
      window.removeEventListener("keydown", handleCaptureKeyDown, true);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [closeMenu, computeMenuCoords, open]);

  // Cleanup typeahead timer on unmount
  useEffect(() => {
    const typeahead = typeaheadRef.current;
    return () => {
      if (typeahead.timer) clearTimeout(typeahead.timer);
    };
  }, []);

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (onKeyDown) {
      onKeyDown(e as unknown as ReactKeyboardEvent<HTMLSelectElement>);
    }
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229) return;

    if (!open) {
      if (e.key === "Escape" && isFiltered) {
        e.preventDefault();
        e.stopPropagation();
        triggerClear();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        openMenu(selectedIndex >= 0 ? selectedIndex : findEdgeEnabledIndex(false));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        openMenu(selectedIndex >= 0 ? selectedIndex : findEdgeEnabledIndex(true));
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
        return;
      }
      return;
    }

    // Menu is open
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < 0 ? findEdgeEnabledIndex(false) : findNextEnabledIndex(prev, 1),
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < 0 ? findEdgeEnabledIndex(true) : findNextEnabledIndex(prev, -1),
      );
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      setHighlightedIndex(findEdgeEnabledIndex(false));
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      setHighlightedIndex(findEdgeEnabledIndex(true));
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (highlightedIndex >= 0) {
        selectIndex(highlightedIndex);
      } else {
        closeMenu(true);
      }
      return;
    }
    if (e.key === "Tab") {
      closeMenu(false);
      return;
    }

    // Typeahead jump (printable single character without modifiers)
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const nextBuffer = (typeaheadRef.current.buffer + e.key).toLowerCase();
      typeaheadRef.current.buffer = nextBuffer;
      if (typeaheadRef.current.timer) clearTimeout(typeaheadRef.current.timer);
      typeaheadRef.current.timer = setTimeout(() => {
        typeaheadRef.current.buffer = "";
      }, 550);

      const startFrom = highlightedIndex >= 0 ? highlightedIndex : 0;
      for (let offset = 0; offset < options.length; offset += 1) {
        const idx = (startFrom + offset) % options.length;
        const opt = options[idx];
        if (!opt.disabled && opt.label.toLowerCase().startsWith(nextBuffer)) {
          setHighlightedIndex(idx);
          break;
        }
      }
    }
  }

  const sizeClass = controlSize === "sm" ? "h-9 text-xs" : "h-10 text-sm";
  const surfaceClass =
    surface === "glass"
      ? "liquid-glass-input"
      : "border border-slate-200 bg-white/90 hover:border-slate-300 focus-visible:border-blue-700 focus-visible:ring-2 focus-visible:ring-blue-700/15";

  const openBorderClass = open
    ? "border-blue-700 ring-2 ring-blue-700/15 bg-white"
    : "";

  const textToneClass = disabled
    ? "text-slate-400"
    : isPlaceholder
      ? "text-slate-400"
      : isFiltered
        ? "font-medium text-slate-900"
        : "text-slate-900";

  return (
    <div className={`group relative min-w-0 ${className}`}>
      {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && highlightedIndex >= 0 ? `${listboxId}-opt-${highlightedIndex}` : undefined
        }
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onPointerDown={hideTooltip}
        onMouseEnter={showTooltipIfNeeded}
        onMouseLeave={hideTooltip}
        onFocus={showTooltipIfNeeded}
        onBlur={hideTooltip}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full items-center rounded-md pl-3 text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:hover:border-slate-200 ${sizeClass} ${surfaceClass} ${openBorderClass} ${textToneClass} ${
          isFiltered ? "pr-9" : "pr-8"
        } ${triggerClassName}`}
      >
        <span ref={labelRef} className="block min-w-0 flex-1 truncate leading-snug">
          {displayLabel}
        </span>
      </button>

      {/* Chevron indicator (rotates when open; yields to clear button on hover/focus when filtered) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        className={`pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-500 transition-all duration-150 ${
          open ? "rotate-180 text-blue-700" : ""
        } ${
          isFiltered && !open
            ? "[@media(hover:none)]:opacity-0 group-hover:opacity-0 group-focus-within:opacity-0"
            : ""
        }`}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="m6 8 4 4 4-4" />
      </svg>

      {/* Quick clear button for filterable selects */}
      {isFiltered && !open && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerClear();
          }}
          aria-label="Bỏ lọc"
          title="Bỏ lọc (Esc)"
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

      {/* Instant full-text Liquid Glass Portal tooltip when selected label is truncated */}
      {tooltip &&
        !open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              top: tooltip.coords.top,
              left: tooltip.coords.left,
              transform:
                tooltip.coords.placement === "top" ? "translateY(-100%)" : undefined,
            }}
            className="liquid-glass-elevated pointer-events-none z-[130] max-w-[min(360px,calc(100vw-24px))] rounded-md border border-slate-200/95 px-3 py-1.5 text-xs leading-relaxed font-medium text-slate-800 whitespace-normal break-words"
          >
            {tooltip.text}
          </div>,
          document.body,
        )}

      {/* Multi-line wrapping Liquid Glass Portal dropdown listbox */}
      {open &&
        menuCoords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              top: menuCoords.top,
              left: menuCoords.left,
              width: menuCoords.width,
              maxHeight: menuCoords.maxHeight,
              transform: menuCoords.openUp ? "translateY(-100%)" : undefined,
            }}
            className="liquid-glass-elevated z-[120] overflow-y-auto rounded-lg border border-slate-200/95 p-1"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === currentValue;
              const isHighlighted = idx === highlightedIndex;
              const showGroupHeader =
                opt.group !== undefined &&
                opt.group !== "" &&
                (idx === 0 || options[idx - 1].group !== opt.group);

              return (
                <Fragment key={`${opt.value}-${idx}`}>
                  {showGroupHeader && (
                    <div
                      className={`px-2.5 pt-2 pb-1 text-[11px] font-semibold text-slate-500 ${
                        idx > 0 ? "mt-1 border-t border-slate-200/80" : ""
                      }`}
                    >
                      {opt.group}
                    </div>
                  )}
                  <button
                    id={`${listboxId}-opt-${idx}`}
                    data-option-index={idx}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseDown={(e) => {
                      // Prevent trigger blur before selection runs
                      e.preventDefault();
                    }}
                    onMouseEnter={() => {
                      if (!opt.disabled) setHighlightedIndex(idx);
                    }}
                    onClick={() => selectIndex(idx)}
                    className={`flex min-h-[40px] w-full items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm leading-snug transition-colors sm:min-h-[34px] sm:py-1.5 ${
                      opt.disabled
                        ? "cursor-not-allowed text-slate-400"
                        : isSelected
                          ? isHighlighted
                            ? "bg-blue-100/80 font-semibold text-blue-800"
                            : "bg-blue-50 font-semibold text-blue-700"
                          : isHighlighted
                            ? "bg-slate-100 text-slate-900"
                            : "text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    <span className="min-w-0 flex-1 whitespace-normal break-words">
                      {opt.label}
                    </span>
                    {isSelected && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.2}
                        className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="m5 10.5 3.2 3.2L15 7"
                        />
                      </svg>
                    )}
                  </button>
                </Fragment>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
