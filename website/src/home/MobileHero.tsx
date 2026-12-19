import { cx } from '@shared/cx';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { filtersPath, NO_FILTERS } from '../catalogue/filters';

const cat = (category: string) => filtersPath({ ...NO_FILTERS, category });

/** Pre-composed festive hero banners shown only on phones (text and buttons are baked into each image).
 *  Each routes to the populated category its artwork advertises (the festive rail is intentionally empty). */
const SLIDES = [
  {
    src: '/images/hero/saree-sale.png',
    alt: 'Winter Celebration — up to 75% off on half sarees and festive dresses',
    href: cat('half-sarees'),
  },
  {
    src: '/images/hero/half-sarees-banner.png',
    alt: 'Winter Celebration — festive half sarees',
    href: cat('half-sarees'),
  },
  {
    src: '/images/hero/banarasi-clearance.png',
    alt: 'Fancy, Banaras & Tissue Sarees — up to 90% off',
    href: cat('fancy-sarees'),
  },
  {
    src: '/images/hero/kidswear-sale.png',
    alt: 'Holiday kidswear sale in burgundy and gold',
    href: cat('kids-wear'),
  },
] as const;

const SLIDE_MS = 5000;

/** A swipeable, self-advancing banner carousel for phones; hidden from md up (desktop keeps HeroSlider). */
export function MobileHero() {
  const track = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    const el = track.current;
    if (!el || el.clientWidth === 0) return;
    setActive(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let resumeAt = 0;
    const defer = () => {
      resumeAt = Date.now() + 6000;
    };
    el.addEventListener('pointerdown', defer);
    el.addEventListener('touchstart', defer, { passive: true });
    el.addEventListener('wheel', defer, { passive: true });
    const timer = window.setInterval(() => {
      if (document.hidden || Date.now() < resumeAt) return;
      if (typeof el.scrollTo !== 'function') return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + el.clientWidth, behavior: 'smooth' });
    }, SLIDE_MS);
    return () => {
      window.clearInterval(timer);
      el.removeEventListener('pointerdown', defer);
      el.removeEventListener('touchstart', defer);
      el.removeEventListener('wheel', defer);
    };
  }, []);

  const goTo = (i: number) => {
    const el = track.current;
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <section aria-label="Highlights" className="relative bg-cream md:hidden">
      <ul
        ref={track}
        onScroll={onScroll}
        // A scrollable region must be reachable by keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label="Highlights"
        className="flex snap-x snap-mandatory overflow-x-auto no-scrollbar"
      >
        {SLIDES.map((s, i) => (
          <li key={i} className="w-full shrink-0 snap-start">
            <Link to={s.href} aria-label={s.alt} className="block">
              <img
                src={s.src}
                alt={s.alt}
                width={1199}
                height={1312}
                loading={i === 0 ? 'eager' : 'lazy'}
                className="block w-full"
              />
            </Link>
          </li>
        ))}
      </ul>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
        {SLIDES.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Go to slide ${i + 1}`}
            aria-current={i === active}
            className={cx(
              'pointer-events-auto h-1.5 rounded-full shadow-sm transition-all',
              i === active ? 'w-6 bg-button' : 'w-2 bg-white/80 ring-1 ring-button/20',
            )}
          />
        ))}
      </div>
    </section>
  );
}
