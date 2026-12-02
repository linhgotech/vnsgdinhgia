'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface GlassDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (nextIsoDate: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
  ariaLabel?: string;
  buttonClassName?: string;
  allowClear?: boolean;
}

const WEEKDAYS_MON_FIRST = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

const MONTHS_VI = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseIsoDate(iso?: string): { year: number; monthIndex: number; day: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { year: y, monthIndex: m - 1, day: d };
}

function formatViDisplay(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${pad2(parsed.day)}/${pad2(parsed.monthIndex + 1)}/${parsed.year}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  disabled: boolean;
}

function buildMonthGrid(
  year: number,
  monthIndex: number,
  minDate?: string,
  maxDate?: string,
): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Monday-first offset: Monday=0 ... Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: CalendarCell[] = [];

  // Leading days from previous month
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const prevDate = new Date(year, monthIndex - 1, d);
    const iso = toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate());
    cells.push({
      iso,
      day: d,
      inCurrentMonth: false,
      disabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = toIsoDate(year, monthIndex, d);
    cells.push({
      iso,
      day: d,
      inCurrentMonth: true,
      disabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
    });
  }

  // Trailing days to complete exact rows of 7 (either 35 or 42 cells)
  const totalSlots = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < totalSlots) {
    const nextDate = new Date(year, monthIndex + 1, nextDay);
    const iso = toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate());
    cells.push({
      iso,
      day: nextDay,
      inCurrentMonth: false,
      disabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
    });
    nextDay += 1;
  }

  return cells;
}

/**
 * Bộ chọn ngày Glassmorphism đồng bộ toàn hệ thống ĐỊNH GIÁ — Tự Động Toàn Trình.
 * Thiết kế kính mờ Aurora Teal → Periwinkle, hàng thứ T2–CN, nút Hôm nay,
 * chuyển tháng/năm nhanh và tự định vị Portal không bao giờ bị cắt trong Modal/Mobile.
 */
