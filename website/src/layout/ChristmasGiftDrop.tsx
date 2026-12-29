import { ApiError } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, Gift, LogIn, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { catchGiftRequest, WALLET_KEY, walletQuery } from '../api/wallet';
import { useSession } from '../account/session';
import { useWindow } from '../account/window-context';

/**
 * A festive New Year treat on the home page: a shower of gifts, sparkles and fireworks
 * drops every ~5 minutes. Tap any one and it bursts with a blast and drops a random
 * ₹1–₹20 into the customer's Khushi Wallet (server-decided, max 5/day). Guests are
 * asked to sign in first. Spending the balance happens at checkout.
 */
const SYMBOLS = ['🎁', '✨', '🎆', '🎇', '🎉', '⭐', '🥂', '🎊', '🌟', '🎀'];
const WAVE_SIZE = 10;
const FIRST_DROP_MS = 7_000;
const DROP_INTERVAL_MS = 5 * 60 * 1000; // a fresh shower every 5 minutes

interface FallItem {
  id: number;
  symbol: string;
  left: number;
  delay: number;
  duration: number;
  size: number;
}

interface Particle {
  bx: number;
  by: number;
  rot: number;
  size: number;
  color: string;
}

type Result = { kind: 'signin' } | { kind: 'won'; earned: number; balance: number } | { kind: 'limit' } | { kind: 'error'; message: string };

const PARTICLE_COLORS = ['#d4af37', '#f6e3a1', '#c0392b', '#166534', '#ffffff', '#e86aa6'];

function inSeason(): boolean {
  const month = new Date().getMonth();
  return month === 11 || month === 0; // December & January (New Year season)
}

const STAGGER_MIN = 1.1; // seconds between consecutive gifts
const STAGGER_SPREAD = 0.7;

function buildWave(): FallItem[] {
  // Spread gifts across distinct horizontal lanes (shuffled) so they never clump together.
  const lanes = Array.from({ length: WAVE_SIZE }, (_, i) => i);
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lanes[i], lanes[j]] = [lanes[j]!, lanes[i]!];
  }
  const laneWidth = 88 / WAVE_SIZE;
  let elapsed = 0;
  return lanes.map((lane, i) => {
    const delay = i === 0 ? 0 : (elapsed += STAGGER_MIN + Math.random() * STAGGER_SPREAD);
    return {
      id: Date.now() + i,
      symbol: SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]!,
      left: 6 + lane * laneWidth + Math.random() * (laneWidth * 0.6),
      delay: Number(delay.toFixed(2)),
      duration: Number((7.5 + Math.random() * 3).toFixed(2)),
      size: 2.1 + Math.random() * 1.4,
    };
  });
}

