import { createHash, randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { type ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { CartModel } from '../cart/cart.model.js';
import { choicesOf, priced } from '../cart/cart.service.js';
import { objectId } from '../catalogue/fields.js';
import { ProductModel } from '../catalogue/product.model.js';
import { checkCoupon, commitCoupon, reserveCoupon } from '../coupons/coupon.service.js';
import { AddressModel } from '../customers/address.js';
import { changeCustomerData } from '../customers/change.js';
import type { Customer } from '../customers/customer.model.js';
import { GatewayError, type GatewayOrder, type PaymentGateway } from '../payments/gateway.js';
import type { Fulfilment } from '../pricing/rules.js';
import { countHit, enforce, HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { serviceCities } from '../settings/settings.js';
import { activeMethod, activeMethods } from '../shipping/shipping.js';
import { StoreModel } from '../stores/store.model.js';
import { recordConversion } from '../tracking/tracking.service.js';
import { getWallet } from '../wallet/wallet.service.js';
import { commitWallet, reserveWallet } from '../wallet/wallet.checkout.js';
import { heldBy } from './held.js';
import { type Order, OrderModel } from './order.model.js';
import { emptyCart } from './settle.js';
import { countSales, endReservation, entry, queueEmail, takeStock } from './stock.js';

/** How long stock and coupon are held for an unpaid order. */
export const HOLD_MS = 30 * MINUTE;
/** With less time left nobody starts paying. */
const LAST_START_MS = 2 * MINUTE;
/** The provider takes nothing smaller: one rupee. */
const MIN_TOTAL = 100;
/** Longer than the provider may take to answer. */
const START_LEASE_MS = 30_000;

export async function checkoutOptions(config: Config, gateway: PaymentGateway, canLocate: boolean) {
  return {
    methods: await activeMethods(),
    serviceCities: await serviceCities(),
    paymentAvailable: gateway.kind !== 'none',
    canLocate,
    currency: config.store.currency,
  };
}

const fulfilmentInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delivery'), methodId: objectId }),
  z.object({ type: z.literal('rapido') }),
]);
const quoteInput = z.object({ addressId: objectId, fulfilment: fulfilmentInput });
const placeInput = quoteInput.extend({
  key: z.uuid(),
  quote: z.string().regex(/^[0-9a-f]{64}$/),
  paymentMethod: z.enum(['online', 'cod']).default('online'),
  ref: z.string().trim().min(1).max(64).optional(),
});

async function chooseFulfilment(
  input: z.infer<typeof fulfilmentInput>,
  session: ClientSession | null,
): Promise<{ rule: Fulfilment; delivery: Order['fulfilment'] }> {
  if (input.type === 'delivery') {
    const method = await activeMethod(input.methodId, session);
    if (!method) throw new AppError(409, 'METHOD_UNAVAILABLE', 'This delivery option is no longer available');
    return { rule: { type: 'delivery', methodCost: method.cost }, delivery: { type: 'delivery', name: method.name, time: method.time } };
  }
  // Delivery By Rapido is offered everywhere (no city restriction).
  return { rule: { type: 'rapido' }, delivery: { type: 'rapido', name: 'Delivery By Rapido', time: '' } };
}

/** What an order would be at this moment. Reads only. */
async function prepare(customer: Customer, input: z.infer<typeof quoteInput>, session: ClientSession | null) {
  const found = await AddressModel.findOne({ _id: input.addressId, customer: customer._id }).session(session).lean();
  if (!found) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'The address does not exist');
  const address = {
    recipient: found.recipient, phone: found.phone, address: found.address, city: found.city, state: found.state, pin: found.pin,
  };
  const { rule, delivery } = await chooseFulfilment(input.fulfilment, session);
  const cart = await CartModel.findById(customer._id).session(session).lean();
  const code = cart?.coupon ?? null;
  const inSession = session ? { session } : {};
  const held = await heldBy(customer._id, session);
  const wallet = await getWallet(customer._id);
  const { lines, quantity, summary, coupon } = await priced(
    choicesOf(cart?.lines ?? []),
    code,
    (subtotal) => checkCoupon({ code: code ?? '', subtotal, buyer: customer, ...inSession }),
    { fulfilment: rule, held, member: true, wallet: { balance: wallet.balance, use: cart?.useWallet ?? false }, ...inSession },
  );
  const applied = coupon && !coupon.problem ? coupon.code : null;
  const agreed = [
    lines.map((l) => [l.variantId, l.quantity, l.counted, l.item?.name, l.item?.price, l.addOns, l.lineTotal]),
    summary, applied, delivery, address,
  ];
  const id = createHash('sha256').update(JSON.stringify(agreed)).digest('hex');
  return { id, lines, quantity, summary: { ...summary, shipping: summary.shipping ?? 0 }, coupon, applied, delivery, address };
}

