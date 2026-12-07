import { ApiError, apiRequest, errorText } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { orReload } from '@shared/or-reload';
import { Button, buttonClass } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AddressForm } from '../account/AddressForm';
import { type Address, useAddresses } from '../account/addresses';
import { showPhone } from '../account/phone';
import type { Customer } from '../account/session';
import { SignedInOnly } from '../account/SignedInOnly';
import { type CheckoutOptions, parseOptions, parseQuote, parseStarted, type Quote } from '../api/orders';
import { SummaryRows } from '../cart/SummaryRows';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { useCart } from '../store/cart';
import { uuid } from '../store/guest';
import { usePayment } from './use-payment';

const RAPIDO = 'rapido';

export function CheckoutPage() {
  usePageTitle('Checkout');
  return (
    <SignedInOnly heading="Checkout" title="Sign in to check out" message="Your bag is kept and continues here.">
      {(customer) => <Loaded key={customer.phone} customer={customer} />}
    </SignedInOnly>
  );
}

function Loaded({ customer }: { customer: Customer }) {
  const cart = useCart();
  const addresses = useAddresses(customer.phone);
  const options = useQuery({
    queryKey: ['account', customer.phone, 'checkout-options'],
    queryFn: ({ signal }) => apiRequest('/checkout/options', parseOptions, { signal }),
  });
  const parts = [addresses, options];
  if (cart.data && addresses.data && options.data) {
    return (
      <div className="page-container py-8">
        <h1 className="mb-6 text-3xl font-semibold">Checkout</h1>
        {cart.data.lines.length === 0 ? (
          <EmptyState
            title="Your bag is empty"
            message="Add something to your bag first."
            action={
              <Link to={paths.products} className={buttonClass()}>
                Browse products
              </Link>
            }
          />
        ) : (
          <Form
            customer={customer}
            addresses={addresses.data}
            options={options.data}
            // What is bought or its coupon changed, here or in another tab: the summary is asked for again.
            bag={JSON.stringify([cart.data.lines.map((l) => [l.variantId, l.quantity, l.addOns, l.item?.price, l.problem]), cart.data.coupon])}
          />
        )}
      </div>
    );
  }
  if (cart.isError || parts.some((part) => part.isError)) {
    return (
      <ErrorState
        title="Checkout could not be loaded"
        message="Please try again."
        actionLabel="Try again"
        onAction={() => {
          if (cart.isError) cart.retry();
          for (const part of parts) if (part.isError) void part.refetch();
        }}
      />
    );
  }
  return (
    <div role="status" aria-label="Loading checkout" className="page-container grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Skeleton className="h-96 rounded-3xl" />
      <Skeleton className="h-64 rounded-3xl" />
    </div>
  );
}

interface FormProps {
  customer: Customer;
  addresses: Address[];
  options: CheckoutOptions;
  bag: string;
}

const served = (cities: readonly string[], city: string) =>
  cities.some((c) => c.trim().toLowerCase() === city.trim().toLowerCase());

