import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDateVN, getTodayISODate } from '@/lib/format';

export interface DatePickerPreset {
  label: string;
  isoDate: string;
}

export interface DatePickerCalendarProps {
  label?: string;
  value: string;
  onChange: (isoDate: string) => void;
  minDate?: string;
  maxDate?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  className?: string;
  quickPresets?: DatePickerPreset[];
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function parseISODate(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function toISODate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export const DatePickerCalendar: React.FC<DatePickerCalendarProps> = ({
  label,
  value,
  onChange,
  minDate,
  maxDate,
  placeholder = 'Chọn ngày...',
  disabled = false,
  required = false,
  clearable = false,
  size = 'md',
  align = 'left',
  className = '',
  quickPresets,
}) => {
  const todayISO = useMemo(() => getTodayISODate(), []);
  const initialParsed = parseISODate(value) || parseISODate(maxDate || '') || parseISODate(todayISO)!;

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync displayed month when value changes externally
  useEffect(() => {
    const parsed = parseISODate(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  // Close on click outside or Escape
  useEffect(() => {
    if (!open) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    // Monday = 0, ..., Sunday = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      inCurrentMonth: boolean;
      isDisabled: boolean;
    }> = [];

    // Leading days from previous month
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const pm = viewMonth === 0 ? 11 : viewMonth - 1;
      const py = viewMonth === 0 ? viewYear - 1 : viewYear;
      const iso = toISODate(py, pm, d);
      cells.push({
        iso,
        day: d,
        inCurrentMonth: false,
        isDisabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toISODate(viewYear, viewMonth, d);
      cells.push({
        iso,
        day: d,
        inCurrentMonth: true,
        isDisabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
      });
    }

    // Trailing days to complete 6 rows (42 cells) or 5 rows (35 cells)
    const targetLen = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < targetLen) {
      const nm = viewMonth === 11 ? 0 : viewMonth + 1;
      const ny = viewMonth === 11 ? viewYear + 1 : viewYear;
      const iso = toISODate(ny, nm, nextDay);
      cells.push({
        iso,
        day: nextDay,
        inCurrentMonth: false,
        isDisabled: Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate)),
      });
      nextDay += 1;
    }

    return cells;
  }, [viewYear, viewMonth, minDate, maxDate]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const todayDisabled = Boolean(
    (minDate && todayISO < minDate) || (maxDate && todayISO > maxDate)
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          {label}
          {required && <span className="text-rose-600 ml-0.5">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen((v) => !v)}
          className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border bg-white text-left transition-colors focus:outline-none focus:ring-2 focus:ring-[#1D5BB8]/25 ${
            size === 'sm' ? 'h-9 px-3 text-xs' : 'h-10 px-3 text-xs sm:text-sm'
          } ${
            open
              ? 'border-[#1D5BB8] ring-2 ring-[#1D5BB8]/15'
              : 'border-[#9FB5D0] hover:border-[#7B99BE]'
          } ${disabled ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : 'text-slate-800'}`}
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <CalendarIcon className="h-4 w-4 text-[#1D5BB8] shrink-0" />
            <span className={value ? 'font-semibold text-slate-800' : 'text-slate-400'}>
              {value ? formatDateVN(value) : placeholder}
            </span>
          </span>
        </button>

        {clearable && value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="absolute right-2.5 p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Xóa ngày"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={`absolute z-50 mt-1.5 w-[290px] rounded-2xl border border-[#C7D6EA] bg-white shadow-xl p-3 space-y-2.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Month / Year Header */}
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="h-7 w-7 rounded-lg border border-slate-200 hover:bg-[#EDF3FB] text-slate-700 flex items-center justify-center"
              title="Tháng trước"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="h-7 px-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#1D5BB8]"
              >
                {Array.from({ length: 12 }).map((_, m) => (
                  <option key={m} value={m}>
                    Tháng {m + 1}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="h-7 px-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#1D5BB8]"
              >
                {Array.from({ length: 11 }).map((_, idx) => {
                  const y = new Date().getFullYear() - 5 + idx;
                  return (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              className="h-7 w-7 rounded-lg border border-slate-200 hover:bg-[#EDF3FB] text-slate-700 flex items-center justify-center"
              title="Tháng sau"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAY_LABELS.map((wd) => (
              <div
                key={wd}
                className="text-[11px] font-bold text-slate-500 py-1 select-none"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {calendarCells.map((cell) => {
              const isSelected = value === cell.iso;
              const isToday = todayISO === cell.iso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={cell.isDisabled}
                  onClick={() => handleSelectDate(cell.iso)}
                  className={`h-8 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center ${
                    isSelected
                      ? 'bg-[#1D5BB8] text-white font-bold shadow-xs'
                      : cell.isDisabled
                        ? 'text-slate-300 cursor-not-allowed'
                        : isToday
                          ? 'bg-[#DCEAFB] text-[#1D5BB8] ring-1 ring-[#1D5BB8]/40 font-bold hover:bg-[#C6DDF8]'
                          : cell.inCurrentMonth
                            ? 'text-slate-800 hover:bg-[#EDF3FB]'
                            : 'text-slate-400 hover:bg-slate-50'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Quick Presets & Footer */}
          {(quickPresets && quickPresets.length > 0) || !todayDisabled ? (
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap gap-1">
                {quickPresets?.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSelectDate(preset.isoDate)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      value === preset.isoDate
                        ? 'bg-[#1D5BB8] text-white border-[#1D5BB8]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#EDF3FB]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {!todayDisabled && (
                <button
                  type="button"
                  onClick={() => handleSelectDate(todayISO)}
                  className="text-[11px] font-bold text-[#1D5BB8] hover:underline ml-auto"
                >
                  Hôm nay
                </button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
