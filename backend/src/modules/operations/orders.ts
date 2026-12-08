import type { QueryFilter, Types } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';
import { type Order, OrderModel, PAYMENT_STATUSES, STATUSES } from '../orders/order.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { type Cell, rupees } from './csv.js';
import { between, choice, contains, dayOf, listInput, orderNumberIn, PAGE_SIZE, pageCount, phoneIn } from './query.js';

const ordersInput = listInput.extend({
  status: choice(STATUSES),
  payment: choice(PAYMENT_STATUSES),
  method: choice(['online', 'cod']),
  type: choice(['delivery', 'rapido']),
});

/** One kind of search, decided by what was typed, so that each uses its index. */
function search(q: string): QueryFilter<Order> {
  if (!q) return {};
  const number = orderNumberIn(q);
  if (number) return { number };
  const phone = phoneIn(q);
  if (phone) return { $or: [{ 'contact.phone': phone }, { 'address.phone': phone }] };
  return { $or: [{ 'contact.name': contains(q) }, { 'address.recipient': contains(q) }] };
}

function filterOf(input: z.infer<typeof ordersInput>): QueryFilter<Order> {
  const { q, status, payment, method, type } = input;
  return {
    placedAt: between(input) ?? { $type: 'date' },
    ...(status ? { status } : {}),
    ...(payment ? { paymentStatus: payment } : {}),
    ...(method ? { paymentMethod: method } : {}),
    ...(type ? { 'fulfilment.type': type } : {}),
    ...search(q),
  };
}

const COLUMNS =
  'number contact.name contact.phone placedAt summary.total currency paymentStatus paymentMethod status quantity fulfilment charge';
type Row = Pick<
  Order,
  'number' | 'contact' | 'placedAt' | 'summary' | 'currency' | 'paymentStatus' | 'paymentMethod' | 'status' | 'quantity' | 'fulfilment' | 'charge'
>;

async function rowsOf(orders: readonly Row[]) {
  const ids = orders.flatMap((o) => (o.charge ? [o.charge] : []));
  // What was paid and not returned, read from the payments.
  const payments = await PaymentModel.find({ _id: { $in: ids } }, 'amount amountRefunded').lean();
  const paid = new Map(payments.map((p) => [p._id, p.amount - p.amountRefunded]));
  return orders.map((o) => ({
    number: o.number,
    customer: o.contact.name,
    phone: o.contact.phone,
    placedAt: o.placedAt?.toISOString() ?? null,
    total: o.summary.total,
    paid: (o.charge && paid.get(o.charge)) || 0,
    currency: o.currency,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    status: o.status,
    quantity: o.quantity,
    fulfilment: { type: o.fulfilment.type, name: o.fulfilment.name },
  }));
}

const newest = { placedAt: -1, _id: -1 } as const;

export async function adminOrders(query: unknown) {
  const input = validate(ordersInput, query);
  const filter = filterOf(input);
  const [total, orders] = await Promise.all([
    OrderModel.countDocuments(filter),
    OrderModel.find(filter, COLUMNS).sort(newest).skip((input.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  return { items: await rowsOf(orders), total, page: input.page, pageCount: pageCount(total) };
}

export async function recentOrders() {
  return rowsOf(await OrderModel.find({ placedAt: { $type: 'date' } }, COLUMNS).sort(newest).limit(8).lean());
}

/** Which filters an export used. What was searched for can be a person, so only whether something was. */
export function exportDetails(query: unknown) {
  const { q, status = null, payment = null, method = null, type = null, from = null, to = null } = validate(ordersInput, query);
  return { searched: q !== '', status, payment, method, type, from, to };
}

export const ORDER_HEAD = ['Order', 'Customer', 'Phone', 'Date (India)', 'Total', 'Paid', 'Payment', 'Method', 'Status'];

const METHOD_LABEL = { online: 'Online', cod: 'COD' } as const;

const BATCH = 500;

async function* orderCells(orders: readonly Row[]): AsyncGenerator<Cell[]> {
  for (const o of await rowsOf(orders)) {
    const date = o.placedAt ? dayOf(new Date(o.placedAt)) : '';
    yield [o.number, o.customer, o.phone, date, rupees(o.total), rupees(o.paid), o.paymentStatus, METHOD_LABEL[o.paymentMethod], o.status];
  }
}

export async function* orderRows(query: unknown): AsyncGenerator<Cell[]> {
  const cursor = OrderModel.find(filterOf(validate(ordersInput, query)), COLUMNS).sort(newest).lean().cursor({ batchSize: BATCH });
  let batch: Row[] = [];
  for await (const order of cursor) {
    batch.push(order);
    if (batch.length < BATCH) continue;
    yield* orderCells(batch);
    batch = [];
  }
  yield* orderCells(batch);
}

// --- Checkouts that were never paid ---

const missedInput = listInput.extend({ state: choice(['pending', 'failed', 'expired']) });

/** Attempts that another one replaced are not missed, and ones whose money arrived are in the transactions. */
export async function missedBookings(query: unknown, now = new Date()) {
  const input = validate(missedInput, query);
  const { q, state, page } = input;
  const created = between(input);
  const expired: QueryFilter<Order> = { $or: [{ closed: 'expired' }, { closed: null, expiresAt: { $lte: now } }] };
  const states: Record<'pending' | 'failed' | 'expired', QueryFilter<Order>> = {
    pending: { closed: null, expiresAt: { $gt: now } },
    failed: { closed: { $in: [null, 'expired'] }, payFailed: true },
    expired,
  };
  const filter: QueryFilter<Order> = {
    $and: [
      { placedAt: null, charge: null },
      state ? states[state] : { closed: { $in: [null, 'expired'] } },
      created ? { createdAt: created } : {},
      search(q),
    ],
  };
  const [total, orders] = await Promise.all([
    OrderModel.countDocuments(filter),
    OrderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  return {
    items: orders.map((o) => ({
      number: o.number,
      customer: o.contact.name,
      phone: o.contact.phone,
      createdAt: o.createdAt.toISOString(),
      total: o.summary.total,
      currency: o.currency,
      quantity: o.quantity,
      state: o.closed === 'expired' || o.expiresAt <= now ? ('expired' as const) : ('pending' as const),
      paymentFailed: o.payFailed,
      lines: o.lines.slice(0, 3).map((l) => ({ name: l.name, quantity: l.quantity })),
    })),
    total,
    page,
    pageCount: pageCount(total),
  };
}

// --- Customers' orders ---

export async function orderCounts(customers: readonly Types.ObjectId[]): Promise<Map<string, number>> {
  const counts = await OrderModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { customer: { $in: customers }, placedAt: { $type: 'date' } } },
    { $group: { _id: '$customer', count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((c) => [c._id.toHexString(), c.count]));
}
