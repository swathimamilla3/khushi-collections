import { cx } from '@shared/cx';
import { buttonClass } from '@shared/ui/Button';
import { IconButton } from '@shared/ui/IconButton';
import { SafeImage } from '@shared/ui/SafeImage';
import { ChevronLeft, ChevronRight, Pause, Play, Snowflake } from 'lucide-react';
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

const control = 'border border-white/60 bg-footer/90 text-white hover:bg-footer';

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
    <div className="page-container py-4 sm:py-6">
      {/* The handlers add keys and swipes to the buttons inside, and stop the autoplay. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <section
        aria-roledescription="carousel"
        aria-label="Highlights"
        className="on-dark relative isolate touch-pan-y overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1b0d15] via-[#341023] to-button text-white shadow-soft"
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
        {/* Subtle Christmas pine & holly corner accents (home hero only) */}
        <svg
          aria-hidden
          viewBox="0 0 160 120"
          className="pointer-events-none absolute top-0 left-0 z-2 h-24 w-32 text-[#1f5c3a]/70 opacity-85 lg:h-28 lg:w-36"
          fill="none"
        >
          <path d="M0 0 C35 12, 68 8, 96 28 C72 34, 42 36, 18 52 C8 34, 2 18, 0 0Z" fill="currentColor" />
          <path d="M0 0 C18 32, 14 68, 36 96 C44 68, 46 38, 66 16 C40 6, 18 2, 0 0Z" fill="#16422c" />
          <circle cx="28" cy="24" r="4.5" fill="#d4af37" />
          <circle cx="44" cy="18" r="4" fill="#c82838" />
          <circle cx="20" cy="40" r="3.5" fill="#c82838" />
        </svg>
        <Snowflake aria-hidden className="pointer-events-none absolute top-4 right-4 z-2 size-5 text-gold/75" />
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
                'relative col-start-1 row-start-1 grid min-h-[39rem] grid-rows-[20rem_1fr] items-stretch lg:h-[34rem] lg:grid-cols-[1fr_1.05fr] lg:grid-rows-1',
                i === current ? 'z-1' : i === shown.under ? 'z-0' : 'invisible',
                i === current && shown.under !== null && 'fade-over',
              )}
            >
              <div className="relative z-1 -mt-6 flex flex-col justify-center rounded-t-[1.75rem] bg-gradient-to-br from-[#1b0d15] via-[#341023] to-button px-5 pt-6 pb-9 shadow-[0_-10px_30px_rgba(0,0,0,0.35)] lg:order-1 lg:mt-0 lg:rounded-none lg:px-12 lg:pt-10 lg:pb-24 lg:shadow-none">
                <div className={cx('min-w-0 wrap-anywhere transition-opacity duration-300', i === shown.under && 'opacity-0')}>
                  {slide.tagline && <p className="eyebrow text-gold">{slide.tagline}</p>}
                  <h2 className="mt-2 line-clamp-2 text-2xl font-semibold leading-tight sm:text-3xl lg:mt-3 lg:text-5xl">
                    {slide.headline}
                  </h2>
                  {slide.text && (
                    <p className="mt-2.5 line-clamp-3 max-w-xl text-sm text-line/90 sm:text-base lg:mt-4 lg:text-lg">
                      {slide.text}
                    </p>
                  )}
                  {slide.buttons.length > 0 && (
                    <div className="mt-5 flex flex-wrap gap-2.5 lg:mt-7 lg:gap-3">
                      {slide.buttons.map((button, n) => (
                        <SmartLink key={n} href={button.href} className={buttonClass(n === 0 ? 'gold' : 'secondary')}>
                          {button.label}
                        </SmartLink>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="relative order-first h-[20rem] overflow-hidden bg-footer/100 lg:order-2 lg:h-full">
                {slide.background && requested.has(i) ? (
                  <SafeImage
                    src={slide.background.url}
                    alt={slide.background.alt}
                    priority={i === 0}
                    eager
                    onLoaded={() => settle(i)}
                    onFail={() => settle(i)}
                    className="size-full object-cover transition-transform duration-700 hover:scale-105"
                  />
                ) : (
                  <div aria-hidden className="size-full bg-gradient-to-br from-button/70 via-[#2a0c1b] to-footer" />
                )}
              </div>
            </div>
          ))}
        </div>

        {many && (
          <div className="pointer-events-none absolute top-[10.75rem] left-4 z-2 lg:inset-x-0 lg:top-auto lg:bottom-5 lg:px-12">
            <div className="sr-only pointer-events-auto">
              {!reduced && (
                <IconButton
                  label={paused ? 'Play slides' : 'Pause slides'}
                  className={control}
                  onClick={() => {
                    setPaused(!paused);
                    // Asking to play counts for more than the pointer or focus resting on the button.
                    if (paused) {
                      setHovered(false);
                      setFocused(false);
                    }
                  }}
                >
                  {paused ? <Play aria-hidden className="size-5" /> : <Pause aria-hidden className="size-5" />}
                </IconButton>
              )}
              <IconButton label="Previous slide" className={control} onClick={() => show(target - 1)}>
                <ChevronLeft aria-hidden />
              </IconButton>
              <IconButton label="Next slide" className={control} onClick={() => show(target + 1)}>
                <ChevronRight aria-hidden />
              </IconButton>
              <p aria-hidden>
                {current + 1} / {slides.length}
              </p>
            </div>
            <div className="pointer-events-auto flex flex-col items-start gap-1.5 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2">
              {slides.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => show(idx)}
                  className={cx(
                    'flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-md transition lg:px-3 lg:text-xs',
                    idx === current
                      ? 'border-gold bg-white font-semibold text-button shadow-sm'
                      : 'border-white/30 bg-black/45 text-white/95 hover:bg-black/60 lg:bg-black/30 lg:hover:bg-white/15',
                  )}
                >
                  {s.background && requested.has(idx) ? (
                    <SafeImage src={s.background.url} alt="" className="size-4 rounded-full object-cover lg:size-5" />
                  ) : (
                    <span aria-hidden className="size-2 rounded-full bg-gold/70" />
                  )}
                  <span className="max-w-36 truncate lg:max-w-32">{s.tagline || s.headline}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {(target !== current || shown.under !== null) && (
          <div
            key={`loading-${target}-${current}`}
            aria-hidden
            className="hero-slide-loading pointer-events-none absolute inset-x-0 top-0 z-3 h-1 bg-gradient-to-r from-gold via-[#f5e396] to-gold"
          />
        )}
        {many && playing && (
          <div
            key={current}
            aria-hidden
            className="hero-progress-bar pointer-events-none absolute inset-x-0 top-0 z-3 h-1 bg-gradient-to-r from-gold via-[#f0d77d] to-gold"
          />
        )}
      </section>
    </div>
  );
}
