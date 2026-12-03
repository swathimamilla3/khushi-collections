import { ApiError, apiRequest } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { type Order, parseOrder, PAYMENT_LABELS, showDate, showTime, stateOf } from '../api/orders';
import { SummaryRows } from '../cart/SummaryRows';
import { usePageTitle } from '../page-title';
import { RetryButton } from '../pages/PaymentPages';
import { invoicePath, orderPath, paths, productPath } from '../route-map';
import { useStoreSettings } from '../store-data';
import { useAccount } from './account-context';
import { OrderHistory } from './OrderHistory';
import { showPhone } from './phone';

function OneOrder({ children }: { children: (order: Order) => ReactNode }) {
  const { customer } = useAccount();
  const number = useParams().number ?? '';
  const order = useQuery({
    queryKey: ['account', customer.phone, 'order', number],
    queryFn: ({ signal }) => apiRequest(`/orders/${encodeURIComponent(number)}`, parseOrder, { signal }),
  });
  usePageTitle(`Order ${number}`);
  if (order.data) return children(order.data);
  if (order.error instanceof ApiError && order.error.status === 404) {
    return (
      <EmptyState
        title="Order not found"
        message="There is no such order in your account."
        action={
          <Link to={paths.orders} className={buttonClass()}>
            My orders
          </Link>
        }
      />
    );
  }
  if (order.isError) {
    return (
      <ErrorState
        title="This order could not be loaded"
        message="Please try again."
        actionLabel="Try again"
        onAction={() => void order.refetch()}
      />
    );
  }
  return (
    <div role="status" aria-label="Loading order" className="space-y-4">
      <Skeleton className="h-10 w-60" />
      <Skeleton className="h-64" />
    </div>
  );
}

const addressText = ({ address: a }: Order) => `${a.recipient}\n${a.address}\n${a.city}, ${a.state} ${a.pin}\n${showPhone(a.phone)}`;
const optionsOf = (line: Order['lines'][number]) =>
  [line.colour, line.size, ...line.addOns.map((a) => a.label)].filter(Boolean).join(', ');

/** What the state means where it is not obvious. */
function notice(order: Order): string | null {
  if (order.placedAt) return order.status === 'cancelled' && order.paymentStatus === 'refund-pending' ? 'What you paid will be returned.' : null;
  if (order.paymentStatus === 'refund-pending') return 'Your payment arrived, but the order could not be completed. Your money will be returned.';
  if (order.paymentStatus === 'refunded') return 'The order could not be completed and your money was returned.';
  if (order.canPay) return 'This order is not paid yet. Your products are kept for a short while.';
  return 'This order was not paid in time. If money left your account, it is placed or returned.';
}

