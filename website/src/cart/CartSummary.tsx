import { apiRequest } from '@shared/api/client';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button, buttonClass } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronDown, Lock, Tag, Wallet } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useWindow } from '../account/window-context';
import { type Cart, parseCoupons, type PublicCoupon } from '../api/cart';
import { paths } from '../route-map';
import { useCartActions } from '../store/cart';
import { SummaryRows } from './SummaryRows';

interface Props {
  cart: Cart;
  currency?: string;
  updating: boolean;
}

export function CartSummary({ cart, currency, updating }: Props) {
  return (
    <section
      aria-labelledby="summary"
      aria-busy={updating}
      className="mt-8 h-fit overflow-hidden rounded-3xl bg-white shadow-soft ring-1 ring-line/70 lg:sticky lg:top-36 lg:mt-0"
    >
      <header className="relative flex items-center gap-2.5 overflow-hidden bg-gradient-to-r from-[#5a1834] to-[#7c3f58] px-5 py-4 text-white">
        <Tag aria-hidden className="size-5 text-gold" />
        <h2 id="summary" className="text-lg font-semibold">
          Order Summary
        </h2>
        <span aria-hidden className="pointer-events-none absolute -top-6 -right-4 size-24 rounded-full bg-gold/15 blur-2xl" />
      </header>
      <div className="p-5">
        <SummaryRows summary={cart.summary} coupon={cart.coupon?.code ?? null} currency={currency} />
        <WalletToggle cart={cart} currency={currency} />
        <CouponForm cart={cart} currency={currency} />
        {cart.quantity > 0 ? (
          <Link to={paths.checkout} className={`mt-5 w-full gap-2 ${buttonClass()}`}>
            <Lock aria-hidden className="size-4" />
            Checkout Now
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        ) : (
          <p className="mt-5 text-muted">Nothing in your bag can be bought at the moment.</p>
        )}
        <Link to={paths.products} className="mt-2 flex min-h-11 items-center justify-center underline">
          Continue shopping
        </Link>
      </div>
    </section>
  );
}

export function WalletToggle({ cart, currency }: { cart: Cart; currency?: string }) {
  const actions = useCartActions();
  const [busy, setBusy] = useState(false);
  const { walletBalance, walletApplied } = cart.summary;
  if (walletBalance <= 0) return null;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    await actions.setUseWallet(!cart.useWallet);
    setBusy(false);
  };
  return (
    <div className="mt-4 rounded-2xl bg-cream px-4 py-3 ring-1 ring-gold/30">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="flex min-w-0 items-start gap-2.5">
          <Wallet aria-hidden className="mt-0.5 size-5 shrink-0 text-button" />
          <span className="min-w-0">
            <span className="font-semibold">Use Khushi Wallet</span>
            <span className="block text-sm text-muted">
              {formatMoney(walletBalance, currency)} available · up to 20% of the order
            </span>
          </span>
        </span>
        <input
          type="checkbox"
          checked={cart.useWallet}
          disabled={busy}
          onChange={() => void toggle()}
          className="size-5 shrink-0 accent-button"
          aria-label="Use Khushi Wallet coins on this order"
        />
      </label>
      {cart.useWallet && walletApplied > 0 && (
        <p className="mt-1.5 text-sm font-semibold text-emerald-700">
          −{formatMoney(walletApplied, currency)} applied from your wallet coins.
        </p>
      )}
    </div>
  );
}

function offer(coupon: PublicCoupon, currency?: string): string {
  const value = coupon.kind === 'percentage' ? `${coupon.value / 100}% off` : `${formatMoney(coupon.value, currency)} off`;
  return coupon.minOrder > 0 ? `${value} from ${formatMoney(coupon.minOrder, currency)}` : value;
}

function CouponForm({ cart, currency }: { cart: Cart; currency?: string }) {
  const actions = useCartActions();
  const { signIn } = useWindow();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCoupons, setShowCoupons] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Only a help: without it codes can still be typed.
  const offers = useQuery({
    queryKey: ['coupons'],
    queryFn: ({ signal }) => apiRequest('/coupons', parseCoupons, { signal }),
    staleTime: 60_000,
  });

  const run = async (work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const problem = await work();
    setBusy(false);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setCode('');
    // The control that was used is replaced.
    box.current?.focus({ preventScroll: true });
  };
  const apply = (value: string) => run(() => actions.applyCoupon(value));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (/^[a-z0-9][a-z0-9_-]{2,29}$/i.test(value)) void apply(value);
    else setError(value === '' ? 'Enter a coupon code' : 'This code is not valid');
  };

  if (cart.coupon) {
    const { coupon } = cart;
    const saved = cart.summary.discountLines.find((line) => line.key === 'coupon')?.amount ?? 0;
    return (
      <div ref={box} tabIndex={-1} className="mt-4 rounded-2xl bg-pink-50 px-4 py-3 outline-none">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="wrap-anywhere">
              Coupon <span className="font-semibold">{coupon.code}</span>
              {coupon.problem ? '' : ' is applied.'}
            </p>
            {!coupon.problem && saved > 0 && (
              <p className="text-sm font-semibold text-emerald-700">You save {formatMoney(saved, currency)}</p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            {coupon.problem?.code === 'SIGN_IN' && <Button onClick={signIn}>Sign in</Button>}
            <Button variant="secondary" loading={busy} onClick={() => void run(actions.removeCoupon)} className="!min-h-9 !px-4 text-sm">
              Remove
            </Button>
          </div>
        </div>
        {coupon.problem && (
          <p role="status" className="mt-1 text-sm font-semibold text-danger">
            {coupon.problem.message}
            {coupon.problem.code === 'MINIMUM' && `: it starts at ${formatMoney(coupon.minOrder, currency)}`}.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div ref={box} tabIndex={-1} className="mt-5 border-t border-line pt-4 outline-none">
      <form noValidate onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <Input
          label="Coupon code"
          placeholder="Enter code (e.g. XMAS90)"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={30}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={error}
        />
        <Button type="submit" variant="secondary" loading={busy} className="mt-[1.65rem] shrink-0">
          Apply
        </Button>
      </form>
      {offers.data && offers.data.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            aria-expanded={showCoupons}
            onClick={() => setShowCoupons((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl border border-gold/55 bg-cream/70 px-3.5 py-2 text-xs font-semibold text-button transition hover:bg-cream"
          >
            <span>View coupons ({offers.data.length})</span>
            <ChevronDown aria-hidden className={cx('size-4 transition-transform duration-200', showCoupons && 'rotate-180')} />
          </button>
          {showCoupons && (
            <ul aria-label="Coupons" className="mt-2.5 space-y-2.5">
              {offers.data.map((coupon) => (
                <li
                  key={coupon.code}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-gold/75 bg-cream/75 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-gold/55 bg-white px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-button">
                        {coupon.code}
                      </span>
                      <span className="text-xs font-semibold text-dark wrap-anywhere">{offer(coupon, currency)}</span>
                    </div>
                    {coupon.description && <p className="mt-1 text-xs text-muted wrap-anywhere">{coupon.description}</p>}
                  </div>
                  <Button
                    variant="secondary"
                    aria-disabled={busy}
                    aria-label={`Use ${coupon.code}`}
                    onClick={() => void apply(coupon.code)}
                    className="!min-h-9 shrink-0 !px-3.5 text-xs"
                  >
                    Use
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