function Form({ customer, addresses, options, bag }: FormProps) {
  const currency = usePublicConfig().data?.currency;
  const [chosenAddress, setAddress] = useState<string | null>(null);
  const [chosenMethod, setMethod] = useState<string | null>(null);
  const [editing, setEditing] = useState<Address | 'new' | null>(null);

  const address = addresses.find((a) => a.id === chosenAddress) ?? addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
  const rapido = address !== null && served(options.serviceCities, address.city);
  const methods = [
    ...options.methods.map((m) => ({
      id: m.id,
      name: m.name,
      about: [m.time, m.description].filter(Boolean).join(' · '),
      cost: m.cost === 0 ? 'Free' : `${formatMoney(m.cost, currency)} for each item`,
      enabled: true,
    })),
    {
      id: RAPIDO,
      name: 'Delivery By Rapido',
      about: `Available in ${options.serviceCities.join(', ')}`,
      cost: 'Free',
      enabled: rapido,
    },
  ].filter((m) => m.id !== RAPIDO || options.serviceCities.length > 0);
  const usable = methods.filter((m) => m.enabled);
  const method = usable.find((m) => m.id === chosenMethod)?.id ?? usable[0]?.id ?? null;

  const body =
    address && method
      ? { addressId: address.id, fulfilment: method === RAPIDO ? { type: RAPIDO } : { type: 'delivery', methodId: method } }
      : null;
  const quote = useQuery({
    queryKey: ['account', customer.phone, 'quote', body, address, bag],
    queryFn: ({ signal }) => apiRequest('/checkout/quote', parseQuote, { method: 'POST', body, signal }),
    enabled: body !== null,
    staleTime: 0,
  });

  return (
    <div className="gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-6">
        <Card title="Deliver to">
          {addresses.length === 0 && <p className="text-muted">You have no address yet.</p>}
          <div role="radiogroup" aria-label="Delivery address" className="space-y-3">
            {addresses.map((a) => (
              <Choice
                key={a.id}
                name="address"
                checked={a.id === address?.id}
                onChange={() => setAddress(a.id)}
                title={a.label ? `${a.label}: ${a.recipient}` : a.recipient}
                after={
                  <Button variant="secondary" aria-label={`Edit ${a.label || a.recipient}`} onClick={() => setEditing(a)}>
                    Edit
                  </Button>
                }
              >
                {`${a.address}\n${a.city}, ${a.state} ${a.pin}\n${showPhone(a.phone)}`}
              </Choice>
            ))}
          </div>
          <Button variant="secondary" className="mt-4" onClick={() => setEditing('new')}>
            Add address
          </Button>
        </Card>

        <Card title="Delivery">
          <div role="radiogroup" aria-label="Delivery method" className="space-y-3">
            {methods.map((m) => (
              <Choice
                key={m.id}
                name="method"
                checked={m.id === method}
                disabled={!m.enabled}
                onChange={() => setMethod(m.id)}
                title={m.name}
                after={<span>{m.cost}</span>}
              >
                {m.id === RAPIDO && address && !m.enabled ? `${m.about}. Not for this address.` : m.about}
              </Choice>
            ))}
          </div>
          {usable.length === 0 && <p className="mt-3 text-danger">Nothing can be delivered to this address at the moment.</p>}
        </Card>
      </div>

      <section aria-labelledby="summary" aria-busy={quote.isFetching} className="mt-8 h-fit rounded-3xl bg-white p-5 shadow-soft lg:sticky lg:top-36 lg:mt-0">
        <h2 id="summary" className="text-xl font-semibold">
          Summary
        </h2>
        {body === null ? (
          <p className="mt-4 text-muted">Choose an address and a delivery method to see your total.</p>
        ) : quote.data ? (
          <Pay quote={quote.data} body={body} options={options} currency={currency} fresh={!quote.isFetching} reload={() => quote.refetch()} />
        ) : quote.isError ? (
          <div role="alert" className="mt-4">
            <p className="text-danger">{errorText(quote.error)}</p>
            <Button variant="secondary" className="mt-3" onClick={() => void quote.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <div role="status" aria-label="Calculating the total" className="mt-4">
            <Skeleton className="h-40" />
          </div>
        )}
      </section>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add address' : 'Edit address'}>
        <AddressForm
          customer={customer}
          address={editing === 'new' ? null : editing}
          canLocate={options.canLocate}
          onSaved={(saved) => {
            setAddress(saved.id);
            setEditing(null);
          }}
        />
      </Modal>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-3xl bg-white p-5 shadow-soft">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

interface ChoiceProps {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  title: string;
  after: ReactNode;
  children: ReactNode;
}

function Choice({ name, checked, disabled, onChange, title, after, children }: ChoiceProps) {
  const id = useId();
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4', checked ? 'border-button' : 'border-line')}>
      <div className={cx('flex min-w-0 flex-1 basis-48 items-start gap-3', disabled && 'text-muted')}>
        <input
          id={id}
          type="radio"
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          aria-describedby={`${id}-about`}
          className="mt-0.5 size-5 shrink-0 accent-button"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block font-semibold wrap-anywhere">
            {title}
          </label>
          <p id={`${id}-about`} className="text-sm whitespace-pre-line text-muted wrap-anywhere">
            {children}
          </p>
        </div>
      </div>
      {after}
    </div>
  );
}

interface PayProps {
  quote: Quote;
  body: object;
  options: CheckoutOptions;
  currency?: string;
  fresh: boolean;
  reload: () => Promise<unknown>;
}

/** Ends in "check your bag": nothing here can change these. */
const BAG_PROBLEMS = new Set(['CART_CHANGED', 'CART_EMPTY', 'TOTAL_TOO_SMALL', 'ORDER_EXPIRED']);

const loadResultPages = orReload(() => import('../pages/PaymentPages'));

function Pay({ quote, body, options, currency, fresh, reload }: PayProps) {
  const pay = usePayment();
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>(() =>
    options.paymentAvailable ? 'online' : 'cod',
  );
  const [busy, setBusy] = useState(false);
  // State changes only with the next render, and a second press can come before it.
  const running = useRef(false);
  const [problem, setProblem] = useState<{ text: string; bag: boolean } | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  // One key for each agreed order, so pressing again or retrying a lost answer finds the same one.
  const keys = useRef({ quote: '', key: '' });
  const blocked = quote.lines.some((l) => l.problem !== null);
  const coupon = quote.coupon && !quote.coupon.problem ? quote.coupon.code : null;

  const submit = async () => {
    if (running.current || !fresh) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    if (keys.current.quote !== quote.id) keys.current = { quote: quote.id, key: uuid() };
    try {
      // Before anything is ordered: after paying, the result must not depend on a file that may be gone.
      await loadResultPages();
      const started = await apiRequest('/orders', parseStarted, {
        method: 'POST',
        body: {
          ...body,
          quote: quote.id,
          key: keys.current.key,
          ...(paymentMethod === 'cod' ? { paymentMethod: 'cod' } : {}),
        },
      });
      await pay(started);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      // Also after a time out of the order itself: the next try is a new one.
      if (code !== 'NETWORK_ERROR' && code !== 'PAYMENT_BUSY') keys.current = { quote: '', key: '' };
      const changed = code === 'QUOTE_CHANGED' || code.startsWith('COUPON_') || code === 'METHOD_UNAVAILABLE';
      if (changed || BAG_PROBLEMS.has(code)) await reload();
      const text = changed
        ? 'Your order changed. Please check the new total and pay again.'
        : error instanceof ApiError
          ? errorText(error)
          : 'The payment window could not be opened. Please try again.';
      setProblem({ text, bag: BAG_PROBLEMS.has(code) });
      setBusy(false);
      running.current = false;
      alert.current?.focus();
    }
  };

  return (
    <>
      <ul aria-label="Products" className="mt-4 space-y-2 text-sm">
        {quote.lines.map((l) => (
          <li key={l.variantId} className="flex justify-between gap-4">
            <span className="min-w-0 wrap-anywhere">
              {l.quantity} × {[l.item?.name ?? l.seen?.name ?? 'Product', l.item?.colour, l.item?.size].filter(Boolean).join(', ')}
              {l.problem && <span className="block font-semibold text-danger">Not available as chosen</span>}
            </span>
            <span>{formatMoney(l.lineTotal, currency)}</span>
          </li>
        ))}
      </ul>
      <SummaryRows summary={quote.summary} coupon={coupon} currency={currency} />
      {quote.coupon?.problem && (
        <p className="mt-2 text-sm font-semibold text-danger wrap-anywhere">
          Coupon {quote.coupon.code} gives nothing: {quote.coupon.problem.message}.
        </p>
      )}
      <div ref={alert} tabIndex={-1} role="alert" className="outline-none">
        {problem && <p className="mt-4 text-danger">{problem.text}</p>}
      </div>
      <fieldset className="mt-5 space-y-2">
        <legend className="text-sm font-semibold text-dark">Payment method</legend>
        <Choice
          name="paymentMethod"
          checked={paymentMethod === 'cod'}
          onChange={() => setPaymentMethod('cod')}
          title="Cash on Delivery (COD)"
          after={<span className="text-xs font-semibold text-button">COD</span>}
        >
          Pay with cash or UPI when your order arrives.
        </Choice>
        <Choice
          name="paymentMethod"
          checked={paymentMethod === 'online'}
          disabled={!options.paymentAvailable}
          onChange={() => setPaymentMethod('online')}
          title="Pay Online"
          after={
            <span className="text-xs font-semibold text-muted">
              {options.paymentAvailable ? 'UPI / Card' : 'Unavailable'}
            </span>
          }
        >
          {options.paymentAvailable
            ? 'UPI, Credit/Debit Cards & NetBanking.'
            : 'Payment is unavailable at the moment — choose COD.'}
        </Choice>
      </fieldset>
      {blocked ? (
        <p className="mt-4 text-danger">Some products are not available as chosen. Please change your bag.</p>
      ) : paymentMethod === 'cod' || options.paymentAvailable ? (
        <Button className="mt-6 w-full" loading={busy} aria-disabled={!fresh} onClick={() => void submit()}>
          {paymentMethod === 'cod'
            ? `Place COD Order (${formatMoney(quote.summary.total, currency)})`
            : `Pay ${formatMoney(quote.summary.total, currency)}`}
        </Button>
      ) : (
        <p role="status" className="mt-4 text-danger">
          Payment is unavailable at the moment. Your bag is kept.
        </p>
      )}
      <p className="mt-3 text-sm text-muted">
        {paymentMethod === 'cod'
          ? 'Your order is confirmed immediately and paid upon delivery.'
          : 'Your order is placed when the online payment arrives.'}
      </p>
      <Link to={paths.cart} className={cx('mt-2 flex min-h-11 items-center justify-center underline', (problem?.bag ?? blocked) && 'font-semibold')}>
        Change your bag
      </Link>
    </>
  );
}
