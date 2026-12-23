import { ApiError, apiRequest, errorText } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Input } from '@shared/ui/Field';
import { SafeImage } from '@shared/ui/SafeImage';
import { useToast } from '@shared/ui/toast-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  DUE_LABELS, MONEY_LABELS, type Order, parseOrder, PAYMENT_LABELS, REFUND_LABELS, showDate, showTime, type Status, STATUS_LABELS,
} from './api';
import { ConfirmButton } from './people';
import { RefundButton } from './RefundButton';
import { Card, Failed, Heading, Loading, MethodBadge, PaymentBadge, StatusBadge } from './ui';

function OneOrder({ children }: { children: (order: Order) => ReactNode }) {
  const number = useParams().number ?? '';
  const order = useQuery({
    queryKey: ['admin', 'order', number],
    queryFn: ({ signal }) => apiRequest(`/admin/orders/${encodeURIComponent(number)}`, parseOrder, { signal }),
    // Another administrator may have changed it since.
    staleTime: 0,
  });
  if (order.data) return children(order.data);
  if (order.error instanceof ApiError && order.error.status === 404) {
    return (
      <>
        <Heading>Order</Heading>
        <EmptyState
          title="Order not found"
          message="There is no order with this number."
          action={
            <Link to="/orders" className={buttonClass()}>
              All orders
            </Link>
          }
        />
      </>
    );
  }
  return (
    <>
      <Heading>Order {number}</Heading>
      {order.isError ? <Failed error={order.error} retry={() => void order.refetch()} /> : <Loading what="order" />}
    </>
  );
}

const addressText = ({ address: a }: Order) =>
  [a.recipient, a.address, [a.city, a.state, a.pin].filter(Boolean).join(', '), a.phone].filter(Boolean).join('\n');

const optionsOf = (line: Order['lines'][number]) =>
  [line.colour, line.size, ...line.addOns.map((a) => a.label), line.sku].filter(Boolean).join(' · ');

export function OrderPage() {
  return (
    <OneOrder>
      {(order) => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Heading>Order {order.number}</Heading>
              <p className="text-sm text-muted">{showTime(order.placedAt ?? order.createdAt)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {order.status && <StatusBadge status={order.status} />}
              <PaymentBadge status={order.paymentStatus} />
              <MethodBadge method={order.paymentMethod} />
              {order.placedAt && (
                <Link to={`/orders/${order.number}/invoice`} className={buttonClass('secondary')}>
                  Invoice
                </Link>
              )}
            </div>
          </div>
          {order.placedAt ? <Actions key={order.number} order={order} /> : <Card>This checkout is not paid, so there is nothing to send.</Card>}
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <h2 className="font-semibold">Products</h2>
              <ul aria-label="Products" className="mt-3 space-y-3">
                {order.lines.map((line) => (
                  <li key={line.sku} className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {line.image && (
                        <SafeImage
                          src={line.image}
                          alt={line.name}
                          className="size-12 shrink-0 rounded-lg border border-admin-line object-cover"
                        />
                      )}
                      <span className="min-w-0 wrap-anywhere">
                        {line.quantity} × {line.name}
                        <span className="block text-sm text-muted">{optionsOf(line)}</span>
                      </span>
                    </div>
                    <span className="shrink-0">{formatMoney(line.lineTotal, order.currency)}</span>
                  </li>
                ))}
              </ul>
              <Totals order={order} />
            </Card>
            <Card>
              <h2 className="font-semibold">Delivery</h2>
              <p className="mt-2">{[order.fulfilment.name, order.fulfilment.time].filter(Boolean).join(' · ')}</p>
              <p className="mt-2 whitespace-pre-line wrap-anywhere">{addressText(order)}</p>
              <h2 className="mt-5 font-semibold">Customer</h2>
              <p className="mt-2 whitespace-pre-line wrap-anywhere">
                {[order.contact.name, order.contact.phone, order.contact.email].filter(Boolean).join('\n') || 'The account was deleted.'}
              </p>
            </Card>
            <Card>
              <h2 className="font-semibold">Payments</h2>
              <Payments order={order} />
            </Card>
            <Card>
              <h2 className="font-semibold">History</h2>
              <ol className="mt-3 space-y-2">
                {order.history.map((h, n) => {
                  const changed = h.status !== null && h.status !== order.history[n - 1]?.status;
                  return (
                    <li key={n} className="flex flex-wrap justify-between gap-x-4">
                      <span>{changed && h.status ? STATUS_LABELS[h.status] : PAYMENT_LABELS[h.payment]}</span>
                      <span className="text-sm text-muted">{[showTime(h.at), h.by].filter(Boolean).join(' · ')}</span>
                    </li>
                  );
                })}
              </ol>
            </Card>
          </div>
        </div>
      )}
    </OneOrder>
  );
}