export function ChristmasGiftDrop() {
  const { pathname } = useLocation();
  const onHome = pathname === '/';
  const active = inSeason() && onHome;

  const session = useSession();
  const signedIn = Boolean(session.data?.customer);
  const { signIn } = useWindow();
  const client = useQueryClient();
  const wallet = useQuery({ ...walletQuery, enabled: active && signedIn });

  const [items, setItems] = useState<FallItem[]>([]);
  const [blast, setBlast] = useState<{ x: number; y: number; key: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showCue, setShowCue] = useState(false);
  const waveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cueTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dropDelayTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const eligibilityRef = useRef({ signedIn, remainingToday: wallet.data?.remainingToday });
  eligibilityRef.current = { signedIn, remainingToday: wallet.data?.remainingToday };

  const sendWave = useCallback(() => {
    if (document.hidden) return;
    const { signedIn: isSignedIn, remainingToday } = eligibilityRef.current;
    if (isSignedIn && remainingToday !== undefined && remainingToday <= 0) return; // all caught today

    // Glide a "Grab the New Year gifts!" cue from right to left over 3s as the shower begins.
    setShowCue(true);
    clearTimeout(cueTimer.current);
    cueTimer.current = setTimeout(() => setShowCue(false), 3050);

    clearTimeout(dropDelayTimer.current);
    dropDelayTimer.current = setTimeout(() => {
      if (document.hidden) return;
      const wave = buildWave();
      setItems(wave);
      const lifetime = Math.max(...wave.map((w) => w.delay + w.duration)) * 1000 + 500;
      clearTimeout(waveTimer.current);
      waveTimer.current = setTimeout(() => setItems([]), lifetime);
    }, 550);
  }, []);

  useEffect(() => {
    if (!active) return;
    const first = setTimeout(sendWave, FIRST_DROP_MS);
    const interval = setInterval(sendWave, DROP_INTERVAL_MS);
    const onVisibility = () => {
      // Clear any mid-wave gifts when the tab is hidden so they never burst together on return.
      if (document.hidden) {
        clearTimeout(waveTimer.current);
        clearTimeout(cueTimer.current);
        clearTimeout(dropDelayTimer.current);
        setShowCue(false);
        setItems([]);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      clearTimeout(waveTimer.current);
      clearTimeout(cueTimer.current);
      clearTimeout(dropDelayTimer.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, sendWave]);

  const catchMutation = useMutation({
    mutationFn: catchGiftRequest,
    onSuccess: (data) => {
      client.setQueryData(WALLET_KEY, {
        balance: data.balance,
        caughtToday: data.caughtToday,
        remainingToday: data.remainingToday,
        dailyLimit: data.dailyLimit,
      });
      setResult({ kind: 'won', earned: data.earned, balance: data.balance });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'WALLET_DAILY_LIMIT') setResult({ kind: 'limit' });
      else setResult({ kind: 'error', message: 'Could not grab the gift. Please try again.' });
    },
  });

  const onCatch = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setBlast({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, key: Date.now() });
    setTimeout(() => setBlast(null), 1000);
    setItems([]);
    clearTimeout(waveTimer.current);

    if (!signedIn) {
      setTimeout(() => setResult({ kind: 'signin' }), 500);
      return;
    }
    catchMutation.mutate();
  };

  if (!active) return null;

  return (
    <>
      <NewYearCornerBlasters />

      {/* Gold corner glow lighting while gifts are falling */}
      {items.length > 0 && (
        <div
          aria-hidden="true"
          className="gift-corner-glow pointer-events-none fixed inset-0 z-[14] transition-opacity duration-500"
        />
      )}

      {/* The falling shower */}
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={onCatch}
          aria-label="Catch the New Year gift for Khushi Wallet coins"
          style={{ left: `${it.left}%`, fontSize: `${it.size}rem`, animationDelay: `${it.delay}s`, ['--gift-duration' as string]: `${it.duration}s` }}
          className="gift-fall fixed top-0 z-[15] -translate-x-1/2 cursor-pointer select-none p-1 leading-none drop-shadow-[0_6px_10px_rgba(90,24,52,0.35)] transition-transform hover:scale-125 focus-visible:outline-none"
        >
          <span aria-hidden>{it.symbol}</span>
        </button>
      ))}

      {blast && <Blast key={blast.key} x={blast.x} y={blast.y} />}

      {/* Smooth 3s right-to-left "Grab the New Year gifts!" cue right as gifts drop */}
      {showCue && !result && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 top-20 z-40 overflow-hidden"
        >
          <span className="gift-cue-slide inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-gold/60 bg-gradient-to-r from-[#4a0f28] via-button to-[#4a0f28] px-5 py-2 text-sm font-semibold tracking-wide text-gold shadow-soft">
            <span aria-hidden>🎁</span> Grab the New Year gifts!
          </span>
        </div>
      )}

      {result && <ResultModal result={result} onClose={() => setResult(null)} onSignIn={signIn} />}
    </>
  );
}

