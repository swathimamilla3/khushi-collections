import { ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { fitCount } from './fit-count';

export interface NavItem {
  label: string;
  href: string;
  accent?: boolean;
}

const GAP = 24;
const linkClass = 'inline-flex min-h-11 items-center whitespace-nowrap hover:underline';
const accentClass = "inline-flex min-h-11 items-center whitespace-nowrap font-bold tracking-wide text-button uppercase after:content-['*'] hover:underline";

/** Shows as many links as fit; the rest move into a "More" menu. */
export function PriorityNav({ items }: { items: readonly NavItem[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const count = fit ?? items.length;

  useLayoutEffect(() => {
    const frameEl = frame.current;
    const measureEl = measure.current;
    if (!frameEl || !measureEl || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const widths = [...measureEl.children].map((child) => child.getBoundingClientRect().width);
      const more = widths.pop() ?? 0;
      setFit(fitCount(widths, frameEl.clientWidth, more, GAP));
    };
    const observer = new ResizeObserver(update);
    observer.observe(frameEl);
    observer.observe(measureEl); // text widths change when fonts load
    update();
    return () => observer.disconnect();
  }, [items]);

  const hidden = items.slice(count);
  return (
    <div ref={frame} className="relative min-w-0 text-sm font-semibold">
      <div aria-hidden className="invisible absolute h-0 w-0 overflow-hidden">
        <div ref={measure} className="flex w-max">
          {items.map((item) => (
            <span key={item.href} className={item.accent ? accentClass : linkClass}>
              {item.label}
            </span>
          ))}
          <span className={linkClass}>
            More <ChevronDown className="ml-1 size-4" />
          </span>
        </div>
      </div>
      <ul className="flex justify-center" style={{ gap: GAP }}>
        {items.slice(0, count).map((item) => (
          <li key={item.href}>
            <Link to={item.href} className={item.accent ? accentClass : linkClass}>
              {item.label}
            </Link>
          </li>
        ))}
        {hidden.length > 0 && (
          <li>
            <MoreMenu items={hidden} />
          </li>
        )}
      </ul>
    </div>
  );
}

function MoreMenu({ items }: { items: readonly NavItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={linkClass}>
        More <ChevronDown aria-hidden className="ml-1 size-4" />
      </button>
      {open && (
        <ul className="absolute top-full right-0 z-30 min-w-48 rounded-2xl border border-line bg-white p-2 shadow-soft">
          {items.map((item) => (
            <li key={item.href}>
              <Link to={item.href} onClick={() => setOpen(false)} className="block rounded-xl px-4 py-2 whitespace-nowrap hover:bg-cream">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
