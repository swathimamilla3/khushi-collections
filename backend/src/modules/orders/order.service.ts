import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { text } from '../../validation/text.js';
import { AdminModel } from '../admins/admin.js';
import { audit } from '../audit/audit.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { GatewayError, type PaymentGateway } from '../payments/gateway.js';
import { PaymentModel, RefundModel } from '../payments/payment.model.js';
import { phoneNumber } from '../phone/phone.js';
import { countHit, enforce, HOUR } from '../rate-limit/rate-limit.js';
import { type Order, OrderModel, type Status, STATUSES } from './order.model.js';
import { refundView } from './refunds.js';
import { applyPayment, checkOrder } from './settle.js';
import { countSales, endReservation, entry, giveStockBack, queueEmail } from './stock.js';

const missing = () => new AppError(404, 'ORDER_NOT_FOUND', 'The order does not exist');

async function ownOrder(customer: Types.ObjectId, number: string): Promise<Order> {
  const order = await OrderModel.findOne({ number, customer }).lean();
  if (!order) throw missing();
  return order;
}

const historyOf = (order: Order) =>
  order.history.map(({ at, status, payment }) => ({ at: at.toISOString(), status, payment }));

const lineView = (l: Order['lines'][number]) => ({
  name: l.name, slug: l.slug, sku: l.sku, colour: l.colour, size: l.size, image: l.image, price: l.price, mrp: l.mrp,
  addOns: l.addOns, quantity: l.quantity, lineTotal: l.lineTotal,
});

function orderView(order: Order) {
  return {
    number: order.number,
    createdAt: order.createdAt.toISOString(),
    placedAt: order.placedAt?.toISOString() ?? null,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    closed: order.closed,
    canPay: order.paymentStatus === 'pending' && order.expiresAt.getTime() > Date.now(),
    lines: order.lines.map(lineView),
    quantity: order.quantity,
    summary: order.summary,
    currency: order.currency,
    coupon: order.coupon,
    fulfilment: order.fulfilment,
    address: order.address,
    contact: order.contact,
    tracking: order.tracking,
    history: historyOf(order),
  };
}

const PAGE = 20;

export async function listOrders(customer: Types.ObjectId, query: unknown) {
  const { page } = validate(z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) }), query);
  // Attempts that were never paid and replaced by another one are noise.
  const filter = { customer, $or: [{ closed: null }, { closed: { $ne: 'replaced' as const } }, { charge: { $ne: null } }] };
  const total = await OrderModel.countDocuments(filter);
  const orders = await OrderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean();
  return {
    items: orders.map((o) => ({
      number: o.number, createdAt: o.createdAt.toISOString(), status: o.status, paymentStatus: o.paymentStatus,
      quantity: o.quantity, total: o.summary.total, currency: o.currency,
      lines: o.lines.slice(0, 3).map(({ name, image }) => ({ name, image })),
    })),
    page,
    pageCount: Math.ceil(total / PAGE),
  };
}

export const readOrder = async (customer: Types.ObjectId, number: string) => orderView(await ownOrder(customer, number));

const proof = z.object({
  paymentId: z.string().regex(/^[A-Za-z]+_[A-Za-z0-9]{1,64}$/),
  signature: z.string().max(256),
});

/**
 * The browser came back from the provider. Its signature only says which payment to look at: whether it was paid is read
 * from the provider. When the provider cannot be reached the order stays pending and the jobs find the payment.
 */
export async function confirmOrder(gateway: PaymentGateway, customer: Types.ObjectId, number: string, input: unknown) {
  const { paymentId, signature } = validate(proof, input);
  const order = await ownOrder(customer, number);
  if (!order.gatewayOrder || !gateway.isCheckoutSignature(order.gatewayOrder, paymentId, signature)) {
    throw new AppError(400, 'PAYMENT_NOT_VERIFIED', 'The payment could not be verified');
  }
  try {
    const payment = await gateway.fetchPayment(paymentId);
    if (payment.orderId !== order.gatewayOrder) throw new AppError(400, 'PAYMENT_NOT_VERIFIED', 'The payment could not be verified');
    await applyPayment(gateway, payment);
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    await OrderModel.updateOne({ _id: order._id }, { $set: { nextCheckAt: new Date() } });
  }
  return readOrder(customer, number);
}

/** The page is still waiting: asks the provider, but not at every request. */
export async function refreshOrder(gateway: PaymentGateway, customer: Types.ObjectId, number: string) {
  const order = await ownOrder(customer, number);
  const open = order.paymentStatus === 'pending' || (order.paymentStatus === 'failed' && order.charge === null);
  if (open && (await countHit({ key: `order-check:${order.number}`, max: 1, windowMs: 5_000 }))) {
    try {
      await checkOrder(gateway, order);
    } catch (error) {
      if (!(error instanceof GatewayError)) throw error;
    }
  }
  return readOrder(customer, number);
}

