import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { hexForColour } from './variant-options';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  // Perceived luminance (YIQ)
  return (r * 299 + g * 587 + b * 114) / 1000 >= 165;
}

export interface ColourOption {
  value: string;
  label: string;
}

export function ColourSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly ColourOption[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedHex = value ? hexForColour(value) : null;
  const selectedText = selectedHex ? (isLightHex(selectedHex) ? '#181116' : '#FFFFFF') : undefined;
  const selectedLabel = options.find((o) => o.value === value)?.label ?? value;

  return (
    <div ref={rootRef} className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        style={selectedHex ? { backgroundColor: selectedHex, color: selectedText } : undefined}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-full border border-brown px-4 py-2 text-left text-sm transition focus:outline-none focus:ring-2 focus:ring-focus ${
          selectedHex ? 'font-semibold' : 'bg-white text-dark'
        }`}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown aria-hidden className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 z-50 mt-1.5 max-h-64 space-y-1 overflow-y-auto rounded-2xl border border-line bg-white p-1.5 shadow-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            if (!opt.value) {
              return (
                <li key="__empty__" role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-sm transition ${
                      isSelected ? 'bg-cream font-semibold text-dark' : 'text-muted hover:bg-cream/70'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check aria-hidden className="size-4 shrink-0" />}
                  </button>
                </li>
              );
            }
            const hex = hexForColour(opt.value);
            const light = isLightHex(hex);
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  style={{ backgroundColor: hex, color: light ? '#181116' : '#FFFFFF' }}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-sm font-semibold transition hover:brightness-95 ${
                    light ? 'border border-black/15' : ''
                  } ${isSelected ? 'ring-2 ring-button ring-offset-1' : ''}`}
                >
                  <span>{opt.label}</span>
                  {isSelected && <Check aria-hidden className="size-4 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
