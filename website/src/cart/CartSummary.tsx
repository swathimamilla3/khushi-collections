import { apiRequest } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Button, buttonClass } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useWindow } from '../account/window-context';
import { type Cart, parseCoupons, type PublicCoupon } from '../api/cart';
import { paths } from '../route-map';
import { useCartActions } from '../store/cart';

interface Props {
  cart: Cart;
  currency?: string;
  updating: boolean;
}

export function CartSummary({ cart, currency, updating }: Props) {
  const { summary } = cart;
  const money = (amount: number) => formatMoney(amount, currency);
  const rows: [string, string][] = [
    ['MRP total', money(summary.mrpTotal)],
    ...(summary.savings > 0 ? [['Savings', `−${money(summary.savings)}`] as [string, string]] : []),
    ...(summary.addOnTotal > 0 ? [['Add-ons', money(summary.addOnTotal)] as [string, string]] : []),
    ['Subtotal', money(summary.subtotal)],
    ...(summary.discount > 0 ? [[`Coupon ${cart.coupon?.code ?? ''}`, `−${money(summary.discount)}`] as [string, string]] : []),
    ...(summary.tax
      ? [[`${summary.tax.label} (${summary.tax.rate / 100}%)`, money(summary.tax.amount)] as [string, string]]
      : []),
    ['Shipping', summary.shipping === null ? 'Calculated at checkout' : money(summary.shipping)],
  ];
  return (
    <section aria-labelledby="summary" aria-busy={updating} className="mt-8 h-fit rounded-3xl bg-white p-5 shadow-soft lg:sticky lg:top-36 lg:mt-0">
      <h2 id="summary" className="text-xl font-semibold">
        Summary
      </h2>
      <dl className="mt-4 space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="min-w-0 wrap-anywhere">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line pt-3 text-lg font-semibold">
          <dt>{summary.shipping === null ? 'Total before shipping' : 'Total'}</dt>
          <dd role="status" className="text-right">
            {money(summary.total)}
          </dd>
        </div>
      </dl>
      <CouponForm cart={cart} currency={currency} />
      {cart.quantity > 0 ? (
        <Link to={paths.checkout} className={`mt-6 w-full ${buttonClass()}`}>
          Checkout
        </Link>
      ) : (
        <p className="mt-6 text-muted">Nothing in your bag can be bought at the moment.</p>
      )}
      <Link to={paths.products} className="mt-2 flex min-h-11 items-center justify-center underline">
        Continue shopping
      </Link>
    </section>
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
    return (
      <div ref={box} tabIndex={-1} className="mt-5 border-t border-line pt-4 outline-none">
        <p className="wrap-anywhere">
          Coupon <span className="font-semibold">{coupon.code}</span>
          {coupon.problem ? '' : ' is applied.'}
        </p>
        {coupon.problem && (
          <p role="status" className="text-sm font-semibold text-danger">
            {coupon.problem.message}
            {coupon.problem.code === 'MINIMUM' && `: it starts at ${formatMoney(coupon.minOrder, currency)}`}.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {coupon.problem?.code === 'SIGN_IN' && <Button onClick={signIn}>Sign in</Button>}
          <Button variant="secondary" loading={busy} onClick={() => void run(actions.removeCoupon)}>
            Remove coupon
          </Button>
        </div>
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
      <form noValidate onSubmit={submit}>
        <Input label="Coupon code" autoComplete="off" autoCapitalize="characters" maxLength={30} value={code} onChange={(event) => setCode(event.target.value)} error={error} />
        <Button type="submit" variant="secondary" loading={busy} className="mt-3">
          Apply
        </Button>
      </form>
      {offers.data && offers.data.length > 0 && (
        <ul aria-label="Coupons" className="mt-4 space-y-2">
          {offers.data.map((coupon) => (
            <li key={coupon.code} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-brown px-4 py-2">
              <div className="min-w-0">
                <p className="font-semibold wrap-anywhere">{coupon.code}</p>
                <p className="text-sm text-muted wrap-anywhere">{offer(coupon, currency)}</p>
                {coupon.description && <p className="text-sm text-muted wrap-anywhere">{coupon.description}</p>}
              </div>
              <Button variant="secondary" aria-disabled={busy} aria-label={`Use ${coupon.code}`} onClick={() => void apply(coupon.code)}>
                Use
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
