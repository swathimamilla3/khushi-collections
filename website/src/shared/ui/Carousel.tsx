import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Children, type ReactNode, useEffect, useRef, useState } from 'react';
import { cx } from '../cx';
import { IconButton } from './IconButton';

/** A row that scrolls natively by touch, wheel and arrow keys, with buttons for the mouse. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const hasButtons = !(edges.start && edges.end);

  const update = () => {
    const el = track.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 1,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    });
  };
  useEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const move = (direction: 1 | -1) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.8 });
  };

  return (
    <section aria-label={label}>
      <ul
        ref={track}
        onScroll={update}
        // A scrollable region must be reachable by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={label}
        className={cx(
          'flex snap-x gap-4 overflow-x-auto scroll-smooth p-2',
          // Still scrolls by touch, wheel and keys; the buttons show that there is more.
          hasButtons && 'no-scrollbar',
        )}
      >
        {Children.map(children, (child) => (
          <li className="w-[70%] shrink-0 snap-start sm:w-[40%] lg:w-[23%]">{child}</li>
        ))}
      </ul>
      {hasButtons && (
        <div className="mt-2 flex justify-end gap-2">
          <IconButton label="Previous" disabled={edges.start} onClick={() => move(-1)} className="border border-brown bg-white disabled:opacity-40">
            <ChevronLeft aria-hidden />
          </IconButton>
          <IconButton label="Next" disabled={edges.end} onClick={() => move(1)} className="border border-brown bg-white disabled:opacity-40">
            <ChevronRight aria-hidden />
          </IconButton>
        </div>
      )}
    </section>
  );
}