export async function quote(customer: Customer, input: unknown) {
  const { id, lines, quantity, summary, coupon, delivery } = await prepare(customer, validate(quoteInput, input), null);
  return { id, lines, quantity, summary, coupon, delivery };
}

/** 60 random bits, without letters that are easily confused. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function orderNumber(): string {
  const characters = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return characters.replace(/(.{4})(?=.)/g, '$1-');
}

const canStart = (order: Order) => order.stock === 'reserved' && order.expiresAt.getTime() - Date.now() > LAST_START_MS;
const cartChanged = () => new AppError(409, 'CART_CHANGED', 'Some products are not available. Please check your bag');
export const paymentUnavailable = () => new AppError(503, 'PAYMENT_UNAVAILABLE', 'Payment is unavailable at the moment');
const busy = () => new AppError(503, 'PAYMENT_BUSY', 'The payment could not be started. Please try again');

/**
 * Creates the order, or finds the one this checkout already created, and prepares its payment. Safe to repeat.
 * What is ordered comes from the customer's cart on the server; the quote only proves which total was agreed to.
 */
const MAX_ACTIVE_COD_ORDERS = 3;

export async function placeOrder(
  config: Config,
  gateway: PaymentGateway,
  customer: Customer,
  input: unknown,
  client = '',
) {
  const data = validate(placeInput, input);
  if (data.paymentMethod === 'online' && gateway.kind === 'none') throw paymentUnavailable();
  const known = await OrderModel.findOne({ customer: customer._id, key: data.key }).lean();
  if (known) {
    if (known.paymentMethod === 'cod') return { number: known.number, paymentStatus: known.paymentStatus, payment: null };
    return startPayment(gateway, known);
  }
  // Every order holds stock, so they cannot be made without end.
  if (!(await countHit({ key: `orders:${customer._id.toHexString()}`, max: 30, windowMs: HOUR }))) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later');
  }
  if (data.paymentMethod === 'cod') {
    await enforce(
      { key: `cod-orders:${customer._id.toHexString()}`, max: 3, windowMs: HOUR },
      ...(client ? [{ key: `cod-orders-ip:${client}`, max: 5, windowMs: HOUR }] : []),
    );
  }

  const order = await changeCustomerData(customer._id, async (session): Promise<Order> => {
    const repeated = await OrderModel.findOne({ customer: customer._id, key: data.key }).session(session).lean();
    if (repeated) return repeated;
    const now = await prepare(customer, data, session);
    if (now.lines.length === 0) throw new AppError(409, 'CART_EMPTY', 'Your bag is empty');
    if (now.id !== data.quote) throw new AppError(409, 'QUOTE_CHANGED', 'Something changed. Please check your order again');
    if (now.lines.some((l) => l.problem !== null)) throw cartChanged();
    if (data.paymentMethod === 'online' && now.summary.total < MIN_TOTAL) {
      throw new AppError(409, 'TOTAL_TOO_SMALL', 'The total is too small to be paid online');
    }
    if (data.paymentMethod === 'cod') {
      const activeCod = await OrderModel.countDocuments({
        customer: customer._id,
        paymentMethod: 'cod',
        paymentStatus: 'pending',
        status: { $in: ['new', 'packed', 'shipped', 'out-for-delivery'] },
      }).session(session);
      if (activeCod >= MAX_ACTIVE_COD_ORDERS) {
        throw new AppError(
          409,
          'COD_LIMIT_REACHED',
          `You already have ${MAX_ACTIVE_COD_ORDERS} active Cash on Delivery orders awaiting delivery. Please pay online or wait for delivery.`,
        );
      }
    }

    const open = await OrderModel.find({ customer: customer._id, stock: 'reserved' }).session(session).lean();
    if (data.paymentMethod === 'online') {
      // The same order again, from another tab or after reloading: the same payment goes on.
      const same = open.find((o) => o.quote === now.id && canStart(o));
      if (same) return same;
    }
    const _id = new Types.ObjectId();
    for (const old of open) await endReservation(session, old, 'replaced', _id);

    const productIds = now.lines.flatMap(({ item }) => (item ? [new Types.ObjectId(item.productId)] : []));
    const prodStoreDocs = await ProductModel.find({ _id: { $in: productIds } }, '_id store').session(session).lean();
    const storeIdByProd = new Map(prodStoreDocs.map((p) => [p._id.toHexString(), p.store ?? null]));
    const distinctStoreIds = [...new Set(prodStoreDocs.map((p) => p.store?.toHexString()).filter((s): s is string => Boolean(s)))].map(
      (s) => new Types.ObjectId(s),
    );
    const storeCommDocs =
      distinctStoreIds.length > 0
        ? await StoreModel.find({ _id: { $in: distinctStoreIds } }, '_id commissionBps').session(session).lean()
        : [];
    const commByStore = new Map(storeCommDocs.map((s) => [s._id.toHexString(), s.commissionBps ?? 0]));

    const lines: Order['lines'] = now.lines.flatMap(({ variantId, quantity, addOns, lineTotal, item }) => {
      if (!item) return [];
      const lineStore = storeIdByProd.get(item.productId) ?? null;
      const lineComm = lineStore ? (commByStore.get(lineStore.toHexString()) ?? 0) : 0;
      return [{
        product: new Types.ObjectId(item.productId),
        variant: new Types.ObjectId(variantId),
        store: lineStore,
        commissionBps: lineComm,
        name: item.name, slug: item.slug, sku: item.sku, colour: item.colour, size: item.size, image: item.image,
        price: item.price, mrp: item.mrp, addOns: item.addOns.filter((a) => addOns.includes(a.id)), quantity, lineTotal,
      }];
    });
    const vendorFulfilments = distinctStoreIds.map((store) => ({
      store,
      status: 'new' as const,
      tracking: '',
      updatedAt: new Date(),
    }));
    if (!(await takeStock(session, lines))) throw cartChanged();
    if (now.applied) {
      await reserveCoupon(session, { order: _id, code: now.applied, subtotal: now.summary.subtotal, buyer: customer });
    }
    if ((now.summary.walletApplied ?? 0) > 0) {
      await reserveWallet(session, { order: _id, customer: customer._id, amount: now.summary.walletApplied ?? 0 });
    }
    const isCod = data.paymentMethod === 'cod';
    const [created] = await OrderModel.create(
      [{
        _id, number: orderNumber(), customer: customer._id, key: data.key, quote: now.id, lines, quantity: now.quantity,
        summary: now.summary, currency: config.store.currency, coupon: now.applied, fulfilment: now.delivery, address: now.address,
        contact: { name: customer.name, phone: customer.phone, email: customer.email },
        paymentMethod: data.paymentMethod,
        status: isCod ? 'new' : null,
        paymentStatus: 'pending',
        stock: isCod ? 'sold' : 'reserved',
        placedAt: isCod ? new Date() : null,
        expiresAt: new Date(Date.now() + HOLD_MS),
        trackingRef: data.ref ?? null,
        vendorFulfilments,
        history: [entry(isCod ? 'new' : null, 'pending')],
      }],
      { session },
    );
    if (!created) throw new Error('The order was not created');
    const saved = created.toObject();
    if (isCod) {
      if (now.applied) await commitCoupon(session, _id);
      if ((now.summary.walletApplied ?? 0) > 0) await commitWallet(session, _id);
      await countSales(session, lines, 1);
      await emptyCart(session, saved);
      await queueEmail(session, _id, 'placed');
    }
    return saved;
  });
  if (data.ref) {
    await recordConversion(data.ref, order._id, order.number, order.summary.total);
  }
  if (order.paymentMethod === 'cod') {
    return { number: order.number, paymentStatus: order.paymentStatus, payment: null };
  }
  return startPayment(gateway, order);
}

