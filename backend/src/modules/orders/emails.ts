import type { Config } from '../../config/config.js';
import type { Email, Mailer } from '../email/mailer.js';
import { MINUTE } from '../rate-limit/rate-limit.js';
import { type EmailKind, type Order, OrderEmailModel, OrderModel } from './order.model.js';

const MAX_ATTEMPTS = 8;
const LEASE_MS = 2 * MINUTE;

const TEXTS: Record<EmailKind, { subject: string; line: string }> = {
  placed: { subject: 'We received your order', line: 'Thank you. Your payment arrived and your order is confirmed.' },
  packed: { subject: 'Your order is packed', line: 'Your order is packed.' },
  shipped: { subject: 'Your order was shipped', line: 'Your order is on its way.' },
  'out-for-delivery': { subject: 'Your order is out for delivery', line: 'Your order is out for delivery.' },
  delivered: { subject: 'Your order was delivered', line: 'Your order was delivered.' },
  cancelled: { subject: 'Your order was cancelled', line: 'Your order was cancelled. What you paid will be returned.' },
  'refund-due': {
    subject: 'Your order could not be completed',
    line: 'Your payment arrived, but the order could not be completed. The money will be returned.',
  },
  refunded: { subject: 'Your money was returned', line: 'The payment of your order was returned. Your bank may need some days to show it.' },
};

function money(order: Order): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: order.currency }).format(order.summary.total / 100);
}

export function orderEmail(config: Config, order: Order, kind: EmailKind): Email {
  const { subject, line } = TEXTS[kind];
  const track = kind === 'shipped' || kind === 'out-for-delivery' ? order.tracking : '';
  const rows = [
    line,
    '',
    `Order: ${order.number}`,
    ...order.lines.map((l) => `${l.quantity} × ${[l.name, l.colour, l.size].filter(Boolean).join(', ')}`),
    `Total: ${money(order)}`,
    ...(track ? [`Tracking number: ${track}`] : []),
    '',
    new URL(`/account/orders/${order.number}`, config.publicUrl).href,
    '',
    config.store.name,
  ];
  return { to: order.contact.email, subject: `${subject} (${order.number})`, text: rows.join('\n') };
}

/** Sends one waiting email. Returns whether there was one. */
export async function sendNextEmail(config: Config, mailer: Mailer, now: Date): Promise<boolean> {
  const job = await OrderEmailModel.findOneAndUpdate(
    { state: 'waiting', nextAt: { $lte: now } },
    { $set: { nextAt: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
    { sort: { nextAt: 1 }, returnDocument: 'after' },
  ).lean();
  if (!job) return false;
  const order = await OrderModel.findById(job.order).lean();
  // No address was given, or the account was deleted since.
  if (order?.contact.email) {
    try {
      await mailer.send(orderEmail(config, order, job.kind));
    } catch {
      // The cause can quote the message. It is tried again later, ever more slowly.
      const wait = Math.min(2 ** job.attempts, 120) * MINUTE;
      await OrderEmailModel.updateOne(
        { _id: job._id },
        { $set: { state: job.attempts >= MAX_ATTEMPTS ? 'failed' : 'waiting', nextAt: new Date(now.getTime() + wait) } },
      );
      return true;
    }
  }
  await OrderEmailModel.updateOne({ _id: job._id }, { $set: { state: 'done' } });
  return true;
}
