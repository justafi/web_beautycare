'use client';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DAY_NAMES, formatDate, monthLabel, parseDate, todayWIB } from '../lib/format.js';
import { cx } from './ui.jsx';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatTriggerDate(iso) {
  if (!iso || !ISO_RE.test(iso)) return '';
  const d = parseDate(iso);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function toYM(iso) {
  const [y, m] = iso.split('-').map(Number);
  return { y, m: m - 1 };
}

export default function DatePicker({
  value = '',
  onChange,
  min,
  max,
  placeholder = 'Pilih tanggal',
  disabled = false,
  clearable = false,
  className,
  'aria-label': ariaLabel,
}) {
  const today = todayWIB();
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const popupRef = useRef(null);

  const resolveSeed = () => {
    if (value && ISO_RE.test(value)) return value;
    if (min && today < min) return min;
    if (max && today > max) return max;
    return today;
  };

  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => toYM(resolveSeed()));
  const [pos, setPos] = useState(null);

  const toggleOpen = () => {
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) setView(toYM(resolveSeed()));
      return next;
    });
  };

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 288;
    const popupH = popupRef.current?.offsetHeight || 340;
    const margin = 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openAbove = spaceBelow < popupH + margin && spaceAbove > spaceBelow;
    const top = openAbove
      ? Math.max(margin, rect.top - popupH - margin)
      : rect.bottom + margin;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    setPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return undefined;
    }
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open, view, updatePos]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (rootRef.current?.contains(e.target) || popupRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const moveMonth = (delta) => {
    setView(({ y, m }) => {
      const d = new Date(Date.UTC(y, m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  };

  const first = new Date(Date.UTC(view.y, view.m, 1));
  const lead = first.getUTCDay();
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const isoFor = (day) => `${view.y}-${String(view.m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const isOutOfBounds = (iso) => (min && iso < min) || (max && iso > max);
  const todayAllowed = !isOutOfBounds(today);

  const selectDate = (iso) => {
    if (isOutOfBounds(iso)) return;
    onChange?.(iso);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const clearDate = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onChange?.('');
    setOpen(false);
  };

  const displayText = formatTriggerDate(value);
  const showClear = clearable && !!value && !disabled;

  const popup = (
    <div
      ref={popupRef}
      role="dialog"
      aria-modal="false"
      aria-label="Pilih tanggal"
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
      className="fixed z-[60] w-72 rounded-2xl border border-blush-100 bg-white p-4 shadow-soft"
    >
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => moveMonth(-1)}
          aria-label="Bulan sebelumnya"
          className="rounded-full p-1.5 text-mist transition-colors hover:bg-blush-50 hover:text-charcoal"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <span className="font-display text-lg font-semibold text-charcoal">{monthLabel(view.y, view.m)}</span>
        <button
          type="button"
          onClick={() => moveMonth(1)}
          aria-label="Bulan berikutnya"
          className="rounded-full p-1.5 text-mist transition-colors hover:bg-blush-50 hover:text-charcoal"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-mist">
        {DAY_NAMES.map((d) => (
          <div key={d} className="py-1">{d.slice(0, 3)}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} />;
          const iso = isoFor(day);
          const isSelected = iso === value;
          const isToday = iso === today;
          const out = isOutOfBounds(iso);
          return (
            <button
              key={iso}
              type="button"
              disabled={out}
              aria-label={formatDate(iso)}
              aria-pressed={isSelected}
              onClick={() => selectDate(iso)}
              className={cx(
                'flex h-9 w-full items-center justify-center rounded-xl text-sm transition-colors',
                out
                  ? 'pointer-events-none cursor-not-allowed text-mist/40'
                  : isSelected
                    ? 'bg-rose-600 font-semibold text-white'
                    : isToday
                      ? 'bg-blush-100 font-medium text-rose-700 hover:bg-blush-200/70'
                      : 'text-charcoal hover:bg-blush-50',
              )}
            >
              {day}
            </button>
          );
        })}
      </div>

      {(todayAllowed || clearable) && (
        <div className="mt-3 flex items-center justify-between border-t border-blush-100 pt-2.5 text-xs">
          {todayAllowed ? (
            <button
              type="button"
              onClick={() => {
                setView(toYM(today));
                selectDate(today);
              }}
              className="font-medium text-rose-700 hover:underline"
            >
              Hari ini
            </button>
          ) : <span />}
          {clearable && (
            <button
              type="button"
              onClick={clearDate}
              className="font-medium text-mist hover:text-charcoal hover:underline"
            >
              Hapus
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={cx('relative w-full', className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
        className={cx(
          'flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-blush-200 bg-white px-4 py-2.5 text-left text-sm transition-colors focus:border-rose-600 focus:outline-none disabled:cursor-not-allowed disabled:bg-stone-100',
          open && 'border-rose-600',
          showClear && 'pr-16',
        )}
      >
        <span className={cx('truncate', displayText ? 'text-charcoal' : 'text-mist/70')}>
          {displayText || placeholder}
        </span>
        {!showClear && <Calendar className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />}
      </button>

      {showClear && (
        <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={clearDate}
            aria-label="Hapus tanggal"
            className="rounded-full p-0.5 text-mist transition-colors hover:bg-blush-50 hover:text-rose-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <Calendar className="pointer-events-none h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
        </div>
      )}

      {open && typeof document !== 'undefined' && createPortal(popup, document.body)}
    </div>
  );
}
