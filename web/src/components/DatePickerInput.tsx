import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

export interface DatePickerInputProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  allowClear?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function formatDateFrench(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

export function parseFrenchOrIsoDate(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fr = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(trimmed);
  if (fr) {
    const day = Number(fr[1]);
    const month = Number(fr[2]);
    const year = Number(fr[3]);
    const candidate = new Date(year, month - 1, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return candidate;
    }
    return null;
  }

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const candidate = new Date(year, month - 1, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return candidate;
    }
  }

  return null;
}

function isSameDay(a: Date | null, b: Date | null): boolean {
  if (!a || !b) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

interface CalendarDay {
  date: Date;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(year: number, month: number): CalendarDay[] {
  const firstOfMonth = new Date(year, month, 1);
  // Monday-first offset: Monday=0 ... Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);

  const days: CalendarDay[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    days.push({
      date: d,
      inCurrentMonth: d.getMonth() === month && d.getFullYear() === year,
    });
  }
  return days;
}

interface PopoverPosition {
  top: number;
  left: number;
}

export const DatePickerInput: React.FC<DatePickerInputProps> = ({
  id,
  name,
  value,
  onChange,
  placeholder = 'jj/mm/aaaa',
  required = false,
  disabled = false,
  allowClear = true,
  ariaLabel,
  className,
}) => {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const selectedDate = useMemo(() => parseFrenchOrIsoDate(value), [value]);

  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() =>
    (selectedDate ?? today).getFullYear()
  );
  const [viewMonth, setViewMonth] = useState(() =>
    (selectedDate ?? today).getMonth()
  );
  const [position, setPosition] = useState<PopoverPosition>({ top: 0, left: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const syncViewToValue = useCallback(() => {
    const target = parseFrenchOrIsoDate(value) ?? today;
    setViewYear(target.getFullYear());
    setViewMonth(target.getMonth());
  }, [value, today]);

  const openPopover = useCallback(() => {
    if (disabled) return;
    syncViewToValue();
    setIsOpen(true);
  }, [disabled, syncViewToValue]);

  const closePopover = useCallback((returnFocus = false) => {
    setIsOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  // Keep calendar month/year in sync when user types a valid date manually
  useEffect(() => {
    if (isOpen && selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [isOpen, selectedDate]);

  const updatePosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popoverWidth = 286;
    const popoverHeight = popoverRef.current?.offsetHeight || 336;
    const margin = 8;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let top = rect.bottom + 6;
    if (spaceBelow < popoverHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - popoverHeight - 6);
    } else if (top + popoverHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - popoverHeight - margin);
    }

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = Math.max(margin, rect.right - popoverWidth);
    }
    if (left < margin) {
      left = margin;
    }

    setPosition({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, viewMonth, viewYear, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      closePopover(false);
    };

    // Capture phase so Escape closes the calendar first without closing a parent modal
    const handleEscapeCapture = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        closePopover(true);
      }
    };

    document.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('keydown', handleEscapeCapture, true);
    };
  }, [isOpen, closePopover]);

  const calendarDays = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const yearOptions = useMemo(() => {
    const baseMin = 2000;
    const baseMax = today.getFullYear() + 15;
    const min = Math.min(baseMin, viewYear, selectedDate?.getFullYear() ?? baseMin);
    const max = Math.max(baseMax, viewYear, selectedDate?.getFullYear() ?? baseMax);
    const list: number[] = [];
    for (let y = min; y <= max; y++) {
      list.push(y);
    }
    return list;
  }, [today, viewYear, selectedDate]);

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

  const handleSelectDay = (date: Date) => {
    onChange(formatDateFrench(date));
    closePopover(false);
  };

  const handleSelectToday = () => {
    onChange(formatDateFrench(today));
    closePopover(false);
  };

  const handleClear = () => {
    onChange('');
    closePopover(false);
    inputRef.current?.focus();
  };

  return (
    <div
      ref={containerRef}
      className={`date-picker-wrap${className ? ` ${className}` : ''}`}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={() => {
          if (!isOpen) openPopover();
        }}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        autoComplete="off"
        className="date-picker-input"
      />
      <button
        ref={triggerRef}
        type="button"
        className="date-picker-trigger"
        disabled={disabled}
        aria-label="Ouvrir le calendrier"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          if (isOpen) {
            closePopover(false);
          } else {
            openPopover();
          }
        }}
      >
        <Calendar size={16} aria-hidden="true" />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            className="date-picker-popover"
            role="dialog"
            aria-label="Calendrier de sélection de date"
            style={{ top: position.top, left: position.left }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="date-picker-header">
              <button
                type="button"
                className="date-picker-nav-btn"
                onClick={handlePrevMonth}
                aria-label="Mois précédent"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <div className="date-picker-selects">
                <select
                  aria-label="Mois"
                  className="date-picker-select"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                >
                  {MONTH_NAMES_FR.map((label, idx) => (
                    <option key={label} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Année"
                  className="date-picker-select date-picker-select-year"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="date-picker-nav-btn"
                onClick={handleNextMonth}
                aria-label="Mois suivant"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="date-picker-weekdays" aria-hidden="true">
              {WEEKDAYS_FR.map((wd) => (
                <span key={wd}>{wd}</span>
              ))}
            </div>

            <div className="date-picker-grid">
              {calendarDays.map(({ date, inCurrentMonth }) => {
                const selected = isSameDay(date, selectedDate);
                const isToday = isSameDay(date, today);
                const fullLabel = `${date.getDate()} ${MONTH_NAMES_FR[date.getMonth()].toLowerCase()} ${date.getFullYear()}`;
                return (
                  <button
                    key={`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`}
                    type="button"
                    className={[
                      'date-picker-day',
                      !inCurrentMonth && 'is-outside',
                      isToday && 'is-today',
                      selected && 'is-selected',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={fullLabel}
                    aria-pressed={selected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => handleSelectDay(date)}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>

            <div className="date-picker-footer">
              <button
                type="button"
                className="date-picker-footer-btn is-primary"
                onClick={handleSelectToday}
              >
                Aujourd&apos;hui
              </button>
              <div className="date-picker-footer-right">
                {allowClear && !required && value && (
                  <button
                    type="button"
                    className="date-picker-footer-btn"
                    onClick={handleClear}
                  >
                    Effacer
                  </button>
                )}
                <button
                  type="button"
                  className="date-picker-footer-btn"
                  onClick={() => closePopover(true)}
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
