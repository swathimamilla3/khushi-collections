import mongoose, { type ClientSession } from 'mongoose';
import { CartModel } from '../cart/cart.model.js';
import { commitCoupon, otherUses, recordUse } from '../coupons/coupon.service.js';
import { commitWallet, recordWalletSpend, returnWallet } from '../wallet/wallet.checkout.js';
import { CustomerModel } from '../customers/customer.model.js';
import { GatewayError, type GatewayPayment, type PaymentGateway } from '../payments/gateway.js';
import { type Payment, PaymentModel, type RefundReason, RefundModel } from '../payments/payment.model.js';
import { type Order, OrderModel } from './order.model.js';
import { countSales, endReservation, entry, queueEmail, takeStock } from './stock.js';

const RANK: Record<Payment['status'], number> = { created: 0, failed: 1, authorized: 2, captured: 3, refunded: 4 };

const matches = (order: Order, p: GatewayPayment) =>
  p.orderId === order.gatewayOrder && p.amount === order.summary.total && p.currency === order.currency;

/**
 * Brings the store in line with one payment, as just read from the provider. Every way a payment becomes known ends
 * here: the browser's return, webhooks and the jobs, in any order and any number of times.
 */
export async function applyPayment(gateway: PaymentGateway, read: GatewayPayment): Promise<void> {
  let payment = read;
  if (payment.status === 'authorized' && payment.orderId) {
    const order = await OrderModel.findOne({ gatewayOrder: payment.orderId }).lean();
    // Money for an unpaid order is collected, also late: what happens with it is decided below.
    if (order && matches(order, payment) && order.charge === null && order.closed !== 'account-deleted') {
      payment = await collect(gateway, payment);
    }
  }
  await mongoose.connection.transaction((session) => settle(session, payment));
}

async function collect(gateway: PaymentGateway, payment: GatewayPayment): Promise<GatewayPayment> {
  try {
    return await gateway.capture(payment.id, payment.amount, payment.currency);
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    // Perhaps it was captured at the same time, or the answer was lost. The payment itself says so.
    const now = await gateway.fetchPayment(payment.id);
    if (now.status === 'authorized') throw error;
    return now;
  }
}

async function settle(session: ClientSession, p: GatewayPayment): Promise<void> {
  const order = p.orderId ? await OrderModel.findOne({ gatewayOrder: p.orderId }).session(session).lean() : null;
  const before = await PaymentModel.findById(p.id).session(session).lean();
  // Reads can arrive out of order; a payment never goes back.
  const status = before && RANK[before.status] > RANK[p.status] ? before.status : p.status;
  const known = before?.amountRefunded ?? 0;
  const amountRefunded = Math.max(known, p.amountRefunded);
  const returned = { amount: amountRefunded - known, at: new Date(), ofSale: order?.charge === p.id && order.placedAt !== null };
  await PaymentModel.updateOne(
    { _id: p.id },
    {
      $set: { status, amountRefunded },
      ...(returned.amount > 0 ? { $push: { refunds: returned } } : {}),
      $setOnInsert: { order: order?._id ?? null, gatewayOrder: p.orderId, amount: p.amount, currency: p.currency },
    },
    { upsert: true, session },
  );
  if (status === 'refunded') return moneyReturned(session, p.id);
  if (before?.settled) return;

  if (status === 'authorized') {
    // Not collected, so the provider gives it back by itself. Shown until then.
    const reason = reasonAgainst(order, p);
    if (reason) await flag(session, p.id, reason, false);
    return;
  }
  if (status === 'failed' && order && order.charge === null && !order.payFailed) {
    await OrderModel.updateOne({ _id: order._id }, { $set: { payFailed: true } }, { session });
  }
  if (status !== 'captured') return;
  const reason = reasonAgainst(order, p) ?? (amountRefunded > 0 ? 'amount' : null);
  if (!order || (reason && reason !== 'account-deleted')) return flag(session, p.id, reason ?? 'unknown-order');
  await fulfil(session, order, p.id);
}

function reasonAgainst(order: Order | null, p: GatewayPayment): RefundReason | null {
  if (!order) return 'unknown-order';
  if (!matches(order, p)) return 'amount';
  if (order.charge !== null) return 'second';
  return order.closed === 'account-deleted' ? 'account-deleted' : null;
}

async function flag(session: ClientSession, payment: string, refundDue: RefundReason, settled = true): Promise<void> {
  await PaymentModel.updateOne({ _id: payment }, { $set: { refundDue, settled } }, { session });
}

/** Why a payment that came after the reservation ended buys nothing. Takes the stock when it still can. */
async function reasonAgainstLate(session: ClientSession, order: Order): Promise<RefundReason | null> {
  if (order.closed === 'account-deleted') return 'account-deleted';
  if (await replacementBought(session, order)) return 'replaced';
  // The discount of a welcome code is given once, also when two orders with it are paid late.
  if (order.coupon && order.customer && (await otherUses(session, order._id, order.coupon, order.customer)).welcomeUsed) {
    return 'coupon-used';
  }
  return (await takeStock(session, order.lines)) ? null : 'no-stock';
}

