import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Link } from 'react-router';
import {
  ACTION_LABELS, type AuditRow, DUE_LABELS, METHOD_LABELS, MISSED_LABELS, type MissedRow, MONEY_LABELS, type OrderRow, parseAudit, parseMissed, parseOrderRow,
  parseTransaction, PAYMENT_LABELS, REFUND_LABELS, showTime, STATUS_LABELS, type Transaction,
} from './api';
import { RefundButton } from './RefundButton';
import { type Column, ListPage, MethodBadge, PaymentBadge, StatusBadge, SuperAdminOnly, useIsSuperAdmin } from './ui';

export const OrderLink = ({ number }: { number: string }) => (
  <Link to={`/orders/${number}`} className="inline-block py-2 font-semibold whitespace-nowrap underline">
    {number}
  </Link>
);

export const orderColumns: readonly Column<OrderRow>[] = [
  { head: 'Order', cell: (o) => <OrderLink number={o.number} /> },
  { head: 'Customer', cell: (o) => o.customer || '–' },
  { head: 'Phone', cell: (o) => o.phone || '–' },
  { head: 'Date', cell: (o) => showTime(o.placedAt) },
  { head: 'Total', right: true, cell: (o) => formatMoney(o.total, o.currency) },
  { head: 'Paid', right: true, cell: (o) => formatMoney(o.paid, o.currency) },
  { head: 'Payment', cell: (o) => <PaymentBadge status={o.paymentStatus} /> },
  { head: 'Method', cell: (o) => <MethodBadge method={o.paymentMethod} /> },
  { head: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
];

const RAPIDO = { type: 'rapido' };
const PLACED_PAYMENTS = {
  pending: 'Payment pending (COD)',
  paid: PAYMENT_LABELS.paid,
  'refund-pending': PAYMENT_LABELS['refund-pending'],
  refunded: PAYMENT_LABELS.refunded,
};
const METHOD_FILTER = { cod: METHOD_LABELS.cod, online: METHOD_LABELS.online };

export function OrdersPage({ rapido = false }: { rapido?: boolean }) {
  const superAdmin = useIsSuperAdmin();
  return (
    <ListPage
      title={rapido ? 'Rapido Orders' : 'Orders'}
      what="orders"
      path="/admin/orders"
      {...(rapido ? { fixed: RAPIDO } : {})}
      parse={parseOrderRow}
      columns={orderColumns}
      keyOf={(o) => o.number}
      searchLabel="Order number, phone or name"
      choices={[
        { name: 'status', label: 'Status', all: 'All statuses', options: STATUS_LABELS },
        { name: 'payment', label: 'Payment', all: 'All payments', options: PLACED_PAYMENTS },
        { name: 'method', label: 'Payment Method', all: 'All', options: METHOD_FILTER },
      ]}
      exportPath={superAdmin ? '/admin/exports/orders' : undefined}
    />
  );
}

const missedColumns: readonly Column<MissedRow>[] = [
  { head: 'Order', cell: (o) => <OrderLink number={o.number} /> },
  { head: 'Customer', cell: (o) => o.customer || '–' },
  { head: 'Phone', cell: (o) => o.phone || '–' },
  { head: 'Started', cell: (o) => showTime(o.createdAt) },
  { head: 'Products', cell: (o) => o.products },
  { head: 'Total', right: true, cell: (o) => formatMoney(o.total, o.currency) },
  {
    head: 'State',
    cell: (o) => (
      <div className="flex flex-wrap gap-1">
        <Badge tone={o.state === 'pending' ? 'gold' : 'muted'}>{MISSED_LABELS[o.state]}</Badge>
        {o.paymentFailed && <Badge tone="dark">{MISSED_LABELS.failed}</Badge>}
      </div>
    ),
  },
];

export function MissedBookingsPage() {
  return (
    <ListPage
      title="Missed Bookings"
      what="missed bookings"
      path="/admin/missed-bookings"
      parse={parseMissed}
      columns={missedColumns}
      keyOf={(o) => o.number}
      searchLabel="Order number, phone or name"
      choices={[{ name: 'state', label: 'State', all: 'All states', options: MISSED_LABELS }]}
    />
  );
}

const transactionColumns: readonly Column<Transaction>[] = [
  { head: 'Payment', cell: (t) => t.id },
  { head: 'Order', cell: (t) => (t.order ? <OrderLink number={t.order} /> : '–') },
  { head: 'Date', cell: (t) => showTime(t.createdAt) },
  { head: 'Amount', right: true, cell: (t) => formatMoney(t.amount, t.currency) },
  { head: 'Returned', right: true, cell: (t) => formatMoney(t.amountRefunded, t.currency) },
  { head: 'Status', cell: (t) => <Badge tone="muted">{MONEY_LABELS[t.status]}</Badge> },
  {
    head: 'Refund',
    cell: (t) => (
      <div className="flex flex-wrap items-center gap-2">
        {t.refundDue && <Badge tone="dark">Due: {DUE_LABELS[t.refundDue]}</Badge>}
        {t.refund && <Badge tone={t.refund.status === 'failed' ? 'dark' : 'muted'}>{REFUND_LABELS[t.refund.status]}</Badge>}
        <RefundButton payment={t} order={t.order} />
      </div>
    ),
  },
];

export function TransactionsPage() {
  return (
    <SuperAdminOnly title="Transactions">
      <ListPage
        title="Transactions"
        what="transactions"
        path="/admin/transactions"
        parse={parseTransaction}
        columns={transactionColumns}
        keyOf={(t) => t.id}
        searchLabel="Payment or order number"
        choices={[
          { name: 'status', label: 'Status', all: 'All statuses', options: MONEY_LABELS },
          { name: 'due', label: 'Refunds', all: 'All', options: { yes: 'Refund due' } },
        ]}
        exportPath="/admin/exports/transactions"
      />
    </SuperAdminOnly>
  );
}

const auditColumns: readonly Column<AuditRow>[] = [
  { head: 'Time', cell: (e) => showTime(e.at) },
  { head: 'Administrator', cell: (e) => e.admin },
  { head: 'Action', cell: (e) => (ACTION_LABELS as Record<string, string>)[e.action] ?? e.action },
  { head: 'What', cell: (e) => e.target ?? '–' },
  { head: 'Details', cell: (e) => e.details || '–' },
];

export function AuditLogPage() {
  return (
    <SuperAdminOnly title="Audit Log">
      <ListPage
        title="Audit Log"
        what="entries"
        path="/admin/audit-log"
        parse={parseAudit}
        columns={auditColumns}
        keyOf={(e) => e.id}
        searchLabel="Order, payment, customer or administrator id"
        choices={[{ name: 'action', label: 'Action', all: 'All actions', options: ACTION_LABELS }]}
      />
    </SuperAdminOnly>
  );
}
