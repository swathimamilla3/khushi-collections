import { Children, type ReactNode, useEffect, useRef, useState } from 'react';
import { cx } from '../cx';

const STEP_MS = 3000;

/** A row that scrolls natively by touch, wheel and keys, drifts on its own, and shows dot indicators. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState(0);
  const [active, setActive] = useState(0);

  const measure = () => {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    setPages(Math.max(1, Math.round(el.scrollWidth / el.clientWidth)));
    setActive(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Auto-advance one view at a time, looping back to the start, and stepping aside for the person.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let hovered = false;
    let resumeAt = 0;
    const defer = () => {
      resumeAt = Date.now() + 5000;
    };
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') hovered = true;
    };
    const onLeave = () => {
      hovered = false;
    };

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('focusin', onEnter as EventListener);
    el.addEventListener('focusout', onLeave);
    el.addEventListener('pointerdown', defer);
    el.addEventListener('wheel', defer, { passive: true });
    el.addEventListener('touchstart', defer, { passive: true });

    const timer = window.setInterval(() => {
      if (hovered || document.hidden || Date.now() < resumeAt) return;
      if (typeof el.scrollTo !== 'function') return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + el.clientWidth * 0.92, behavior: 'smooth' });
    }, STEP_MS);

    return () => {
      window.clearInterval(timer);
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('focusin', onEnter as EventListener);
      el.removeEventListener('focusout', onLeave);
      el.removeEventListener('pointerdown', defer);
      el.removeEventListener('wheel', defer);
      el.removeEventListener('touchstart', defer);
    };
  }, []);

  const goTo = (page: number) => {
    const el = track.current;
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ left: page * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <section aria-label={label}>
      <ul
        ref={track}
        onScroll={measure}
        // A scrollable region must be reachable by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={label}
        className="flex snap-x gap-4 overflow-x-auto scroll-smooth p-2 no-scrollbar"
      >
        {Children.map(children, (child) => (
          <li className="w-[46%] shrink-0 snap-start sm:w-[40%] lg:w-[23%]">{child}</li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2">
          {Array.from({ length: pages }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Go to group ${i + 1} of ${pages}`}
              aria-current={i === active}
              className={cx(
                'h-1.5 rounded-full transition-all duration-300',
                i === active ? 'w-6 bg-button' : 'w-1.5 bg-button/30 hover:bg-button/50',
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}