export function GlassDatePicker({
  value,
  onChange,
  placeholder = 'Chọn ngày (dd/mm/yyyy)',
  required = false,
  disabled = false,
  minDate,
  maxDate,
  ariaLabel,
  buttonClassName = '',
  allowClear = false,
}: GlassDatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [viewMode, setViewMode] = useState<'DAYS' | 'MONTHS'>('DAYS');

  const todayIso = useMemo(() => getTodayIso(), []);
  const initialRefDate = useMemo(() => {
    const parsed = parseIsoDate(value) ?? parseIsoDate(todayIso);
    return parsed ?? { year: new Date().getFullYear(), monthIndex: new Date().getMonth(), day: 1 };
  }, [value, todayIso]);

  const [viewYear, setViewYear] = useState<number>(initialRefDate.year);
  const [viewMonth, setViewMonth] = useState<number>(initialRefDate.monthIndex);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 344,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync displayed month when value changes externally
  useEffect(() => {
    const parsed = parseIsoDate(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.monthIndex);
    }
  }, [value]);

  const reposition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(352, vw - 24);
    const popH = 368;

    let left = rect.left;
    if (left + popW > vw - 12) {
      left = Math.max(12, rect.right - popW);
    }
    if (left < 12) left = 12;

    const spaceBelow = vh - rect.bottom;
    const top =
      spaceBelow >= popH + 10 || spaceBelow >= rect.top
        ? Math.min(vh - popH - 12, rect.bottom + 8)
        : Math.max(12, rect.top - popH - 8);

    setCoords({ top, left, width: popW });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);

    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, minDate, maxDate),
    [viewYear, viewMonth, minDate, maxDate],
  );

  function goPrevMonth() {
    if (viewMode === 'MONTHS') {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMode === 'MONTHS') {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleJumpToday() {
    const parsedToday = parseIsoDate(todayIso);
    if (parsedToday) {
      setViewYear(parsedToday.year);
      setViewMonth(parsedToday.monthIndex);
      setViewMode('DAYS');
    }
    const todayAllowed =
      (!minDate || todayIso >= minDate) && (!maxDate || todayIso <= maxDate);
    if (todayAllowed) {
      onChange(todayIso);
      setOpen(false);
    }
  }

  function handleSelectCell(cell: CalendarCell) {
    if (cell.disabled) return;
    onChange(cell.iso);
    setOpen(false);
  }

  const displayLabel = formatViDisplay(value);

  return (
    <div className="relative w-full">
      {/* Hidden required input so native HTML form submission honors required validation */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => undefined}
          className="pointer-events-none absolute bottom-0 left-1/2 h-0 w-0 opacity-0"
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel ?? placeholder}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (disabled) return;
          setViewMode('DAYS');
          setOpen((prev) => !prev);
        }}
        className={`vnsg-glass-input flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
          open ? 'border-[#3b7bf8] bg-white/95 ring-2 ring-[#3b7bf8]/20' : ''
        } ${buttonClassName}`}
      >
        <span
          className={
            displayLabel
              ? 'font-mono font-bold text-slate-800'
              : 'font-medium text-slate-400'
          }
        >
          {displayLabel || placeholder}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Xóa ngày"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <CalendarIcon className="h-3.5 w-3.5 text-[#2f6fed]" />
        </span>
      </button>

      {open &&
        mounted &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Lịch Glassmorphism chọn ngày"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 140,
            }}
            className="vnsg-glass-calendar select-none rounded-[24px] p-5 text-white"
          >
            {/* Ethereal frosted glass aurora wave accents (matching Image 2 aesthetic) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 400 320"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
            >
              <path
                d="M-30,130 C40,120 115,165 130,245 C140,295 110,335 70,350 L-30,350 Z"
                fill="rgba(54, 180, 208, 0.45)"
              />
              <path
                d="M235,345 C250,240 310,190 365,205 C405,216 420,275 420,345 Z"
                fill="rgba(116, 114, 212, 0.42)"
              />
              <circle cx="330" cy="40" r="95" fill="rgba(186, 230, 253, 0.22)" />
            </svg>

            <div className="relative z-10">
              {/* Header Bar: "2026 Tháng 12" + [◀] [Hôm nay] [▶] */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setViewMode((prev) => (prev === 'DAYS' ? 'MONTHS' : 'DAYS'))
                  }
                  title="Bấm để chọn nhanh tháng / năm"
                  className="rounded-xl px-1.5 py-0.5 text-left text-[19px] font-extrabold tracking-tight text-white transition hover:bg-white/15"
                >
                  {viewMode === 'DAYS'
                    ? `${viewYear} ${MONTHS_VI[viewMonth]}`
                    : `Năm ${viewYear}`}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Tháng trước"
                    onClick={goPrevMonth}
                    className="vnsg-glass-calendar-btn flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="vnsg-glass-calendar-btn h-8 rounded-full px-3 text-xs font-semibold tracking-wide"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    aria-label="Tháng sau"
                    onClick={goNextMonth}
                    className="vnsg-glass-calendar-btn flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Crisp White Hairline Divider */}
              <div className="my-3.5 h-px w-full bg-white/45" />

              {viewMode === 'MONTHS' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {MONTHS_VI.map((mLabel, idx) => {
                      const isCur = idx === viewMonth;
                      return (
                        <button
                          key={mLabel}
                          type="button"
                          onClick={() => {
                            setViewMonth(idx);
                            setViewMode('DAYS');
                          }}
                          className={`rounded-full py-2 text-xs font-bold transition ${
                            isCur
                              ? 'vnsg-glass-calendar-selected'
                              : 'bg-white/10 text-white hover:bg-white/25'
                          }`}
                        >
                          {mLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-white/85">
                    <button
                      type="button"
                      onClick={() => setViewYear((y) => y - 5)}
                      className="rounded-full bg-slate-900/20 px-2.5 py-1 font-semibold hover:bg-slate-900/35"
                    >
                      −5 năm
                    </button>
                    <span className="font-mono font-bold">{viewYear}</span>
                    <button
                      type="button"
                      onClick={() => setViewYear((y) => y + 5)}
                      className="rounded-full bg-slate-900/20 px-2.5 py-1 font-semibold hover:bg-slate-900/35"
                    >
                      +5 năm
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Weekday Header Row (Mon - Sun) */}
                  <div className="mb-2 grid grid-cols-7 text-center">
                    {WEEKDAYS_MON_FIRST.map((dayName) => (
                      <div
                        key={dayName}
                        className="py-1 text-[12px] font-bold tracking-wide text-white"
                      >
                        {dayName}
                      </div>
                    ))}
                  </div>

                  {/* Calendar Days Grid */}
                  <div className="grid grid-cols-7 gap-y-1.5 text-center">
                    {cells.map((cell) => {
                      const isSelected = value === cell.iso;
                      const isToday = todayIso === cell.iso;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={cell.disabled}
                          onClick={() => handleSelectCell(cell)}
                          className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-[14px] transition ${
                            isSelected
                              ? 'vnsg-glass-calendar-selected scale-[1.04]'
                              : cell.disabled
                                ? 'cursor-not-allowed text-white/25 line-through'
                                : isToday
                                  ? 'bg-white/20 font-extrabold text-white ring-1 ring-white/90 hover:bg-white/30'
                                  : cell.inCurrentMonth
                                    ? 'font-medium text-white/95 hover:bg-white/25'
                                    : 'font-normal text-white/38 hover:bg-white/15'
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Subtle Glass Footer Bar */}
              {(minDate || maxDate) && (
                <div className="mt-3 flex items-center justify-between border-t border-white/25 pt-2 text-[10px] font-medium text-white/85">
                  <span>
                    {minDate ? `Từ ${formatViDisplay(minDate)}` : ''}
                    {minDate && maxDate ? ' • ' : ''}
                    {maxDate ? `Đến ${formatViDisplay(maxDate)}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-full bg-slate-900/20 px-2.5 py-0.5 font-semibold hover:bg-slate-900/35"
                  >
                    Đóng
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
