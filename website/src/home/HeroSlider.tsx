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

const control = 'border border-white/60 bg-footer/85 text-white hover:bg-footer';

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
      className="on-dark relative isolate touch-pan-y overflow-hidden bg-footer text-white"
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
              'relative col-start-1 row-start-1 flex min-h-[26rem] items-center bg-footer md:min-h-[34rem]',
              i === current ? 'z-1' : i === shown.under ? 'z-0' : 'invisible',
              i === current && shown.under !== null && 'fade-over',
            )}
          >
            {slide.background && requested.has(i) && (
              <SafeImage src={slide.background.url} alt={slide.background.alt} priority={i === 0} eager onLoaded={() => settle(i)} onFail={() => settle(i)} className="absolute inset-0 size-full object-cover" />
            )}
            {/* Dark enough for white text over any picture. */}
            <div aria-hidden className="absolute inset-0 bg-footer/85" />
            <div className="page-container relative grid items-center gap-8 pt-12 pb-24 lg:grid-cols-[1.2fr_1fr]">
              <div className="min-w-0 wrap-anywhere">
                {slide.tagline && <p className="eyebrow text-gold">{slide.tagline}</p>}
                <h2 className="mt-3 text-3xl font-semibold md:text-5xl">{slide.headline}</h2>
                {slide.text && <p className="mt-4 max-w-xl text-lg">{slide.text}</p>}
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
              {slide.floating.length > 0 && requested.has(i) && (
                <div className="hidden justify-center gap-5 lg:flex">
                  {slide.floating.map((picture, n) => (
                    <div
                      key={n}
                      className={cx('aspect-3/4 w-36 overflow-hidden rounded-card border-4 border-white/20 shadow-soft xl:w-44', n % 2 === 1 && 'translate-y-8')}
                    >
                      {/* Lazy, because phones never show it. */}
                      <SafeImage src={picture.url} alt={picture.alt} sizes="25vw" className="size-full object-cover" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      {many && (
        <div className="absolute inset-x-0 bottom-4 z-2">
          <div className="page-container flex flex-wrap items-center gap-3">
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
            <p className="text-sm" aria-hidden>
              {current + 1} / {slides.length}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