/** The replacement may itself have been replaced. */
async function replacementBought(session: ClientSession, order: Order): Promise<boolean> {
  const seen = new Set<string>();
  let next = order.replacedBy;
  while (next && !seen.has(next.toHexString())) {
    seen.add(next.toHexString());
    const replacement = await OrderModel.findById(next).session(session).lean();
    if (replacement?.placedAt) return true;
    next = replacement?.replacedBy ?? null;
  }
  return false;
}

/** The money for this order is here. */
async function fulfil(session: ClientSession, order: Order, payment: string): Promise<void> {
  const late = order.stock === 'released';
  const reason = late ? await reasonAgainstLate(session, order) : null;
  if (reason) {
    await flag(session, payment, reason);
    await OrderModel.updateOne(
      { _id: order._id },
      { $set: { charge: payment, paymentStatus: 'refund-pending' }, $push: { history: entry(null, 'refund-pending') } },
      { session },
    );
    await queueEmail(session, order._id, 'refund-due');
    return;
  }
  if (late) await reclaimCoupon(session, order);
  await OrderModel.updateOne(
    { _id: order._id },
    {
      $set: { charge: payment, paymentStatus: 'paid', status: 'new', stock: 'sold', placedAt: new Date(), closed: null },
      $push: { history: entry('new', 'paid') },
    },
    { session },
  );
  await PaymentModel.updateOne({ _id: payment }, { $set: { settled: true, refundDue: null } }, { session });
  if (order.coupon) await commitCoupon(session, order._id);
  const walletAmount = order.summary.walletApplied ?? 0;
  if (walletAmount > 0 && order.customer) {
    // Late: the reservation had ended and the coins were given back, so take them again.
    if (late) await recordWalletSpend(session, { order: order._id, customer: order.customer, amount: walletAmount });
    else await commitWallet(session, order._id);
  }
  await countSales(session, order.lines, 1);
  await emptyCart(session, order);
  await queueEmail(session, order._id, 'placed');
}

/**
 * The customer paid the agreed price, so it stands and its use counts. Where one customer cannot have two, a newer
 * unpaid order with the same code ends: this one was paid first.
 */
async function reclaimCoupon(session: ClientSession, order: Order): Promise<void> {
  if (!order.coupon || !order.customer) return;
  const { reservedBy } = await otherUses(session, order._id, order.coupon, order.customer);
  const newer = await OrderModel.find({ _id: { $in: reservedBy } }).session(session).lean();
  for (const other of newer) await endReservation(session, other, 'replaced', order._id);
  await recordUse(session, order._id, order.coupon, order.customer);
}

/** Only what was bought leaves the cart. Something may have been added in another tab while paying. */
export async function emptyCart(session: ClientSession, order: Order): Promise<void> {
  if (!order.customer) return;
  await CustomerModel.updateOne({ _id: order.customer }, { $inc: { revision: 1 } }, { session });
  const cart = await CartModel.findById(order.customer).session(session).lean();
  if (!cart) return;
  const bought = new Map(order.lines.map((l) => [l.variant.toHexString(), l.quantity]));
  const lines = cart.lines
    .map((l) => ({ ...l, quantity: l.quantity - (bought.get(l.variant.toHexString()) ?? 0) }))
    .filter((l) => l.quantity > 0);
  const coupon = cart.coupon === order.coupon ? null : cart.coupon;
  await CartModel.updateOne({ _id: order.customer }, { $set: { lines, coupon } }, { session });
}

/** All of it went back: by our refund, in the provider's dashboard or by itself. */
export async function moneyReturned(session: ClientSession, payment: string): Promise<void> {
  await PaymentModel.updateOne({ _id: payment }, { $set: { settled: true, refundDue: null } }, { session });
  await RefundModel.updateOne({ _id: payment }, { $set: { status: 'processed', error: null } }, { session });
  const order = await OrderModel.findOne({ charge: payment, paymentStatus: { $ne: 'refunded' } }).session(session).lean();
  if (!order) return;
  await OrderModel.updateOne(
    { _id: order._id },
    { $set: { paymentStatus: 'refunded' }, $push: { history: entry(order.status, 'refunded') } },
    { session },
  );
  await returnWallet(session, order._id);
  await queueEmail(session, order._id, 'refunded');
}

/** Asks the provider about every payment of one order. */
export async function checkOrder(gateway: PaymentGateway, order: Pick<Order, 'gatewayOrder'>): Promise<void> {
  if (!order.gatewayOrder) return;
  for (const payment of await gateway.fetchPayments(order.gatewayOrder)) await applyPayment(gateway, payment);
}
