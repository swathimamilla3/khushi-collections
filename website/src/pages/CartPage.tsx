import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Cart } from '../api/cart';
import { CartLineCard } from '../cart/CartLineCard';
import { CartSummary } from '../cart/CartSummary';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { useCart, useCartActions } from '../store/cart';
import { useMerge, useMergeFailed } from '../store/merge';

export function CartPage() {
  usePageTitle('Your bag');
  const cart = useCart();
  const heading = useRef<HTMLHeadingElement>(null);

  const body = () => {
    if (cart.data) {
      return cart.data.lines.length === 0 ? (
        <EmptyState
          title="Your bag is empty"
          message="Products you add are kept here."
          action={
            <Link to={paths.products} className={buttonClass()}>
              Browse products
            </Link>
          }
        />
      ) : (
        <Filled cart={cart.data} updating={cart.isUpdating} stale={cart.isError} onRetry={cart.retry} onGone={() => heading.current?.focus({ preventScroll: true })} />
      );
    }
    if (cart.isError) {
      return (
        <ErrorState title="Your bag could not be loaded" message="Please try again." actionLabel="Try again" onAction={cart.retry} />
      );
    }
    return (
      <div role="status" aria-label="Loading your bag" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-3xl" />
          <Skeleton className="h-40 rounded-3xl" />
        </div>
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  };

  return (
    <div className="page-container py-8">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
          Your bag
        </h1>
        <Link to={paths.products} className="text-sm font-semibold text-brown underline hover:text-button">
          ← Continue shopping
        </Link>
      </div>
      <Waiting />
      {body()}
    </div>
  );
}

/** Items from before sign-in that did not reach the customer's cart. */
function Waiting() {
  const failed = useMergeFailed();
  const merge = useMerge();
  const [busy, setBusy] = useState(false);
  if (!failed) return null;
  return (
    <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
      <p>What you collected before signing in could not be added yet.</p>
      <Button
        variant="secondary"
        loading={busy}
        onClick={() => {
          setBusy(true);
          void merge().finally(() => setBusy(false));
        }}
      >
        Try again
      </Button>
    </div>
  );
}

interface FilledProps {
  cart: Cart;
  updating: boolean;
  stale: boolean;
  onRetry: () => void;
  /** What had the focus is gone. */
  onGone: () => void;
}

function Filled({ cart, updating, stale, onRetry, onGone }: FilledProps) {
  const currency = usePublicConfig().data?.currency;
  const actions = useCartActions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const priceChanged = cart.lines.some((l) => l.item && l.seen && l.seen.price !== l.item.price);

  const run = async (work: () => Promise<string | null>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const problem = await work();
    setBusy(false);
    if (problem !== null) toast(problem, 'error');
    return problem === null;
  };
  const left = (done: boolean) => {
    if (done) onGone();
  };

  return (
    <>
      {stale && (
        <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
          <p>Prices and stock could not be updated.</p>
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      {priceChanged && (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
          <p>Some prices changed since you added these products. They are marked below.</p>
          <Button variant="secondary" aria-disabled={busy} onClick={() => void run(() => actions.acceptPrices(cart)).then(left)}>
            OK
          </Button>
        </div>
      )}
      <div className="gap-8 pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:pb-0">
        <ul
          aria-label="Products in your bag"
          className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:pr-2"
        >
          {cart.lines.map((line) => (
            <CartLineCard
              key={line.variantId}
              line={line}
              currency={currency}
              busy={busy}
              onChange={(quantity, addOns) => void run(() => actions.change(line.variantId, quantity, addOns))}
              onRemove={() => void run(() => actions.remove(line.variantId)).then(left)}
              onSetToStock={() => void run(() => actions.change(line.variantId, line.counted, line.addOns)).then(left)}
            />
          ))}
        </ul>
        <CartSummary cart={cart} currency={currency} updating={updating || busy} />
      </div>
      {cart.quantity > 0 && (
        <div
          data-bottom-bar
          className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 shadow-soft lg:hidden"
        >
          <div>
            <p className="text-xs text-muted">
              Total ({cart.quantity} {cart.quantity === 1 ? 'item' : 'items'})
            </p>
            <p className="font-semibold text-dark">{formatMoney(cart.summary.total, currency)}</p>
          </div>
          <Link to={paths.checkout} aria-label="Proceed to checkout" className={cx(buttonClass(), 'shrink-0 px-6')}>
            Checkout
          </Link>
        </div>
      )}
    </>
  );
}
