import { cx } from '@shared/cx';
import { buttonClass } from '@shared/ui/Button';
import { IconButton } from '@shared/ui/IconButton';
import { SafeImage } from '@shared/ui/SafeImage';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Slide } from '../api/home';
import { SmartLink } from './SmartLink';

const SLIDE_MS = 6000;
const PRELOAD_AFTER_MS = 2500;
const LONGEST_WAIT_MS = 1500;
const SWIPE_PX = 40;

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeMotion(changed: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

function subscribeVisibility(changed: () => void) {
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

const SLIDE_ANIMS = ['fade-over', 'hero-anim-glide', 'hero-anim-rise', 'hero-anim-zoom'] as const;
const control = 'border-0 bg-black/45 text-white backdrop-blur-md hover:bg-black/70';

export function HeroSlider({ slides }: { slides: readonly Slide[] }) {
  // A slide is asked for (wanted), then shown once its picture is there. The one before stays underneath.
  const [wanted, setWanted] = useState(0);
  const [shown, setShown] = useState<{ index: number; under: number | null }>({ index: 0, under: null });
  // Pictures are downloaded shortly before they are needed, not with the page.
  const [requested, setRequested] = useState<ReadonlySet<number>>(new Set([0]));
  const [settled, setSettled] = useState<ReadonlySet<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(REDUCED).matches);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);

  const many = slides.length > 1;
  const current = Math.min(shown.index, slides.length - 1);
  const target = Math.min(wanted, slides.length - 1);
  const playing = many && !paused && !hovered && !focused && !reduced && !hidden;
  const wrap = (n: number) => (n + slides.length) % slides.length;

  const request = (...list: number[]) =>
    setRequested((old) => (list.every((n) => old.has(n)) ? old : new Set([...old, ...list])));
  const requestNeighbours = () => many && request(wrap(target + 1), wrap(target - 1));
  const settle = (n: number) => setSettled((old) => (old.has(n) ? old : new Set(old).add(n)));
  const show = (n: number) => {
    const next = wrap(n);
    request(next);
    setWanted(next);
  };

  const ready = !slides[target]?.background || settled.has(target);
  useEffect(() => {
    if (target === current) return;
    // A slow picture must not block the buttons for long.
    const timer = setTimeout(() => setShown({ index: target, under: current }), ready ? 0 : LONGEST_WAIT_MS);
    return () => clearTimeout(timer);
  }, [target, current, ready]);

  useEffect(() => {
    if (!many) return;
    const next = (current + 1) % slides.length;
    const timer = setTimeout(
      () => setRequested((old) => (old.has(next) ? old : new Set(old).add(next))),
      PRELOAD_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [many, current, slides.length]);

  useEffect(() => {
    if (!playing || target !== current) return;
    const timer = setTimeout(() => {
      const next = (current + 1) % slides.length;
      setRequested((old) => (old.has(next) ? old : new Set(old).add(next)));
      setWanted(next);
    }, SLIDE_MS);
    return () => clearTimeout(timer);
  }, [playing, target, current, slides.length]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!many || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight') show(target + 1);
    else if (event.key === 'ArrowLeft') show(target - 1);
    else return;
    event.preventDefault();
  };

  const onPointerUp = (event: PointerEvent) => {
    const from = swipe.current;
    swipe.current = null;
    if (!many || !from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(event.clientY - from.y)) return;
    show(target + (dx < 0 ? 1 : -1));
  };

  return (
    // The handlers add keys and swipes to the buttons inside, and stop the autoplay.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-roledescription="carousel"
      aria-label="Highlights"
      className="on-dark relative isolate w-full touch-pan-y overflow-hidden bg-footer text-white"
      onKeyDown={onKeyDown}
      onPointerEnter={(e) => {
        requestNeighbours();
        if (e.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => {
        requestNeighbours();
        setFocused(true);
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
      onPointerDown={(e) => {
        swipe.current = e.pointerType === 'mouse' ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        swipe.current = null;
      }}
    >
      {/* All slides share one grid cell, so the tallest decides the height and nothing jumps. */}
      <div className="grid" aria-live={many && !playing ? 'polite' : 'off'}>
        {slides.map((slide, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            inert={i !== current}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget && i === current) setShown({ index: i, under: null });
            }}
            className={cx(
              'relative col-start-1 row-start-1 h-[28rem] sm:h-[34rem] lg:h-[42rem]',
              i === current ? 'z-1' : i === shown.under ? 'z-0' : 'invisible',
              i === current && shown.under !== null && 'fade-over',
            )}
          >
            {/* Full-bleed image fills the whole banner. */}
            {slide.background && requested.has(i) ? (
              <SafeImage
                src={slide.background.url}
                alt={slide.background.alt}
                priority={i === 0}
                eager
                onLoaded={() => settle(i)}
                onFail={() => settle(i)}
                className={cx(
                  'absolute inset-0 size-full object-cover object-center transition-transform duration-[6000ms] ease-out',
                  i === current ? 'scale-105' : 'scale-100',
                )}
              />
            ) : (
              <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-button/70 via-[#2a0c1b] to-footer" />
            )}
            {/* Dark scrim so the headline stays readable over any image. */}
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10 sm:bg-gradient-to-r sm:from-black/80 sm:via-black/35 sm:to-transparent"
            />
            {/* Text overlay, aligned to the site's content width. */}
            <div className="page-container relative flex h-full flex-col justify-end pb-12 sm:justify-center sm:pb-0">
              <div
                className={cx(
                  'max-w-xl',
                  i === shown.under && 'opacity-0',
                  i === current && shown.under !== null && SLIDE_ANIMS[i % SLIDE_ANIMS.length],
                )}
              >
                {slide.tagline && (
                  <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold sm:text-sm">
                    {slide.tagline}
                  </p>
                )}
                <h2 className="mt-3 text-4xl font-extrabold uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl">
                  {slide.headline}
                </h2>
                {slide.text && (
                  <p className="mt-4 max-w-md text-sm text-white/85 sm:text-base lg:text-lg">{slide.text}</p>
                )}
                {slide.buttons.length > 0 && (
                  <div className="mt-7 flex flex-wrap gap-3">
                    {slide.buttons.map((button, n) => (
                      <SmartLink key={n} href={button.href} className={buttonClass(n === 0 ? 'gold' : 'secondary')}>
                        {button.label}
                      </SmartLink>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {many && (
        <>
          {/* Dots, centred along the bottom — AJIO style. */}
          <div className="absolute inset-x-0 bottom-5 z-2 flex items-center justify-center gap-2">
            {slides.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => show(idx)}
                aria-label={`Go to slide ${idx + 1}: ${s.tagline || s.headline}`}
                aria-current={idx === current}
                className={cx(
                  'h-1.5 rounded-full transition-all duration-300',
                  idx === current ? 'w-8 bg-gold' : 'w-2.5 bg-white/50 hover:bg-white/80',
                )}
              />
            ))}
          </div>
          {/* Side arrows on large screens. */}
          <div className="pointer-events-none absolute inset-x-3 top-1/2 z-2 hidden -translate-y-1/2 items-center justify-between lg:flex lg:px-4">
            <IconButton
              label="Previous slide"
              className={cx(control, 'pointer-events-auto')}
              onClick={() => show(target - 1)}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </IconButton>
            <IconButton label="Next slide" className={cx(control, 'pointer-events-auto')} onClick={() => show(target + 1)}>
              <ChevronRight aria-hidden className="size-5" />
            </IconButton>
          </div>
          {/* Pause / play, tucked into the corner. */}
          {!reduced && (
            <IconButton
              label={paused ? 'Play slides' : 'Pause slides'}
              className={cx(control, 'absolute right-4 bottom-4 z-2 hidden lg:flex')}
              onClick={() => {
                setPaused(!paused);
                if (paused) {
                  setHovered(false);
                  setFocused(false);
                }
              }}
            >
              {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
            </IconButton>
          )}
        </>
      )}
      {(target !== current || shown.under !== null) && (
        <div
          key={`loading-${target}-${current}`}
          aria-hidden
          className="hero-slide-loading pointer-events-none absolute inset-x-0 top-0 z-3 h-1 bg-gold"
        />
      )}
      {many && playing && (
        <div
          key={current}
          aria-hidden
          className="hero-progress-bar pointer-events-none absolute inset-x-0 top-0 z-3 h-1 bg-gold/80"
        />
      )}
    </section>
  );
}