function ResultModal({ result, onClose, onSignIn }: { result: Result; onClose: () => void; onSignIn: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Khushi Wallet gift" className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-dark/60 backdrop-blur-sm" />
      <div className="pop-enter relative w-full max-w-sm overflow-hidden rounded-card border border-gold/40 bg-gradient-to-br from-[#4a0f28] via-button to-[#260814] p-7 text-center text-cream shadow-soft">
        <span aria-hidden className="glow-pulse absolute -top-10 left-1/2 size-40 -translate-x-1/2 rounded-full bg-gold/20 blur-3xl" />
        <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 rounded-full p-1.5 text-cream/70 transition hover:bg-white/10 hover:text-cream">
          <X aria-hidden className="size-4" />
        </button>
        <div className="relative">
          {result.kind === 'won' && (
            <>
              <span className="gift-bob inline-flex text-5xl">🎉</span>
              <p className="eyebrow mt-4 text-gold">You caught a gift!</p>
              <p className="mt-2 font-heading text-5xl font-bold text-gold">+{formatMoney(result.earned)}</p>
              <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm">
                <Coins aria-hidden className="size-4 text-gold" /> Khushi Wallet: <span className="font-semibold text-gold">{formatMoney(result.balance)}</span>
              </p>
              <p className="mt-4 text-xs text-cream/60">Use your coins at checkout — up to 20% of any order.</p>
              <Link to="/products" onClick={onClose} className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-gold px-7 py-3 text-sm font-bold text-button transition hover:brightness-105">
                <Gift aria-hidden className="size-4" /> Keep Shopping
              </Link>
            </>
          )}
          {result.kind === 'signin' && (
            <>
              <span className="gift-bob inline-flex text-5xl">🎁</span>
              <p className="eyebrow mt-4 text-gold">Sign up to grab the gifts!</p>
              <p className="mt-3 text-sm text-cream/80">Create a free account to collect Khushi Wallet coins from every gift and spend them at checkout.</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignIn();
                }}
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-gold px-7 py-3 text-sm font-bold text-button transition hover:brightness-105"
              >
                <LogIn aria-hidden className="size-4" /> Sign in / Sign up
              </button>
            </>
          )}
          {result.kind === 'limit' && (
            <>
              <span className="inline-flex text-5xl">🎆</span>
              <p className="eyebrow mt-4 text-gold">That's all for today!</p>
              <p className="mt-3 text-sm text-cream/80">You've caught all your gifts for today. Come back tomorrow for more Khushi Wallet coins.</p>
              <button type="button" onClick={onClose} className="mt-6 inline-flex items-center justify-center rounded-full bg-gold px-7 py-3 text-sm font-bold text-button transition hover:brightness-105">
                Got it
              </button>
            </>
          )}
          {result.kind === 'error' && (
            <>
              <span className="inline-flex text-5xl">✨</span>
              <p className="eyebrow mt-4 text-gold">Oops</p>
              <p className="mt-3 text-sm text-cream/80">{result.message}</p>
              <button type="button" onClick={onClose} className="mt-6 inline-flex items-center justify-center rounded-full bg-gold px-7 py-3 text-sm font-bold text-button transition hover:brightness-105">
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** A one-shot particle burst centred at a screen point. */
function Blast({ x, y }: { x: number; y: number }) {
  const particles = useMemo<Particle[]>(() => {
    const count = 20;
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 55 + Math.random() * 100;
      return {
        bx: Math.cos(angle) * dist,
        by: Math.sin(angle) * dist,
        rot: 120 + Math.random() * 260,
        size: 6 + Math.random() * 9,
        color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)]!,
      };
    });
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed z-[60]" style={{ left: x, top: y }}>
      <span className="blaster-particle absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold/70" style={{ ['--bx' as string]: '0px', ['--by' as string]: '0px' }} />
      {particles.map((p, i) => (
        <span
          key={i}
          className="blaster-particle absolute block"
          style={{
            width: `${p.size}px`,
            height: `${p.size}px`,
            background: p.color,
            borderRadius: i % 3 === 0 ? '2px' : '9999px',
            ['--bx' as string]: `${p.bx}px`,
            ['--by' as string]: `${p.by}px`,
            ['--br' as string]: `${p.rot}deg`,
          }}
        />
      ))}
    </div>
  );
}