export function OrderPage() {
  return (
    <OneOrder>
      {(order) => {
        const text = notice(order);
        return (
          <section aria-labelledby="order" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id="order" className="text-xl font-semibold wrap-anywhere">
                  Order {order.number}
                </h2>
                <p className="text-sm text-muted">{showTime(order.placedAt ?? order.createdAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge>{stateOf(order)}</Badge>
                {order.status && <Badge>{PAYMENT_LABELS[order.paymentStatus]}</Badge>}
              </div>
            </div>
            {text && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
                <p className="min-w-0 flex-1 basis-60">{text}</p>
                {order.canPay && <RetryButton number={order.number} />}
              </div>
            )}
            <ul aria-label="Products" className="space-y-3">
              {order.lines.map((line) => (
                <li key={line.sku} className="flex gap-4 rounded-3xl bg-white p-4 shadow-soft">
                  <SafeImage src={line.image} alt="" className="h-24 w-16 shrink-0 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <Link to={productPath(line.slug)} className="inline-block py-1 font-medium hover:underline wrap-anywhere">
                      {line.name}
                    </Link>
                    <p className="text-sm text-muted wrap-anywhere">{optionsOf(line)}</p>
                    <p className="text-sm text-muted wrap-anywhere">
                      SKU: {line.sku} · Quantity: {line.quantity}
                    </p>
                    <p className="font-semibold">{formatMoney(line.lineTotal, order.currency)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="rounded-3xl bg-white p-5 shadow-soft">
                <h3 className="font-semibold">Delivery</h3>
                <p className="mt-2">{[order.fulfilment.name, order.fulfilment.time].filter(Boolean).join(' · ')}</p>
                {order.tracking && <p className="wrap-anywhere">Tracking number: {order.tracking}</p>}
                <p className="mt-2 whitespace-pre-line wrap-anywhere">{addressText(order)}</p>
              </div>
              <div className="rounded-3xl bg-white p-5 shadow-soft">
                <h3 className="font-semibold">Summary</h3>
                <SummaryRows summary={order.summary} coupon={order.coupon} currency={order.currency} />
              </div>
            </div>
            {order.status && (
              <div className="rounded-3xl bg-white p-5 shadow-soft">
                <h3 className="mb-3 font-semibold">History</h3>
                <OrderHistory history={order.history} />
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              {order.placedAt && (
                <Link to={invoicePath(order.number)} className={buttonClass('secondary')}>
                  Invoice
                </Link>
              )}
              <Link to={paths.orders} className={buttonClass('secondary')}>
                All orders
              </Link>
            </div>
          </section>
        );
      }}
    </OneOrder>
  );
}

export function InvoicePage() {
  const config = usePublicConfig().data;
  const contact = useStoreSettings().data?.contact;
  return (
    <OneOrder>
      {(order) => {
        const money = (amount: number) => formatMoney(amount, order.currency);
        if (!order.placedAt) {
          return (
            <EmptyState
              title="No invoice"
              message="There is an invoice when the order is paid."
              action={
                <Link to={orderPath(order.number)} className={buttonClass()}>
                  View order
                </Link>
              }
            />
          );
        }
        return (
          <article aria-labelledby="invoice" className="rounded-3xl bg-white p-5 shadow-soft sm:p-8 print:rounded-none print:p-0 print:shadow-none">
            <div className="mb-6 flex flex-wrap gap-3 print:hidden">
              <Button onClick={() => window.print()}>Print</Button>
              <Link to={orderPath(order.number)} className={buttonClass('secondary')}>
                Back to the order
              </Link>
            </div>
            <div className="flex flex-wrap justify-between gap-6">
              <div className="min-w-0">
                <h2 id="invoice" className="text-2xl font-semibold">
                  Invoice
                </h2>
                <p className="wrap-anywhere">Order {order.number}</p>
                <p>{showDate(order.placedAt)}</p>
                <p>{PAYMENT_LABELS[order.paymentStatus]}</p>
              </div>
              <div className="min-w-0">
                <p className="font-semibold">{config?.storeName}</p>
                <p className="whitespace-pre-line wrap-anywhere">
                  {[contact?.address, contact?.email, contact?.phone].filter(Boolean).join('\n')}
                </p>
              </div>
            </div>
            <div className="mt-6">
              <h3 className="font-semibold">Bill and deliver to</h3>
              <p className="whitespace-pre-line wrap-anywhere">{addressText(order)}</p>
            </div>
            <div className="mt-6">
              <table className="w-full text-left text-sm wrap-anywhere sm:text-base">
                <thead>
                  <tr className="border-b border-brown">
                    <th scope="col" className="py-2 pr-3">Product</th>
                    <th scope="col" className="py-2 pr-3 text-right">Price</th>
                    <th scope="col" className="py-2 pr-3 text-right">Qty</th>
                    <th scope="col" className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((line) => (
                    <tr key={line.sku} className="border-b border-line align-top">
                      <td className="py-2 pr-3">
                        {line.name}
                        <span className="block text-sm text-muted">{[optionsOf(line), line.sku].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="py-2 pr-3 text-right">{money(line.price + line.addOns.reduce((sum, a) => sum + a.fee, 0))}</td>
                      <td className="py-2 pr-3 text-right">{line.quantity}</td>
                      <td className="py-2 text-right">{money(line.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 ml-auto max-w-sm">
              <SummaryRows summary={order.summary} coupon={order.coupon} currency={order.currency} />
            </div>
          </article>
        );
      }}
    </OneOrder>
  );
}