const trackInput = z.object({
  number: z.string().trim().toUpperCase().max(20).transform((n) => n.replace(/[\s-]/g, '')).pipe(z.string().regex(/^[0-9A-Z]{12}$/, 'is not an order number'))
    .transform((n) => n.replace(/(.{4})(?=.)/g, '$1-')),
  phone: phoneNumber,
});

/** For anybody who has both the number and a phone of the order. Wrong and unknown look the same. */
export async function trackOrder(input: unknown, guesser: string) {
  const { number, phone } = validate(trackInput, input);
  await enforce(
    { key: `track-ip:${guesser}`, max: 20, windowMs: HOUR },
    { key: `track-order:${number}`, max: 20, windowMs: HOUR },
  );
  const order = await OrderModel.findOne({ number, placedAt: { $ne: null } }).lean();
  if (!order || (order.address.phone !== phone && order.contact.phone !== phone)) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'No order was found with this number and phone');
  }
  return {
    number: order.number,
    placedAt: order.placedAt?.toISOString() ?? null,
    status: order.status,
    fulfilment: { type: order.fulfilment.type, name: order.fulfilment.name },
    tracking: order.tracking,
    history: historyOf(order).flatMap(({ at, status }, n, all) =>
      status && status !== all[n - 1]?.status ? [{ at, status }] : [],
    ),
  };
}

// --- Administrators ---

/** Paid orders and pending COD orders may advance; failed/refunded orders can only be cancelled. */
const nextOf = (order: Pick<Order, 'status' | 'fulfilment' | 'paymentStatus' | 'paymentMethod'>): Status[] =>
  order.paymentStatus === 'paid' || (order.paymentMethod === 'cod' && order.paymentStatus === 'pending')
    ? following(order)
    : following(order).filter((s) => s === 'cancelled');

/** What may follow each status. */
function following(order: Pick<Order, 'status' | 'fulfilment'>): Status[] {
  switch (order.status) {
    case 'new':
      return ['packed', 'cancelled'];
    case 'packed':
      // Rapido brings it directly.
      return order.fulfilment.type === 'rapido' ? ['out-for-delivery', 'cancelled'] : ['shipped', 'cancelled'];
    case 'shipped':
      return ['out-for-delivery', 'delivered', 'cancelled'];
    case 'out-for-delivery':
      return ['delivered', 'cancelled'];
    default:
      return [];
  }
}

/** Changes with everything an administrator would want to know before acting. */
const versionOf = (order: Pick<Order, 'history' | 'revision'>) => `${order.history.length}.${order.revision}`;

const statusInput = z.object({
  status: z.enum(STATUSES),
  tracking: text(80).optional(),
  /** Of the order as it was shown. */
  version: z.string().max(40),
});

/** Safe to repeat: asking for what already is changes nothing. Anything else needs the version that was shown. */
export async function changeStatus(number: string, input: unknown, admin: Types.ObjectId) {
  const { status, tracking, version } = validate(statusInput, input);
  await mongoose.connection.transaction(async (session) => {
    const order = await OrderModel.findOne({ number }).session(session).lean();
    if (!order?.placedAt) throw missing();
    const retrack = tracking !== undefined && tracking !== order.tracking;
    const set = retrack ? { tracking } : {};
    if (order.status === status && !retrack) return;
    if (version !== versionOf(order)) {
      throw new AppError(409, 'ORDER_CHANGED', 'This order changed meanwhile. Please check it and try again');
    }
    if (retrack) await audit(session, admin, 'order.tracking', number);
    if (order.status === status) {
      await OrderModel.updateOne({ _id: order._id }, { $set: set, $inc: { revision: 1 } }, { session });
      return;
    }
    if (!nextOf(order).includes(status)) {
      if (following(order).includes(status)) {
        throw new AppError(409, 'NOT_PAID', 'The money of this order was or is being returned. It can only be cancelled');
      }
      throw new AppError(409, 'STATUS_NOT_ALLOWED', `An order cannot go from ${order.status ?? 'unpaid'} to ${status}`);
    }
    const cancelled = status === 'cancelled';
    const payment = cancelled && order.paymentStatus === 'paid' ? 'refund-pending' : order.paymentStatus;
    await OrderModel.updateOne(
      { _id: order._id },
      { $set: { ...set, status, paymentStatus: payment }, $inc: { revision: 1 }, $push: { history: entry(status, payment, admin) } },
      { session },
    );
    await audit(session, admin, 'order.status', number, { from: order.status, to: status });
    if (cancelled) await undo(session, order);
    if (status === 'delivered' || cancelled) await forgetPerson(session, order);
    await queueEmail(session, order._id, status === 'new' ? 'placed' : status);
  });
  return adminOrder(number);
}

async function undo(session: ClientSession, order: Order): Promise<void> {
  if (order.status === 'new' || order.status === 'packed') {
    // Later it is on its way, and somebody must look at what comes back.
    await giveStockBack(session, order.lines);
    await OrderModel.updateOne({ _id: order._id }, { $set: { stock: 'released' } }, { session });
  }
  await countSales(session, order.lines, -1);
  // Unless it was already refunded or is about to be, its money is due.
  if (order.paymentStatus !== 'paid' || !order.charge) return;
  await PaymentModel.updateOne({ _id: order.charge }, { $set: { refundDue: 'cancelled' } }, { session });
}

