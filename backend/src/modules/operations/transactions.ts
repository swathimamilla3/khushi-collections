import type { QueryFilter } from 'mongoose';
import type { z } from 'zod';
import { validate } from '../../http/errors.js';
import { OrderModel } from '../orders/order.model.js';
import { refundView } from '../orders/refunds.js';
import { type Payment, PAYMENT_STATES, PaymentModel, RefundModel } from '../payments/payment.model.js';
import { type Cell, rupees } from './csv.js';
import { between, choice, dayOf, listInput, orderNumberIn, PAGE_SIZE, pageCount } from './query.js';

const transactionsInput = listInput.extend({ status: choice(PAYMENT_STATES), due: choice(['yes']) });

/** Flagged and not asked for yet, or refused by the provider. */
async function dueFilter(): Promise<QueryFilter<Payment>> {
  const failed = await RefundModel.distinct('_id', { status: 'failed' });
  return { $or: [{ refundDue: { $ne: null } }, { _id: { $in: failed } }] };
}

async function filterOf({ q, status, due, ...range }: z.infer<typeof transactionsInput>): Promise<QueryFilter<Payment>> {
  const created = between(range);
  const parts: QueryFilter<Payment>[] = [];
  if (status) parts.push({ status });
  if (created) parts.push({ createdAt: created });
  if (due) parts.push(await dueFilter());
  if (q) {
    const number = orderNumberIn(q);
    const order = number && (await OrderModel.findOne({ number }, '_id').lean());
    parts.push(number ? { order: order ? order._id : { $in: [] } } : { $or: [{ _id: q }, { gatewayOrder: q }] });
  }
  return parts.length > 0 ? { $and: parts } : {};
}

async function rowsOf(payments: readonly Payment[]) {
  const ids = payments.flatMap((p) => (p.order ? [p.order] : []));
  const orders = await OrderModel.find({ _id: { $in: ids } }, 'number charge').lean();
  const refunds = await RefundModel.find({ _id: { $in: payments.map((p) => p._id) } }).lean();
  const orderOf = new Map(orders.map((o) => [o._id.toHexString(), o]));
  const refundOf = new Map(refunds.map((r) => [r._id, r]));
  return payments.map((p) => {
    const order = p.order ? orderOf.get(p.order.toHexString()) : undefined;
    return {
      id: p._id,
      order: order?.number ?? null,
      isCharge: order?.charge === p._id,
      createdAt: p.createdAt.toISOString(),
      amount: p.amount,
      amountRefunded: p.amountRefunded,
      currency: p.currency,
      status: p.status,
      refundDue: p.refundDue,
      refund: refundView(refundOf.get(p._id) ?? null),
    };
  });
}

const newest = { createdAt: -1, _id: -1 } as const;

export async function transactions(query: unknown) {
  const input = validate(transactionsInput, query);
  const filter = await filterOf(input);
  const [total, payments] = await Promise.all([
    PaymentModel.countDocuments(filter),
    PaymentModel.find(filter).sort(newest).skip((input.page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  return { items: await rowsOf(payments), total, page: input.page, pageCount: pageCount(total) };
}

/** Money that must go back: how many payments, and how much of them is left. */
export async function refundsDueTotal(): Promise<{ count: number; amount: number }> {
  const [sum] = await PaymentModel.aggregate<{ count: number; amount: number }>([
    { $match: await dueFilter() },
    { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: { $subtract: ['$amount', '$amountRefunded'] } } } },
  ]);
  return { count: sum?.count ?? 0, amount: sum?.amount ?? 0 };
}

export function exportDetails(query: unknown) {
  const { q, status = null, due = null, from = null, to = null } = validate(transactionsInput, query);
  return { searched: q !== '', status, due, from, to };
}

export const TRANSACTION_HEAD = ['Payment', 'Order', 'Date (India)', 'Amount', 'Refunded', 'Status', 'Refund due', 'Refund'];

const BATCH = 500;

async function* transactionCells(payments: readonly Payment[]): AsyncGenerator<Cell[]> {
  for (const t of await rowsOf(payments)) {
    const date = dayOf(new Date(t.createdAt));
    yield [t.id, t.order, date, rupees(t.amount), rupees(t.amountRefunded), t.status, t.refundDue, t.refund?.status ?? null];
  }
}

export async function* transactionRows(query: unknown): AsyncGenerator<Cell[]> {
  const filter = await filterOf(validate(transactionsInput, query));
  const cursor = PaymentModel.find(filter).sort(newest).lean().cursor({ batchSize: BATCH });
  let batch: Payment[] = [];
  for await (const payment of cursor) {
    batch.push(payment);
    if (batch.length < BATCH) continue;
    yield* transactionCells(batch);
    batch = [];
  }
  yield* transactionCells(batch);
}