interface CornerPiece {
  side: 'left' | 'right';
  midX: number;
  endX: number;
  peakY: number;
  endY: number;
  rot: number;
  w: number;
  h: number;
  color: string;
  round: boolean;
  delay: number;
  dur: number;
}

const CONFETTI_PALETTE = ['#d4af37', '#f6e3a1', '#ffdf6b', '#e11d48', '#f43f5e', '#ffffff', '#f59e0b', '#fb7185', '#10b981'];

function buildCornerBurst(waveDelay: number, perCorner: number): CornerPiece[] {
  const pieces: CornerPiece[] = [];
  for (const side of ['left', 'right'] as const) {
    const dir = side === 'left' ? 1 : -1;
    for (let i = 0; i < perCorner; i++) {
      // Shoot upward-inward from each bottom corner across the viewport
      const spreadX = 10 + Math.random() * 52; // vw horizontal travel
      const peakVh = -(38 + Math.random() * 48); // vh peak height
      const dropVh = 14 + Math.random() * 26; // vh flutter drop after peak
      const ribbon = i % 3 !== 0;
      pieces.push({
        side,
        midX: dir * (spreadX * 0.65),
        endX: dir * spreadX,
        peakY: peakVh,
        endY: peakVh + dropVh,
        rot: dir * (220 + Math.random() * 520),
        w: ribbon ? 6 + Math.random() * 6 : 7 + Math.random() * 5,
        h: ribbon ? 12 + Math.random() * 10 : 7 + Math.random() * 5,
        color: CONFETTI_PALETTE[Math.floor(Math.random() * CONFETTI_PALETTE.length)]!,
        round: !ribbon,
        delay: Number((waveDelay + Math.random() * 0.22).toFixed(2)),
        dur: Number((1.9 + Math.random() * 1.0).toFixed(2)),
      });
    }
  }
  return pieces;
}

/** Celebratory New Year 2027 confetti blasters firing from both bottom corners when opening the site. */
function NewYearCornerBlasters() {
  const [visible, setVisible] = useState(false);

  const pieces = useMemo(
    () => [...buildCornerBurst(0, 34), ...buildCornerBurst(0.45, 22)],
    [],
  );

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = window.setTimeout(() => setVisible(true), 250);
    const done = window.setTimeout(() => setVisible(false), 4000);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(done);
    };
  }, []);

  if (!visible) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {/* Bottom-left cannon popper + golden burst glow */}
      <span
        className="corner-popper fixed bottom-3 left-3 text-4xl drop-shadow-[0_6px_14px_rgba(212,175,55,0.65)] sm:bottom-5 sm:left-5 sm:text-5xl"
        style={{ ['--popper-rot' as string]: '0deg', ['--delay' as string]: '0s' }}
      >
        🎉
      </span>
      {/* Bottom-right cannon popper (mirrored inward) */}
      <span
        className="corner-popper fixed right-3 bottom-3 -scale-x-100 text-4xl drop-shadow-[0_6px_14px_rgba(212,175,55,0.65)] sm:right-5 sm:bottom-5 sm:text-5xl"
        style={{ ['--popper-rot' as string]: '-12deg', ['--delay' as string]: '0.08s' }}
      >
        🎉
      </span>

      {pieces.map((p, i) => (
        <span
          key={i}
          className="corner-confetti fixed bottom-2 block shadow-sm"
          style={{
            left: p.side === 'left' ? '14px' : undefined,
            right: p.side === 'right' ? '14px' : undefined,
            width: `${p.w}px`,
            height: `${p.h}px`,
            background: p.color,
            borderRadius: p.round ? '9999px' : '2px',
            ['--mid-x' as string]: `${p.midX}vw`,
            ['--end-x' as string]: `${p.endX}vw`,
            ['--peak-y' as string]: `${p.peakY}vh`,
            ['--end-y' as string]: `${p.endY}vh`,
            ['--rot' as string]: `${p.rot}deg`,
            ['--delay' as string]: `${p.delay}s`,
            ['--dur' as string]: `${p.dur}s`,
          }}
        />
      ))}
    </div>
  );
}