const codPaidInput = z.object({ version: z.string().max(40) });

/** Records that a cash-on-delivery order's money has been collected. Safe to repeat. */
export async function markCodPaid(number: string, input: unknown, admin: Types.ObjectId) {
  const { version } = validate(codPaidInput, input);
  await mongoose.connection.transaction(async (session) => {
    const order = await OrderModel.findOne({ number }).session(session).lean();
    if (!order?.placedAt) throw missing();
    if (order.paymentMethod !== 'cod') {
      throw new AppError(409, 'NOT_COD', 'Only a cash-on-delivery order can be marked paid here');
    }
    if (order.status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'A cancelled order cannot be marked paid');
    }
    if (order.paymentStatus === 'paid') return;
    if (order.paymentStatus !== 'pending') {
      throw new AppError(409, 'NOT_PENDING', 'This order is not awaiting a cash payment');
    }
    if (version !== versionOf(order)) {
      throw new AppError(409, 'ORDER_CHANGED', 'This order changed meanwhile. Please check it and try again');
    }
    await OrderModel.updateOne(
      { _id: order._id },
      { $set: { paymentStatus: 'paid' }, $inc: { revision: 1 }, $push: { history: entry(order.status, 'paid', admin) } },
      { session },
    );
    await audit(session, admin, 'order.status', number, { from: 'cod-pending', to: 'cod-paid' });
  });
  return adminOrder(number);
}

export async function adminOrder(number: string) {
  const order = await OrderModel.findOne({ number }).lean();
  if (!order) throw missing();
  const payments = await PaymentModel.find({ order: order._id }).sort({ createdAt: 1 }).lean();
  const refunds = await RefundModel.find({ _id: { $in: payments.map((p) => p._id) } }).lean();
  const ids = order.history.flatMap((h) => (h.by ? [h.by] : []));
  const people = await AdminModel.find({ _id: { $in: ids } }, 'name').lean();
  return {
    ...orderView(order),
    version: versionOf(order),
    customer: order.customer?.toHexString() ?? null,
    history: order.history.map(({ at, status, payment, by }) => ({
      at: at.toISOString(), status, payment, by: by ? (people.find((p) => p._id.equals(by))?.name ?? '') : null,
    })),
    next: order.placedAt ? nextOf(order) : [],
    payments: payments.map((p) => ({
      id: p._id, amount: p.amount, currency: p.currency, status: p.status, amountRefunded: p.amountRefunded, refundDue: p.refundDue,
      isCharge: p._id === order.charge,
      refund: refundView(refunds.find((r) => r._id === p._id) ?? null),
    })),
  };
}

/** Money that must go back, oldest first: flagged and not yet asked for, or refused by the provider. */
export async function refundsDue() {
  const failed = await RefundModel.find({ status: 'failed' }).limit(200).lean();
  const payments = await PaymentModel.find({ $or: [{ refundDue: { $ne: null } }, { _id: { $in: failed.map((r) => r._id) } }] })
    .sort({ createdAt: 1 })
    .limit(200)
    .lean();
  const orders = await OrderModel.find({ _id: { $in: payments.map((p) => p.order) } }, 'number').lean();
  return payments.map((p) => ({
    payment: p._id,
    order: orders.find((o) => p.order?.equals(o._id))?.number ?? null,
    amount: p.amount - p.amountRefunded,
    currency: p.currency,
    status: p.status,
    reason: p.refundDue,
    refund: refundView(failed.find((r) => r._id === p._id) ?? null),
  }));
}

// --- Account deletion ---

const NOBODY = { name: '', phone: '', email: '' };

/** Keeps what the law asks for: what was sold, when, for how much and to which state. */
async function forgetPerson(session: ClientSession, order: Pick<Order, '_id' | 'customer' | 'address'>): Promise<void> {
  if (order.customer) return;
  const address = { recipient: '', phone: '', address: '', city: '', state: order.address.state, pin: '' };
  await OrderModel.updateOne({ _id: order._id }, { $set: { contact: NOBODY, address } }, { session });
}

onCustomerDeletion(async ({ _id }, session) => {
  const orders = await OrderModel.find({ customer: _id }).session(session).lean();
  for (const order of orders) {
    await endReservation(session, order, 'account-deleted');
    // A paid order that is still on its way needs its address until it arrives; then it is forgotten too.
    const underway = order.placedAt !== null && order.status !== 'delivered' && order.status !== 'cancelled';
    await OrderModel.updateOne(
      { _id: order._id },
      {
        $set: {
          customer: null,
          ...(underway ? { 'contact.name': '', 'contact.email': '' } : {}),
          ...(order.charge === null ? { closed: 'account-deleted' } : {}),
        },
      },
      { session },
    );
    if (!underway) await forgetPerson(session, { ...order, customer: null });
  }
});