function Totals({ order: { summary, coupon, currency } }: { order: Order }) {
  const rows: [string, number][] = [['Subtotal', summary.subtotal]];
  if (summary.discount > 0) rows.push([`Coupon ${coupon ?? ''}`, -summary.discount]);
  if (summary.tax) rows.push([summary.tax.label, summary.tax.amount]);
  rows.push(['Shipping', summary.shipping], ['Total', summary.total]);
  return (
    <dl className="mt-4 space-y-1 border-t border-admin-line pt-3 last:[&>div]:font-semibold">
      {rows.map(([label, amount]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="min-w-0 wrap-anywhere">{label}</dt>
          <dd>{formatMoney(amount, currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Payments({ order }: { order: Order }) {
  if (order.payments.length === 0) return <p className="mt-2 text-muted">No payment arrived.</p>;
  return (
    <ul className="mt-3 space-y-4">
      {order.payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="wrap-anywhere">{p.id}</p>
            <p className="text-sm text-muted">
              {formatMoney(p.amount, p.currency)} · {MONEY_LABELS[p.status]}
              {p.amountRefunded > 0 && ` · ${formatMoney(p.amountRefunded, p.currency)} returned`}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {p.refundDue && <Badge tone="dark">Refund due: {DUE_LABELS[p.refundDue]}</Badge>}
              {p.refund && <Badge tone={p.refund.status === 'failed' ? 'dark' : 'muted'}>{REFUND_LABELS[p.refund.status]}</Badge>}
            </div>
          </div>
          <RefundButton payment={p} order={order.number} />
        </li>
      ))}
    </ul>
  );
}

const save = (order: Order, body: { status: Status; tracking?: string }) =>
  apiRequest(`/admin/orders/${order.number}/status`, parseOrder, { method: 'PUT', body: { ...body, version: order.version } });

const markCodPaid = (order: Order) =>
  apiRequest(`/admin/orders/${order.number}/cod-paid`, parseOrder, { method: 'POST', body: { version: order.version } });

function Actions({ order }: { order: Order }) {
  const client = useQueryClient();
  const toast = useToast();
  // The number as it was when typing began: what another administrator saved meanwhile is not typed over unseen.
  const [draft, setDraft] = useState<{ text: string; from: Order } | null>(null);
  const [busy, setBusy] = useState<Status | 'tracking' | 'cod-paid' | null>(null);
  const [problem, setProblem] = useState('');
  const running = useRef(false);

  const run = async (what: Status | 'tracking' | 'cod-paid', work: () => Promise<Order>, done: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(what);
    setProblem('');
    try {
      client.setQueryData(['admin', 'order', order.number], await work());
      toast(done);
      if (what === 'tracking') setDraft(null);
    } catch (error) {
      setProblem(errorText(error));
      if (error instanceof ApiError && error.code === 'ORDER_CHANGED') setDraft(null);
    }
    await client.invalidateQueries({ queryKey: ['admin'] });
    running.current = false;
    setBusy(null);
  };
  const saveTracking = (event: FormEvent) => {
    event.preventDefault();
    const { text, from } = draft ?? { text: order.tracking, from: order };
    if (from.status) void run('tracking', () => save(from, { status: from.status ?? 'new', tracking: text.trim() }), 'Tracking number saved.');
  };

  return (
    <Card>
      <h2 className="font-semibold">Next step</h2>
      {problem && (
        <p role="alert" className="mt-2 text-danger">
          {problem}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {order.next.map((status) =>
          status === 'cancelled' ? (
            <ConfirmButton
              key={status}
              label="Cancel order"
              title="Cancel order"
              confirm="Cancel order"
              done="The order is cancelled."
              work={() => save(order, { status })}
            >
              <p>
                Cancel order <strong className="wrap-anywhere">{order.number}</strong>? The customer is told.
                {order.paymentStatus === 'paid' && ' The refund is a separate step.'}
              </p>
            </ConfirmButton>
          ) : (
            <Button key={status} loading={busy === status} disabled={busy !== null && busy !== status} onClick={() => void run(status, () => save(order, { status }), STATUS_LABELS[status])}>
              {STATUS_LABELS[status]}
            </Button>
          ),
        )}
        {order.paymentMethod === 'cod' && order.paymentStatus === 'pending' && (
          <ConfirmButton
            label="Mark COD Paid"
            title="Mark cash as collected"
            confirm="Mark paid"
            done="Marked as paid."
            work={() => markCodPaid(order)}
          >
            <p>
              Confirm the cash for <strong className="wrap-anywhere">{order.number}</strong> has been collected? This marks the
              order as paid.
            </p>
          </ConfirmButton>
        )}
        {order.next.length === 0 && <p className="text-muted">This order is finished.</p>}
      </div>
      {order.next.length > 0 && order.paymentStatus !== 'paid' && (
        <p className="mt-3 text-sm text-muted">Its money was or is being returned, so it can only be cancelled.</p>
      )}
      <form noValidate onSubmit={saveTracking} className="mt-5 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <Input
            label="Tracking number"
            maxLength={80}
            autoComplete="off"
            value={draft?.text ?? order.tracking}
            onChange={(e) => setDraft({ text: e.target.value, from: draft?.from ?? order })}
          />
        </div>
        <Button type="submit" variant="secondary" loading={busy === 'tracking'}>
          Save
        </Button>
      </form>
    </Card>
  );
}

export function InvoicePage() {
  const storeName = usePublicConfig().data?.storeName;
  return (
    <OneOrder>
      {(order) => {
        const money = (amount: number) => formatMoney(amount, order.currency);
        if (!order.placedAt) return <EmptyState title="No invoice" message="There is an invoice when the order is paid." />;
        return (
          <Card className="print:rounded-none print:border-0 print:p-0">
            <div className="mb-6 flex flex-wrap gap-3 print:hidden">
              <Button onClick={() => window.print()}>Print</Button>
              <Link to={`/orders/${order.number}`} className={buttonClass('secondary')}>
                Back to the order
              </Link>
            </div>
            <div className="flex flex-wrap justify-between gap-6">
              <div className="min-w-0">
                <Heading>Invoice</Heading>
                <p className="wrap-anywhere">Order {order.number}</p>
                <p>{showDate(order.placedAt)}</p>
                <p>{PAYMENT_LABELS[order.paymentStatus]}</p>
              </div>
              <p className="font-semibold">{storeName}</p>
            </div>
            <h2 className="mt-6 font-semibold">Bill and deliver to</h2>
            <p className="whitespace-pre-line wrap-anywhere">{addressText(order)}</p>
            <table className="mt-6 w-full text-left text-sm wrap-anywhere">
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
                  <tr key={line.sku} className="border-b border-admin-line align-top">
                    <td className="py-2 pr-3">
                      {line.name}
                      <span className="block text-muted">{optionsOf(line)}</span>
                    </td>
                    <td className="py-2 pr-3 text-right">{money(line.price + line.addOns.reduce((sum, a) => sum + a.fee, 0))}</td>
                    <td className="py-2 pr-3 text-right">{line.quantity}</td>
                    <td className="py-2 text-right">{money(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto max-w-sm">
              <Totals order={order} />
            </div>
          </Card>
        );
      }}
    </OneOrder>
  );
}
