import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { ProductModel } from '../catalogue/product.model.js';
import { CustomerModel } from '../customers/customer.model.js';
import { OrderModel } from '../orders/order.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { recentOrders } from './orders.js';
import { DAY, day, dayOf, endOf, startOf, TIME_ZONE } from './query.js';
import { refundsDueTotal } from './transactions.js';

const MAX_DAYS = 366;
const DEFAULT_DAYS = 30;
const input = z.object({ from: day.optional(), to: day.optional() });

const byDay = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: TIME_ZONE } });
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Days are India's. Sales count on the day the order was paid, refunds on the day the money was seen to go back, so the
 * revenue of a past day never changes and a day with more refunds than sales is negative. Only the money of orders
 * counts: payments that bought nothing are neither sales nor, when they are returned, refunds.
 */
export async function dashboard(config: Config, query: unknown, now = new Date()) {
  const asked = validate(input, query);
  const to = asked.to ?? dayOf(now);
  const from = asked.from ?? dayOf(new Date(endOf(to).getTime() - DEFAULT_DAYS * DAY));
  const [start, end] = [startOf(from), endOf(to)];
  const days = Math.round((end.getTime() - start.getTime()) / DAY);
  if (days < 1 || days > MAX_DAYS) throw new AppError(400, 'INVALID_RANGE', `Choose between 1 and ${MAX_DAYS} days`);
  const range = { $gte: start, $lt: end };
  // "Today" is always India's current day, independent of the chosen range.
  const today = dayOf(now);
  const todayRange = { $gte: startOf(today), $lt: endOf(today) };

  const [sales, refunds, top, products, totalProducts, todaySales, customers, newCustomers, recent, refundsDue] =
    await Promise.all([
    OrderModel.aggregate<{ _id: string; amount: number; orders: number; pieces: number }>([
      { $match: { placedAt: range } },
      { $group: { _id: byDay('placedAt'), amount: { $sum: '$summary.total' }, orders: { $sum: 1 }, pieces: { $sum: '$quantity' } } },
    ]),
    PaymentModel.aggregate<{ _id: string; amount: number }>([
      { $match: { refunds: { $elemMatch: { at: range, ofSale: true } } } },
      { $unwind: '$refunds' },
      { $match: { 'refunds.at': range, 'refunds.ofSale': true } },
      { $group: { _id: byDay('refunds.at'), amount: { $sum: '$refunds.amount' } } },
    ]),
    OrderModel.aggregate<{ name: string; pieces: number; amount: number }>([
      { $match: { placedAt: range, status: { $ne: 'cancelled' } } },
      { $project: { placedAt: 1, 'lines.product': 1, 'lines.name': 1, 'lines.quantity': 1, 'lines.lineTotal': 1 } },
      { $unwind: '$lines' },
      {
        $group: {
          _id: '$lines.product',
          latest: { $max: { at: '$placedAt', name: '$lines.name' } },
          pieces: { $sum: '$lines.quantity' },
          amount: { $sum: '$lines.lineTotal' },
        },
      },
      { $sort: { pieces: -1, amount: -1, _id: 1 } },
      { $limit: 10 },
      { $project: { _id: 0, name: '$latest.name', pieces: 1, amount: 1 } },
    ]),
    ProductModel.countDocuments({ status: 'active' }),
    ProductModel.countDocuments({ status: { $ne: 'archived' } }),
    OrderModel.aggregate<{ amount: number; pieces: number; orders: number }>([
      { $match: { placedAt: todayRange } },
      { $group: { _id: null, amount: { $sum: '$summary.total' }, pieces: { $sum: '$quantity' }, orders: { $sum: 1 } } },
    ]),
    CustomerModel.estimatedDocumentCount(),
    CustomerModel.countDocuments({ createdAt: range }),
    recentOrders(),
    refundsDueTotal(),
  ]);

  const salesOf = new Map(sales.map((s) => [s._id, s]));
  const refundsOf = new Map(refunds.map((r) => [r._id, r.amount]));
  const volume = sum(sales.map((s) => s.amount));
  const refunded = sum(refunds.map((r) => r.amount));
  const todayTotals = todaySales[0] ?? { amount: 0, pieces: 0, orders: 0 };
  return {
    from,
    to,
    currency: config.store.currency,
    volume,
    refunded,
    revenue: volume - refunded,
    orders: sum(sales.map((s) => s.orders)),
    pieces: sum(sales.map((s) => s.pieces)),
    products,
    totalProducts,
    soldToday: todayTotals.amount,
    soldTodayPieces: todayTotals.pieces,
    soldTodayOrders: todayTotals.orders,
    customers,
    newCustomers,
    days: Array.from({ length: days }, (_, n) => {
      const date = dayOf(new Date(start.getTime() + n * DAY));
      const sold = salesOf.get(date);
      return { day: date, orders: sold?.orders ?? 0, revenue: (sold?.amount ?? 0) - (refundsOf.get(date) ?? 0) };
    }),
    topProducts: top,
    recentOrders: recent,
    refundsDue,
  };
}
