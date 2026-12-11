import { cx } from '@shared/cx';
import { ArrowDownUp, Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { Sort } from './filters';
import { SORTS } from './filters';

/**
 * A brand-styled Sort control that replaces the native <select>, so the open
 * menu matches the site instead of the browser's default blue list. Keyboard
 * accessible: arrow keys move, Enter/Space select, Escape closes.
 */
export function SortMenu({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  const labelId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => Math.max(0, SORTS.findIndex((s) => s.value === value)));
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);

  const current = SORTS.find((s) => s.value === value) ?? SORTS[0];

  // Close when focus or a click leaves the control.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  // When opening, start the highlight on the selected option and reveal it.
  useEffect(() => {
    if (!open) return;
    const selected = Math.max(0, SORTS.findIndex((s) => s.value === value));
    setActive(selected);
    optionRefs.current[selected]?.scrollIntoView({ block: 'nearest' });
  }, [open, value]);

  const choose = (index: number) => {
    const next = SORTS[index];
    if (next) onChange(next.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen(true);
    }
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(SORTS.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(SORTS.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (open) optionRefs.current[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  return (
    <div ref={rootRef} className="relative">
      <span id={labelId} className="mb-1 block text-sm font-semibold">
        Sort by
      </span>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${listId}-value`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
        className={cx(
          'flex min-h-11 w-full items-center gap-2 rounded-full border bg-white px-5 py-2 text-left text-dark transition',
          'min-w-48 sm:min-w-52',
          open ? 'border-button ring-2 ring-button/20' : 'border-brown hover:border-button',
        )}
      >
        <ArrowDownUp aria-hidden className="size-4 shrink-0 text-gold" />
        <span id={`${listId}-value`} className="flex-1 truncate font-medium">
          {current.label}
        </span>
        <ChevronDown aria-hidden className={cx('size-4 shrink-0 text-button transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          aria-activedescendant={`${listId}-opt-${active}`}
          tabIndex={-1}
          ref={(el) => el?.focus()}
          onKeyDown={onListKey}
          className="absolute right-0 z-30 mt-2 w-full min-w-52 overflow-hidden rounded-2xl border border-gold/50 bg-white p-1.5 shadow-xl ring-1 ring-black/5 outline-none"
        >
          {SORTS.map((option, i) => {
            const selected = option.value === value;
            return (
              <li
                key={option.value}
                id={`${listId}-opt-${i}`}
                ref={(el) => {
                  optionRefs.current[i] = el;
                }}
                role="option"
                aria-selected={selected}
                onClick={() => choose(i)}
                onMouseEnter={() => setActive(i)}
                className={cx(
                  'flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition',
                  selected ? 'font-semibold text-button' : 'text-dark',
                  active === i ? 'bg-cream' : 'hover:bg-cream/70',
                )}
              >
                <Check aria-hidden className={cx('size-4 shrink-0 text-button', selected ? 'opacity-100' : 'opacity-0')} />
                <span className="flex-1">{option.label}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
