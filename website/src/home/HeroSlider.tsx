import { cx } from '@shared/cx';
import { buttonClass } from '@shared/ui/Button';
import { IconButton } from '@shared/ui/IconButton';
import { SafeImage } from '@shared/ui/SafeImage';
import { ChevronLeft, ChevronRight, Pause, Play, Snowflake, Sparkles } from 'lucide-react';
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
const control = 'border border-white/60 bg-footer/90 text-white hover:bg-footer';

// Fixed once at load so the flakes do not re-randomise on every render.
const SNOWFLAKES = Array.from({ length: 22 }, () => ({
  left: Math.random() * 100,
  size: 2 + Math.random() * 5,
  duration: 7 + Math.random() * 8,
  delay: -Math.random() * 14,
  drift: Math.random() * 3 - 1.5,
  opacity: 0.5 + Math.random() * 0.45,
}));

/** Subtle falling snow over the hero. Rendered only when motion is allowed. */
function Snowfall() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-2 overflow-hidden">
      {SNOWFLAKES.map((flake, i) => (
        <span
          key={i}
          className="snowflake"
          style={{
            left: `${flake.left}%`,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            ['--snow-drift' as string]: `${flake.drift.toFixed(2)}rem`,
            ['--snow-opacity' as string]: flake.opacity.toFixed(2),
          }}
        />
      ))}
    </div>
  );
}

const LIGHT_COLOURS = ['#f3d35a', '#d8403e', '#2f9e52', '#e8e2d0'];

/** A row of twinkling Christmas string lights hung across the top of the hero. */
function StringLights() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-2 flex justify-between border-t border-gold/30 px-3 lg:px-8"
    >
      {Array.from({ length: 26 }, (_, i) => (
        <span
          key={i}
          className="xmas-light -mt-[3px] size-1.5 rounded-full lg:size-2"
          style={{
            background: LIGHT_COLOURS[i % LIGHT_COLOURS.length],
            color: LIGHT_COLOURS[i % LIGHT_COLOURS.length],
            animationDelay: `${(i % 6) * 0.22}s`,
          }}
        />
      ))}
    </div>
  );
}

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
        className="on-dark relative isolate touch-pan-y overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1b0d15] via-[#341023] to-button text-white ring-1 ring-inset ring-gold/30 shadow-soft"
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
        {/* Subtle Christmas pine, gold stars & holly corner accents (home hero only) */}
        <svg
          aria-hidden
          viewBox="0 0 200 140"
          className="pointer-events-none absolute top-0 left-0 z-2 h-24 w-36 text-[#1f5c3a]/80 opacity-90 lg:h-32 lg:w-44"
          fill="none"
        >
          <path d="M0 0 C44 14, 86 10, 122 34 C90 42, 52 44, 22 64 C10 42, 3 22, 0 0Z" fill="currentColor" />
          <path d="M0 0 C22 40, 18 84, 44 120 C54 84, 56 46, 82 20 C50 8, 22 3, 0 0Z" fill="#143d27" />
          <path d="M0 0 C58 4, 110 2, 152 16 C122 24, 88 24, 54 34 C32 20, 14 10, 0 0Z" fill="#256b44" opacity="0.7" />
          <circle cx="34" cy="28" r="5" fill="#d4af37" />
          <circle cx="54" cy="20" r="4.5" fill="#c82838" />
          <circle cx="24" cy="48" r="4" fill="#c82838" />
          <circle cx="76" cy="14" r="3" fill="#f5e396" />
        </svg>
        <div
          aria-hidden
          className="pointer-events-none absolute top-4 right-4 z-2 flex items-center gap-1.5 rounded-full border border-gold/45 bg-footer/80 px-3 py-1 text-[11px] font-semibold tracking-wider text-gold backdrop-blur-md"
        >
          <Snowflake className="size-3.5" />
          <span>FESTIVE EDIT</span>
        </div>
        <StringLights />
        {!reduced && <Snowfall />}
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
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_25%,rgba(212,175,55,0.16),transparent_60%)]"
                />
                <div
                  className={cx(
                    'relative min-w-0 wrap-anywhere transition-opacity duration-300',
                    i === shown.under && 'opacity-0',
                    i === current && shown.under !== null && SLIDE_ANIMS[i % SLIDE_ANIMS.length],
                  )}
                >
                  {slide.tagline && (
                    <p className="eyebrow inline-flex items-center gap-1.5 rounded-full border border-gold/55 bg-gold/15 px-3 py-1 text-gold">
                      <Sparkles aria-hidden className="size-3.5 shrink-0" />
                      <span>{slide.tagline}</span>
                    </p>
                  )}
                  <h2 className="mt-3 line-clamp-2 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl lg:mt-4 lg:text-5xl">
                    {slide.headline}
                  </h2>
                  <div aria-hidden className="mt-3 h-0.5 w-16 rounded-full bg-gradient-to-r from-gold to-transparent" />
                  {slide.text && (
                    <p className="mt-3 line-clamp-3 max-w-xl text-sm text-line/90 sm:text-base lg:mt-4 lg:text-lg">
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
                    className={cx(
                      'size-full object-cover transition-transform duration-[6000ms] ease-out',
                      i === current ? 'scale-105' : 'scale-100',
                    )}
                  />
                ) : (
                  <div aria-hidden className="size-full bg-gradient-to-br from-button/70 via-[#2a0c1b] to-footer" />
                )}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-0 hidden w-20 bg-gradient-to-r from-button/90 via-button/35 to-transparent lg:block"
                />
                {slide.floating[0] && requested.has(i) && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute right-5 bottom-5 hidden w-32 -rotate-3 overflow-hidden rounded-2xl border-2 border-gold/80 bg-footer shadow-2xl xl:block"
                  >
                    <SafeImage src={slide.floating[0].url} alt="" className="aspect-3/4 w-full object-cover" />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {many && (
          <div className="pointer-events-none absolute top-[10.75rem] left-4 z-2 flex items-center justify-between gap-3 lg:inset-x-0 lg:top-auto lg:bottom-5 lg:px-12">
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
            <div className="pointer-events-auto hidden items-center gap-2 lg:flex">
              {!reduced && (
                <IconButton
                  label={paused ? 'Play slides' : 'Pause slides'}
                  className={control}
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
              <IconButton label="Previous slide" className={control} onClick={() => show(target - 1)}>
                <ChevronLeft aria-hidden className="size-4" />
              </IconButton>
              <IconButton label="Next slide" className={control} onClick={() => show(target + 1)}>
                <ChevronRight aria-hidden className="size-4" />
              </IconButton>
              <p aria-hidden className="rounded-full bg-footer/90 px-2.5 py-1 text-xs font-medium text-white">
                {current + 1} / {slides.length}
              </p>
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
