import { apiRequest, errorText } from '@shared/api/client';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import type { Customer } from '../account/session';
import { SignedInOnly } from '../account/SignedInOnly';
import { type Order, parseOrder, parseStarted } from '../api/orders';
import { usePayment } from '../checkout/use-payment';
import { usePageTitle } from '../page-title';
import { failurePath, orderPath, paths, successPath, thankYouPath } from '../route-map';
import { trackPurchase } from '../store/analytics';
import { notifyTabs } from '../store/tabs';

/** Then the server goes on by itself and nobody needs to wait. */
const ASK_FOR_MS = 120_000;

interface FrameProps {
  heading: string;
  children: (order: Order, waited: boolean) => ReactNode;
}

/** These pages are told only which order it is. What happened to it comes from the server. */
function OrderResult({ heading, children }: FrameProps) {
  usePageTitle(heading);
  const number = useSearchParams()[0].get('order') ?? '';
  if (!/^[0-9A-Z-]{14}$/.test(number)) {
    return (
      <div className="page-container py-8">
        <h1 className="sr-only">{heading}</h1>
        <EmptyState
          title="No order to show"
          message="Your orders are in your account."
          action={
            <Link to={paths.orders} className={buttonClass()}>
              My orders
            </Link>
          }
        />
      </div>
    );
  }
  return (
    <SignedInOnly heading={heading} title="Sign in to see your order" message="It is kept in your account.">
      {(customer) => (
        <Watched key={number} customer={customer} number={number}>
          {children}
        </Watched>
      )}
    </SignedInOnly>
  );
}

function Watched({ customer, number, children }: { customer: Customer; number: string; children: FrameProps['children'] }) {
  const client = useQueryClient();
  const [since] = useState(() => Date.now());
  const [waited, setWaited] = useState(false);
  const order = useQuery({
    queryKey: ['payment-result', customer.phone, number],
    queryFn: ({ signal }) => apiRequest(`/orders/${number}/refresh`, parseOrder, { method: 'POST', signal }),
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.paymentStatus === 'pending' && Date.now() - since < ASK_FOR_MS ? 3_000 : false,
  });
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), ASK_FOR_MS);
    return () => clearTimeout(timer);
  }, []);
  const status = order.data?.paymentStatus;
  useEffect(() => {
    if (status === undefined || status === 'pending') return;
    void client.invalidateQueries({ queryKey: ['account'] });
    notifyTabs('cart');
  }, [status, client]);

  if (order.data) return <div className="page-container max-w-2xl py-10">{children(order.data, waited)}</div>;
  if (order.isError) {
    return (
      <ErrorState
        title="Your order could not be loaded"
        message={`${errorText(order.error)} If you paid, your payment is safe.`}
        actionLabel="Try again"
        onAction={() => void order.refetch()}
      />
    );
  }
  return (
    <div role="status" aria-label="Loading your order" className="page-container max-w-2xl py-10">
      <Skeleton className="h-40" />
    </div>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-white p-6 text-center shadow-soft sm:p-10">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

const Links = ({ order, children }: { order: Order; children?: ReactNode }) => (
  <div className="flex flex-wrap justify-center gap-3 pt-2">
    {children}
    <Link to={orderPath(order.number)} className={buttonClass('secondary')}>
      View order
    </Link>
    <Link to={paths.products} className={buttonClass('secondary')}>
      Continue shopping
    </Link>
  </div>
);

const Number = ({ order }: { order: Order }) => (
  <p>
    Order <strong className="wrap-anywhere">{order.number}</strong>
  </p>
);

/** Money that arrived but could not buy anything any more. */
function Returned({ order }: { order: Order }) {
  return (
    <Box title="Your order could not be completed">
      <Number order={order} />
      <p>
        {order.paymentStatus === 'refunded'
          ? 'Your payment was returned.'
          : 'Your payment arrived, but the products are no longer available. Your money will be returned.'}
      </p>
      <Links order={order} />
    </Box>
  );
}

const isReturned = (order: Order) => order.placedAt === null && (order.paymentStatus === 'refund-pending' || order.paymentStatus === 'refunded');

export function PaymentSuccessPage() {
  return (
    <OrderResult heading="Payment">
      {(order, waited) => {
        if (order.placedAt) return <Navigate replace to={thankYouPath(order.number)} />;
        if (isReturned(order)) return <Returned order={order} />;
        if (order.paymentStatus === 'failed') return <Navigate replace to={failurePath(order.number)} />;
        return (
          <Box title="Checking your payment">
            <Number order={order} />
            <p role="status">
              {waited
                ? 'This takes longer than usual. You can leave this page: your order is placed as soon as the payment arrives.'
                : 'Please wait a moment. Do not pay again.'}
            </p>
            {waited && <Links order={order} />}
          </Box>
        );
      }}
    </OrderResult>
  );
}

export function ThankYouPage() {
  return (
    <OrderResult heading="Thank you">
      {(order) => {
        if (!order.placedAt) return <Navigate replace to={successPath(order.number)} />;
        return <ConfirmedOrder order={order} />;
      }}
    </OrderResult>
  );
}

function ConfirmedOrder({ order }: { order: Order }) {
  useEffect(() => {
    trackPurchase({
      transactionId: order.number,
      valuePaise: order.summary.total,
      currency: order.currency,
      items: order.lines.map((l) => ({
        id: l.sku || l.slug,
        name: l.name,
        pricePaise: l.price,
        quantity: l.quantity,
      })),
    });
  }, [order]);

  return (
    <Box title="Thank you for your order">
      <Number order={order} />
      <p>Your payment arrived and your order is confirmed.</p>
      {order.contact.email && <p className="wrap-anywhere">We send updates to {order.contact.email}.</p>}
      <Links order={order} />
    </Box>
  );
}

export function PaymentFailurePage() {
  return (
    <OrderResult heading="Payment not completed">
      {(order) => {
        if (order.placedAt) return <Navigate replace to={thankYouPath(order.number)} />;
        if (isReturned(order)) return <Returned order={order} />;
        return order.canPay ? <TryAgain order={order} /> : <Expired order={order} />;
      }}
    </OrderResult>
  );
}

function TryAgain({ order }: { order: Order }) {
  return (
    <Box title="The payment was not completed">
      <Number order={order} />
      <p>
        Your products are kept for you for a short while. If money left your account, do not pay again: your order is placed as
        soon as the payment reaches us, or the money goes back.
      </p>
      <Links order={order}>
        <RetryButton number={order.number} />
      </Links>
    </Box>
  );
}

export function RetryButton({ number }: { number: string }) {
  const pay = usePayment();
  const toast = useToast();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  // State changes only with the next render, and a second press can come before it.
  const running = useRef(false);
  const retry = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await pay(await apiRequest(`/orders/${number}/pay`, parseStarted, { method: 'POST' }));
    } catch (error) {
      toast(errorText(error), 'error');
      void client.invalidateQueries({ queryKey: ['payment-result'] });
      void client.invalidateQueries({ queryKey: ['account'] });
    }
    setBusy(false);
    running.current = false;
  };
  return (
    <Button loading={busy} onClick={() => void retry()}>
      Try to pay again
    </Button>
  );
}

function Expired({ order }: { order: Order }) {
  return (
    <Box title="This order was not paid in time">
      <Number order={order} />
      <p>Nothing is kept for you any more, but your bag still has what you did not buy. If money left your account, it is placed or returned.</p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <Link to={paths.cart} className={buttonClass()}>
          Go to your bag
        </Link>
      </div>
    </Box>
  );
}
