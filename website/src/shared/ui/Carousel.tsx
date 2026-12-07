import { Children, type ReactNode, useEffect, useRef } from 'react';

const STEP_MS = 3000;

/** A row that scrolls natively by touch, wheel and keys, and drifts on its own until touched. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);

  // Auto-advance one card at a time, looping back to the start, and stepping aside for the person.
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
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      const step = el.clientWidth * 0.46;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step, behavior: 'smooth' });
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

  return (
    <section aria-label={label}>
      <ul
        ref={track}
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
    </section>
  );
}