async function gatewayOrderFor(gateway: PaymentGateway, order: Order): Promise<GatewayOrder> {
  // An earlier try may have reached the provider without its answer reaching us.
  const earlier = order.starts > 1 ? await gateway.findOrder(order.number) : null;
  if (earlier) return earlier;
  try {
    return await gateway.createOrder({ amount: order.summary.total, currency: order.currency, receipt: order.number });
  } catch (error) {
    if (!(error instanceof GatewayError && error.kind === 'duplicate')) throw error;
    const found = await gateway.findOrder(order.number);
    if (!found) throw error;
    return found;
  }
}

/** Gets the provider's order once, whoever asks and however often. The browser hears of it only after it was saved. */
async function startPayment(gateway: PaymentGateway, order: Order) {
  let current: Order | null = order;
  for (let attempt = 0; attempt < 24; attempt++) {
    if (current && current.paymentStatus !== 'pending' && current.closed === null) return paymentView(gateway, current);
    if (!current || !canStart(current)) {
      throw new AppError(409, 'ORDER_EXPIRED', 'This order has expired. Please start again from your bag');
    }
    if (current.gatewayOrder) return paymentView(gateway, current);
    const now = new Date();
    const claimed: Order | null = await OrderModel.findOneAndUpdate(
      { _id: order._id, gatewayOrder: null, paymentStatus: 'pending', startLease: { $lte: now } },
      { $set: { startLease: new Date(now.getTime() + START_LEASE_MS) }, $inc: { starts: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (claimed) await askForGatewayOrder(gateway, claimed);
    else await delay(250);
    current = await OrderModel.findById(order._id).lean();
  }
  throw busy();
}

async function askForGatewayOrder(gateway: PaymentGateway, order: Order): Promise<void> {
  try {
    const made = await gatewayOrderFor(gateway, order);
    if (made.amount !== order.summary.total || made.currency !== order.currency) throw new GatewayError('refused', 'ORDER_MISMATCH');
    await OrderModel.updateOne(
      { _id: order._id, gatewayOrder: null },
      { $set: { gatewayOrder: made.id, nextCheckAt: new Date(Date.now() + 2 * MINUTE) } },
    );
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    // The next try looks for what this one may have left behind.
    await OrderModel.updateOne({ _id: order._id }, { $set: { startLease: new Date(0) } });
    throw error.kind === 'uncertain' ? busy() : paymentUnavailable();
  }
}

/** Continues paying an order that is still held. */
export async function retryPayment(gateway: PaymentGateway, customer: Types.ObjectId, number: string) {
  const order = await OrderModel.findOne({ number, customer }).lean();
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'The order does not exist');
  if (gateway.kind === 'none') throw paymentUnavailable();
  return startPayment(gateway, order);
}

/** What the provider's window in the browser needs, and nothing secret. */
function paymentView(gateway: PaymentGateway, order: Order) {
  return {
    number: order.number,
    paymentStatus: order.paymentStatus,
    payment:
      order.paymentStatus === 'pending'
        ? {
            provider: gateway.kind,
            keyId: gateway.keyId,
            orderId: order.gatewayOrder,
            amount: order.summary.total,
            currency: order.currency,
            /** The window closes before the hold ends. */
            seconds: Math.floor((order.expiresAt.getTime() - Date.now()) / 1000) - 30,
            prefill: { name: order.contact.name, email: order.contact.email, contact: order.contact.phone },
          }
        : null,
  };
}
