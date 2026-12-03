import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { AdminModel } from '../src/modules/admins/admin.js';
import { createSession } from '../src/modules/auth/session.js';
import { CartModel } from '../src/modules/cart/cart.model.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { CouponModel, CouponUseModel } from '../src/modules/coupons/coupon.model.js';
import { createCoupon } from '../src/modules/coupons/coupon.service.js';
import { addAddress, removeAddress } from '../src/modules/customers/address.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import { customerForPhone, deleteCustomer, updateProfile } from '../src/modules/customers/customer.service.js';
import type { Email, Mailer } from '../src/modules/email/mailer.js';
import { orderNumber } from '../src/modules/orders/checkout.service.js';
import { isProductInAnyOrder } from '../src/modules/orders/held.js';
import { runJobs } from '../src/modules/orders/jobs.js';
import { type Order, OrderEmailModel, OrderModel } from '../src/modules/orders/order.model.js';
import { applyPayment } from '../src/modules/orders/settle.js';
import { GatewayError, noGateway, type PaymentGateway } from '../src/modules/payments/gateway.js';
import { createMockGateway, type MockGateway } from '../src/modules/payments/mock.js';
import { PaymentModel, RefundModel, WebhookEventModel } from '../src/modules/payments/payment.model.js';
import { handleEvent } from '../src/modules/payments/webhook.js';
import { saveSettings } from '../src/modules/settings/settings.js';
import { createShippingMethod, ShippingMethodModel } from '../src/modules/shipping/shipping.js';
import { logger, testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('orders');

const MINUTE = 60_000;
const config = loadConfig({ NODE_ENV: 'test', RATE_LIMIT_MAX: '100000' });
let gateway: MockGateway;
let app: ReturnType<typeof testApp>;
let sent: Email[];
let mailer: Mailer;
let methodId: string;

const appWith = (g: PaymentGateway) => testApp({ RATE_LIMIT_MAX: '100000' }, { gateway: g, mailer });
const jobs = (minutes = 0, g: PaymentGateway = gateway) => runJobs({ config, gateway: g, mailer, logger }, new Date(Date.now() + minutes * MINUTE));

beforeEach(async () => {
  gateway = createMockGateway();
  sent = [];
  mailer = { available: true, send: (email) => Promise.resolve(void sent.push(email)) };
  app = appWith(gateway);
  methodId = (await createShippingMethod({ name: 'Standard', cost: 5_000, time: '5 days' }))._id.toHexString();
});

let count = 0;
async function product({ price = 100_000, stock = 10, addOns = [] as string[] } = {}) {
  count += 1;
  const created = await createProduct({
    name: `Product ${count}`, sku: `O-${count}`, price, mrp: price + 50_000, status: 'active', addOns, images: [{ url: `/p${count}.svg`, alt: '' }],
    variants: [{ sku: `O-${count}-1`, stock }],
  });
  const variant = await VariantModel.findOne({ product: created._id }).orFail().lean();
  return { id: created._id, variantId: variant._id.toHexString() };
}
const stockOf = async (variantId: string) => (await VariantModel.findById(variantId).orFail().lean()).stock;

interface Client {
  _id: Types.ObjectId;
  phone: string;
  addressId: string;
  cookie: string;
  call: (method: 'get' | 'post' | 'put' | 'delete', path: string, to?: typeof app) => request.Test;
}
async function customer(phone = '+919876543210', { city = 'Hyderabad', email = 'a@example.com' } = {}): Promise<Client> {
  const { _id } = await customerForPhone(phone);
  await updateProfile(_id, { name: 'Asha', email });
  const { id } = await addAddress(_id, { recipient: 'Ravi', phone: '9876500000', address: '1 Road', city, state: 'Telangana', pin: '500001' });
  const { token, session } = await createSession('customer', _id);
  const cookie = `session=${token}`;
  return {
    _id, phone, addressId: id, cookie,
    call: (method, path, to = app) =>
      request(to)[method](`/api/v1${path}`).set('Cookie', cookie).set('X-CSRF-Token', session.csrfToken),
  };
}
const B = '+919876543211';

async function admin(role: 'super-admin' | 'staff' = 'super-admin') {
  const made = await AdminModel.create({ name: 'Admin', email: `${randomUUID()}@example.com`, passwordHash: 'x', role, active: true });
  const { token, session } = await createSession('admin', made._id);
  return (method: 'get' | 'post' | 'put', path: string) =>
    request(app)[method](`/api/v1/admin${path}`).set('Cookie', `admin-session=${token}`).set('X-CSRF-Token', session.csrfToken);
}

const addToCart = (me: Client, variantId: string, quantity = 1, extra = {}) =>
  me.call('post', '/cart/lines').send({ variantId, quantity, ...extra }).expect(200);
const delivery = () => ({ type: 'delivery', methodId });

interface Quote {
  id: string;
  quantity: number;
  summary: { subtotal: number; shipping: number; discount: number; total: number; tax: { amount: number } | null };
  lines: { problem: string | null; counted: number }[];
}
const quoteOf = async (me: Client, fulfilment: object = delivery()) =>
  (await me.call('post', '/checkout/quote').send({ addressId: me.addressId, fulfilment }).expect(200)).body as Quote;

interface Started {
  number: string;
  paymentStatus: string;
  payment: { orderId: string; amount: number; currency: string; keyId: string; provider: string; seconds: number } | null;
}
async function place(
  me: Client,
  { key = randomUUID(), fulfilment = delivery(), quote = '', to = app }: { key?: string; fulfilment?: object; quote?: string; to?: typeof app } = {},
) {
  const id = quote || (await quoteOf(me, fulfilment)).id;
  return me.call('post', '/orders', to).send({ key, addressId: me.addressId, fulfilment, quote: id });
}
async function started(me: Client, options: Parameters<typeof place>[1] = {}): Promise<Started & { gatewayOrder: string }> {
  const res = await place(me, options);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const body = res.body as Started;
  return { ...body, gatewayOrder: body.payment?.orderId ?? '' };
}
const code = (res: request.Response) => (res.body as { error?: { code?: string } }).error?.code;
const orderOf = (number: string) => OrderModel.findOne({ number }).orFail().lean();
const states = ({ status, paymentStatus, stock, closed }: Order) => ({ status, paymentStatus, stock, closed });
const PAID = { status: 'new', paymentStatus: 'paid', stock: 'sold', closed: null };
const confirm = (me: Client, number: string, proof: { paymentId: string; signature: string }) =>
  me.call('post', `/orders/${number}/confirm`).send(proof);
const read = async (id: string) => gateway.fetchPayment(id);

/** A buyer with an unpaid order for one piece. */
async function pending({ stock = 10, quantity = 1, phone = '+919876543210' } = {}) {
  const p = await product({ stock });
  const me = await customer(phone);
  await addToCart(me, p.variantId, quantity);
  return { p, me, ...(await started(me)) };
}
async function paid(options = {}) {
  const order = await pending(options);
  const proof = gateway.pay(order.gatewayOrder);
  await confirm(order.me, order.number, proof).expect(200);
  return { ...order, ...proof };
}

let events = 0;
function webhook(event: string, payload: object, { id = `evt_${(events += 1)}` as string | null, signature = '', to = app } = {}) {
  const raw = JSON.stringify({ entity: 'event', event, payload });
  const req = request(to).post('/api/v1/payments/webhook').set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signature || gateway.signWebhook(raw));
  if (id) void req.set('X-Razorpay-Event-Id', id);
  return req.send(raw);
}
const aboutPayment = (id: string, orderId: string) => ({ payment: { entity: { id, order_id: orderId, amount: 1, status: 'captured' } } });
const handled = () => vi.waitFor(async () => expect(await WebhookEventModel.countDocuments({ done: false })).toBe(0), 5_000);

describe('checkout', () => {
  it('needs a customer, a token and an own address', async () => {
    for (const [method, path] of [['get', '/checkout/options'], ['post', '/checkout/quote'], ['post', '/orders'], ['get', '/orders'], ['get', '/orders/X'], ['post', '/orders/X/pay'], ['post', '/orders/X/confirm'], ['post', '/orders/X/refresh'], ['post', '/checkout/locate']] as const) {
      await request(app)[method](`/api/v1${path}`).send({}).expect(401);
    }
    const me = await customer();
    const other = await customer(B);
    await request(app).post('/api/v1/orders').set('Cookie', me.cookie).send({}).expect(403);
    const res = await me.call('post', '/checkout/quote').send({ addressId: other.addressId, fulfilment: delivery() });
    expect([res.status, code(res)]).toEqual([404, 'ADDRESS_NOT_FOUND']);
  });

  it('offers active methods, cities and whether payment works', async () => {
    const me = await customer();
    await createShippingMethod({ name: 'Off', cost: 1, active: false });
    const body: unknown = (await me.call('get', '/checkout/options').expect(200)).body;
    expect(body).toMatchObject({ methods: [{ id: methodId, name: 'Standard', cost: 5_000, time: '5 days' }], serviceCities: ['Hyderabad', 'Secunderabad'], paymentAvailable: true });
  });

  it('adds everything up: shipping per item, tax, add-ons, coupon', async () => {
    await saveSettings({ addOnFees: { fallPico: 10_000 }, tax: { enabled: true, label: 'GST', rate: 500 } });
    await createCoupon({ code: 'TEN', kind: 'percentage', value: 1_000, startsAt: '2026-01-01T00:00:00Z' });
    const p = await product({ addOns: ['fallPico'] });
    const me = await customer();
    await addToCart(me, p.variantId, 3, { addOns: ['fallPico'] });
    await me.call('put', '/cart/coupon').send({ code: 'ten' }).expect(200);
    const { summary } = await quoteOf(me);
    expect(summary).toMatchObject({ subtotal: 330_000, shipping: 15_000, discount: 33_000, tax: { amount: 16_500 }, total: 328_500 });
    expect((await quoteOf(me, { type: 'rapido' })).summary).toMatchObject({ shipping: 0, total: 313_500 });
    const { number, payment } = await started(me);
    expect(payment).toMatchObject({ amount: 328_500, currency: 'INR', provider: 'mock', keyId: 'mock' });
    expect(await orderOf(number)).toMatchObject({ coupon: 'TEN', summary: { total: 328_500 }, lines: [{ addOns: [{ id: 'fallPico', fee: 10_000 }], quantity: 3, lineTotal: 330_000 }] });
  });

  it('offers Rapido in its cities only', async () => {
    const p = await product();
    const far = await customer(B, { city: 'Chennai' });
    await addToCart(far, p.variantId);
    const res = await far.call('post', '/checkout/quote').send({ addressId: far.addressId, fulfilment: { type: 'rapido' } });
    expect([res.status, code(res)]).toEqual([409, 'CITY_NOT_SERVED']);
    await saveSettings({ serviceCities: ['chennai '] });
    await quoteOf(far, { type: 'rapido' });
  });

  it('refuses a method that was switched off', async () => {
    const { me } = await pending();
    const quote = (await quoteOf(me)).id;
    await ShippingMethodModel.updateOne({ _id: methodId }, { active: false });
    const res = await place(me, { quote });
    expect([res.status, code(res)]).toEqual([409, 'METHOD_UNAVAILABLE']);
  });

  it('ignores every price and total a browser sends', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    const res = await me.call('post', '/orders').send({
      key: randomUUID(), addressId: me.addressId, fulfilment: { ...delivery(), cost: 0 }, quote: id,
      total: 1, amount: 1, summary: { total: 1 }, lines: [], customer: B, paymentStatus: 'paid', status: 'delivered',
    });
    expect((res.body as Started).payment?.amount).toBe(105_000);
  });

  it.each<[string, (p: { id: Types.ObjectId; variantId: string }, me: Client) => Promise<unknown>]>([
    ['price', (p) => VariantModel.updateOne({ _id: p.variantId }, { price: 100_001 })],
    ['name', (p) => ProductModel.updateOne({ _id: p.id }, { name: 'Other' })],
    ['shipping cost', () => ShippingMethodModel.updateOne({ _id: methodId }, { cost: 1 })],
    ['tax', () => saveSettings({ tax: { enabled: true, rate: 100 } })],
    ['stock', (p) => VariantModel.updateOne({ _id: p.variantId }, { stock: 1 })],
    ['quantity', (p, me) => me.call('put', `/cart/lines/${p.variantId}`).send({ quantity: 3 })],
    ['publication', (p) => ProductModel.updateOne({ _id: p.id }, { status: 'draft' })],
  ])('asks again when the %s changed after the summary', async (_name, change) => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId, 2);
    const { id } = await quoteOf(me);
    await change(p, me);
    const res = await place(me, { quote: id });
    expect([res.status, code(res)]).toEqual([409, 'QUOTE_CHANGED']);
    expect(await OrderModel.countDocuments()).toBe(0);
  });

  it('refuses an empty bag, lines that cannot be bought and amounts too small', async () => {
    const me = await customer();
    expect(code(await place(me))).toBe('CART_EMPTY');
    const p = await product({ price: 1 });
    await addToCart(me, p.variantId, 2);
    expect(code(await place(me, { fulfilment: { type: 'rapido' } }))).toBe('TOTAL_TOO_SMALL');
    await VariantModel.updateOne({ _id: p.variantId }, { stock: 1 });
    expect(code(await place(me))).toBe('CART_CHANGED');
    expect(await OrderModel.countDocuments()).toBe(0);
    expect(await stockOf(p.variantId)).toBe(1);
  });

  it('says that payment is unavailable without keys', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const to = appWith(noGateway);
    const body: unknown = (await me.call('get', '/checkout/options', to).expect(200)).body;
    expect(body).toMatchObject({ paymentAvailable: false });
    const res = await place(me, { to });
    expect([res.status, code(res)]).toEqual([503, 'PAYMENT_UNAVAILABLE']);
    expect(await stockOf(p.variantId)).toBe(10);
    await request(to).post('/api/v1/payments/webhook').set('X-Razorpay-Signature', '').send('{}').expect(401);
    await me.call('post', '/mock-payments/order_x', to).send({ outcome: 'captured' }).expect(404);
  });

  it('limits how many orders a customer starts', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    for (let n = 0; n < 30; n++) await place(me, { quote: id });
    expect((await place(me, { quote: id })).status).toBe(429);
  });

  it('finds an address through the server', async () => {
    const me = await customer();
    const body: unknown = (await me.call('post', '/checkout/locate').send({ latitude: 17.4, longitude: 78.5 }).expect(200)).body;
    expect(body).toMatchObject({ city: 'Hyderabad', state: 'Telangana', pin: '500001' });
    await me.call('post', '/checkout/locate').send({ latitude: 91, longitude: 0 }).expect(400);
    const none = testApp({ LOCATION_PROVIDER: 'none' }, { gateway });
    await me.call('post', '/checkout/locate', none).send({ latitude: 1, longitude: 1 }).expect(503);
  });
});

describe('one order and one charge attempt (AC1)', () => {
  it('for a double click and any number of retries with one key', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId, 2);
    const { id } = await quoteOf(me);
    const key = randomUUID();
    const all = await Promise.all(Array.from({ length: 6 }, () => place(me, { key, quote: id })));
    expect(all.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(all.map((r) => (r.body as Started).payment?.orderId)).size).toBe(1);
    await place(me, { key, quote: id });
    expect(await OrderModel.countDocuments()).toBe(1);
    expect(gateway.orders.size).toBe(1);
    expect(await stockOf(p.variantId)).toBe(8);
  });

  it('for the same order from another tab with another key', async () => {
    const p = await product({ stock: 1 });
    const me = await customer();
    await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    const all = await Promise.all([place(me, { quote: id }), place(me, { quote: id }), place(me, { quote: id })]);
    expect(new Set(all.map((r) => (r.body as Started).number)).size).toBe(1);
    // The last piece is held by this customer, so it is still there for this customer.
    const { lines, id: again } = await quoteOf(me);
    expect([lines[0]?.problem, again]).toEqual([null, id]);
    expect(gateway.orders.size).toBe(1);
  });

  it('a retry continues the same payment', async () => {
    const { me, number, gatewayOrder } = await pending();
    const res = await me.call('post', `/orders/${number}/pay`).expect(200);
    expect((res.body as Started).payment?.orderId).toBe(gatewayOrder);
    gateway.pay(gatewayOrder, 'failed');
    await jobs(3);
    expect((await orderOf(number)).paymentStatus).toBe('pending');
    const proof = gateway.pay(gatewayOrder);
    await confirm(me, number, proof).expect(200);
    const after = await me.call('post', `/orders/${number}/pay`).expect(200);
    expect(after.body).toMatchObject({ paymentStatus: 'paid', payment: null });
  });

  it('a changed bag replaces the unpaid order and gives its stock back', async () => {
    const { me, p, number } = await pending({ stock: 3, quantity: 1 });
    await me.call('put', `/cart/lines/${p.variantId}`).send({ quantity: 3 }).expect(200);
    const next = await started(me);
    expect(next.number).not.toBe(number);
    expect(states(await orderOf(number))).toMatchObject({ paymentStatus: 'failed', stock: 'released', closed: 'replaced' });
    expect(await stockOf(p.variantId)).toBe(0);
  });

  it('two customers cannot share a key', async () => {
    const p = await product();
    const [a, b] = [await customer(), await customer(B)];
    const key = randomUUID();
    for (const me of [a, b]) await addToCart(me, p.variantId);
    const [first, second] = [await started(a, { key }), await started(b, { key })];
    expect(first.number).not.toBe(second.number);
  });
});

describe('when the process dies or the provider does not answer', () => {
  /** A gateway whose one call fails, before or after it took effect. */
  const broken = (method: 'createOrder' | 'capture' | 'refund' | 'fetchPayment' | 'fetchPayments', when: 'before' | 'after', kind: 'uncertain' | 'refused' = 'uncertain'): PaymentGateway => ({
    ...gateway,
    [method]: async (...args: never[]) => {
      if (when === 'after') await (gateway[method] as (...a: never[]) => Promise<unknown>)(...args);
      throw new GatewayError(kind, 'TEST');
    },
  });

  it.each(['before', 'after'] as const)('%s the provider created its order: the retry uses one order', async (when) => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const key = randomUUID();
    const lost = await place(me, { key, to: appWith(broken('createOrder', when)) });
    expect([lost.status, code(lost)]).toEqual([503, 'PAYMENT_BUSY']);
    expect((await OrderModel.findOne().orFail().lean()).gatewayOrder).toBeNull();
    const { payment } = await started(me, { key });
    expect(gateway.orders.size).toBe(1);
    expect(gateway.orders.has(payment?.orderId ?? '')).toBe(true);
    expect(await OrderModel.countDocuments()).toBe(1);
  });

  it('while asking for it (lease): another request waits and goes on', async () => {
    const { me, number } = await pending();
    const order = await orderOf(number);
    await OrderModel.updateOne({ _id: order._id }, { gatewayOrder: null, startLease: new Date(Date.now() + 1_000) });
    const res = await me.call('post', `/orders/${number}/pay`).expect(200);
    expect((res.body as Started).payment?.orderId).toBe(order.gatewayOrder);
    expect(gateway.orders.size).toBe(1);
  });

  it('a provider that does not refuse a repeated receipt still gets one order', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const key = randomUUID();
    const careless: PaymentGateway = {
      ...gateway,
      createOrder: (wanted) => {
        const made = { id: `order_${randomUUID().replaceAll('-', '')}`, ...wanted };
        gateway.orders.set(made.id, made);
        return Promise.reject(new GatewayError('uncertain', 'LOST'));
      },
    };
    await place(me, { key, to: appWith(careless) });
    const create = vi.spyOn(gateway, 'createOrder');
    await started(me, { key, to: appWith(gateway) });
    expect(create).not.toHaveBeenCalled();
    expect(gateway.orders.size).toBe(1);
  });

  it('a slow provider is asked once by simultaneous requests', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    let asked = 0;
    const slow: PaymentGateway = {
      ...gateway,
      createOrder: async (wanted) => {
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 600));
        return { id: `order_slow${asked}`, amount: wanted.amount, currency: wanted.currency };
      },
    };
    const key = randomUUID();
    const all = await Promise.all([1, 2, 3].map(() => place(me, { key, quote: id, to: appWith(slow) })));
    expect(all.map((r) => (r.body as Started).payment?.orderId)).toEqual(Array(3).fill('order_slow1'));
    expect(asked).toBe(1);
  });

  it('before the browser heard of the order: the hold ends, nothing is lost', async () => {
    const p = await product({ stock: 1 });
    const me = await customer();
    await addToCart(me, p.variantId);
    await place(me, { to: appWith(broken('createOrder', 'before', 'refused')) });
    expect(await stockOf(p.variantId)).toBe(0);
    await jobs(31);
    expect(await stockOf(p.variantId)).toBe(1);
    expect(states(await OrderModel.findOne().orFail().lean())).toMatchObject({ paymentStatus: 'failed', closed: 'expired' });
  });

  it('after paying, before anything came back (AC5): the reconciliation finds it', async () => {
    const { me, number, gatewayOrder, p } = await pending();
    gateway.pay(gatewayOrder);
    expect((await orderOf(number)).paymentStatus).toBe('pending');
    await jobs(3);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await stockOf(p.variantId)).toBe(9);
    expect((await CartModel.findById(me._id).lean())?.lines).toEqual([]);
  });

  it('after paying, seen at the last moment by the expiry', async () => {
    const { number, gatewayOrder } = await pending();
    gateway.pay(gatewayOrder, 'authorized');
    await OrderModel.updateOne({ number }, { nextCheckAt: null });
    await jobs(31);
    expect(states(await orderOf(number))).toEqual(PAID);
  });

  it.each(['before', 'after'] as const)('%s the capture: it is collected once', async (when) => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder, 'authorized');
    const bad = broken('capture', when);
    const work = async () => applyPayment(bad, await read(paymentId));
    if (when === 'before') await expect(work()).rejects.toBeInstanceOf(GatewayError);
    else await work();
    await jobs(3);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect((await read(paymentId)).status).toBe('captured');
  });

  it('after the provider was reached but before our change: nothing is half done', async () => {
    const { number, gatewayOrder, p } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder);
    const crash = vi.spyOn(OrderEmailModel, 'updateOne').mockImplementationOnce(() => {
      throw new Error('crash');
    });
    await expect(applyPayment(gateway, await read(paymentId))).rejects.toThrow('crash');
    crash.mockRestore();
    expect(states(await orderOf(number))).toMatchObject({ paymentStatus: 'pending', stock: 'reserved' });
    expect(await PaymentModel.countDocuments()).toBe(0);
    await jobs(3);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await stockOf(p.variantId)).toBe(9);
  });

  it('when the browser returns while the provider is unreachable: pending, then found', async () => {
    const { me, number, gatewayOrder } = await pending();
    const proof = gateway.pay(gatewayOrder);
    const res = await me.call('post', `/orders/${number}/confirm`, appWith(broken('fetchPayment', 'before'))).send(proof).expect(200);
    expect(res.body).toMatchObject({ paymentStatus: 'pending' });
    await jobs();
    expect(states(await orderOf(number))).toEqual(PAID);
  });

  it('the hold ends even when the provider is unreachable, and a payment then is late', async () => {
    const { number, gatewayOrder, p } = await pending({ stock: 1 });
    gateway.pay(gatewayOrder);
    await jobs(31, broken('fetchPayments', 'before'));
    expect(states(await orderOf(number))).toMatchObject({ paymentStatus: 'failed', closed: 'expired' });
    expect(await stockOf(p.variantId)).toBe(1);
    await jobs(40);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await stockOf(p.variantId)).toBe(0);
  });

  it('after a webhook was saved but not handled: a job does it', async () => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder);
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder), { to: appWith(broken('fetchPayment', 'before')) }).expect(200);
    await vi.waitFor(async () => expect((await WebhookEventModel.findOne().orFail().lean()).attempts).toBe(1));
    expect((await orderOf(number)).paymentStatus).toBe('pending');
    await jobs(5);
    expect(await WebhookEventModel.countDocuments({ done: true })).toBe(1);
    expect(states(await orderOf(number))).toEqual(PAID);
  });

  it('in two processes at once: everything still happens once', async () => {
    const { number, gatewayOrder, p } = await pending();
    const late = await pending({ phone: B });
    gateway.pay(gatewayOrder);
    await Promise.all([jobs(31), jobs(31), jobs(31)]);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(states(await orderOf(late.number))).toMatchObject({ closed: 'expired' });
    expect(await stockOf(p.variantId)).toBe(9);
    expect(await stockOf(late.p.variantId)).toBe(10);
    expect(sent.filter((e) => e.subject.includes(number))).toHaveLength(1);
  });

  it.each(['before', 'after'] as const)('%s the refund reached the provider: it is refunded once', async (when) => {
    const { number, paymentId } = await paid();
    const staff = await admin();
    app = appWith(broken('refund', when));
    await (staff)('post', `/payments/${paymentId}/refund`).expect(500);
    expect((await RefundModel.findById(paymentId).lean())?.status).toBe('requested');
    app = appWith(gateway);
    await jobs(5);
    expect(gateway.refunds.size).toBe(1);
    expect((await orderOf(number)).paymentStatus).toBe('refunded');
    expect((await RefundModel.findById(paymentId).lean())?.status).toBe('processed');
  });

  it('emails are sent again when sending failed, not for ever', async () => {
    const { number } = await paid();
    const good = mailer.send;
    mailer.send = () => Promise.reject(new Error('smtp'));
    await jobs();
    expect(await OrderEmailModel.findOne().lean()).toMatchObject({ state: 'waiting', attempts: 1 });
    mailer.send = good;
    await jobs(5);
    expect(sent).toMatchObject([{ to: 'a@example.com', subject: expect.stringContaining(number) as string }]);
    await jobs(10);
    expect(sent).toHaveLength(1);
  });
});

describe('callbacks (AC2)', () => {
  it('a forged signature pays nothing', async () => {
    const { me, number, gatewayOrder } = await pending();
    const { paymentId, signature } = gateway.pay(gatewayOrder, 'failed');
    for (const bad of ['', 'x', 'a'.repeat(64), signature.replace(/.$/, (c) => (c === '0' ? '1' : '0'))]) {
      expect(code(await confirm(me, number, { paymentId, signature: bad }).expect(400))).toBe('PAYMENT_NOT_VERIFIED');
    }
    expect((await orderOf(number)).paymentStatus).toBe('pending');
  });

  it.each(['failed', 'created'] as const)('a right signature alone pays nothing: the payment is %s', async (status) => {
    const { me, number, gatewayOrder } = await pending();
    await confirm(me, number, gateway.pay(gatewayOrder, status)).expect(200);
    expect((await orderOf(number)).paymentStatus).toBe('pending');
  });

  it('the proof of one order does not pay another', async () => {
    const one = await pending();
    const two = await pending({ phone: B });
    const proof = gateway.pay(one.gatewayOrder);
    await confirm(two.me, two.number, proof).expect(400);
    expect((await orderOf(two.number)).paymentStatus).toBe('pending');
  });

  it('repeated and simultaneous confirmations and events count once', async () => {
    const { me, number, gatewayOrder, p } = await pending({ quantity: 2 });
    const proof = gateway.pay(gatewayOrder);
    await Promise.all([
      confirm(me, number, proof), confirm(me, number, proof), confirm(me, number, proof),
      webhook('payment.captured', aboutPayment(proof.paymentId, gatewayOrder), { id: 'evt_same' }),
      webhook('payment.captured', aboutPayment(proof.paymentId, gatewayOrder), { id: 'evt_same' }),
      webhook('order.paid', { ...aboutPayment(proof.paymentId, gatewayOrder), order: { entity: { id: gatewayOrder } } }),
      jobs(3),
    ]);
    await handled();
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await stockOf(p.variantId)).toBe(8);
    expect(await ProductModel.findById(p.id).lean()).toMatchObject({ salesCount: 2 });
    expect((await orderOf(number)).history).toHaveLength(2);
    expect(await PaymentModel.countDocuments()).toBe(1);
    expect(await WebhookEventModel.countDocuments()).toBe(2);
    expect(await OrderEmailModel.countDocuments()).toBe(1);
  });

  it('an event id is handled once', async () => {
    const { gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder);
    const seen = vi.spyOn(gateway, 'fetchPayment');
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder), { id: 'evt_once' }).expect(200);
    await handled();
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder), { id: 'evt_once' }).expect(200);
    await handleEvent(gateway, 'evt_once', new Date(Date.now() + 60 * MINUTE));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('reordered events never take anything back', async () => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder);
    await applyPayment(gateway, await read(paymentId));
    const now = await read(paymentId);
    for (const status of ['authorized', 'failed', 'created'] as const) await applyPayment(gateway, { ...now, status });
    expect(states(await orderOf(number))).toEqual(PAID);
    expect((await PaymentModel.findById(paymentId).lean())?.status).toBe('captured');
  });

  it('failed, then captured', async () => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder, 'failed');
    await applyPayment(gateway, await read(paymentId));
    expect((await orderOf(number)).paymentStatus).toBe('pending');
    gateway.payments.set(paymentId, { ...(await read(paymentId)), status: 'captured' });
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder)).expect(200);
    await handled();
    expect(states(await orderOf(number))).toEqual(PAID);
  });

  it('an event that lies about what happened changes nothing', async () => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder, 'failed');
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder)).expect(200);
    await handled();
    expect((await orderOf(number)).paymentStatus).toBe('pending');
  });

  it('forged events are refused', async () => {
    const { gatewayOrder } = await pending();
    const payload = aboutPayment('pay_x', gatewayOrder);
    for (const signature of ['x', 'f'.repeat(64)]) await webhook('payment.captured', payload, { signature }).expect(401);
    await request(app).post('/api/v1/payments/webhook').send({ event: 'payment.captured' }).expect(401);
    // Signed for other bytes, though they mean the same.
    const raw = JSON.stringify({ event: 'payment.captured', payload });
    await webhook('payment.captured', payload, { signature: gateway.signWebhook(`${raw} `) }).expect(401);
    expect(await WebhookEventModel.countDocuments()).toBe(0);
  });

  it('works without session, token or our origin, and for any content type', async () => {
    const raw = '{"event":"payment.downtime.started","payload":{}}';
    for (const type of ['application/json', 'text/plain']) {
      await request(app).post('/api/v1/payments/webhook').set('Origin', 'https://elsewhere.example').set('Sec-Fetch-Site', 'cross-site')
        .set('Content-Type', type).set('X-Razorpay-Signature', gateway.signWebhook(raw)).send(raw).expect(200);
    }
    const strange = '{"event":5}';
    await request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', gateway.signWebhook(strange)).send(strange).expect(200);
    await request(app).post('/api/v1/payments/webhook').set('X-Razorpay-Signature', 'x').set('Content-Type', 'text/plain').send('x'.repeat(200_000)).expect(413);
  });

  it.each([{ amount: 104_999 }, { amount: 105_001 }, { amount: 50 }, { currency: 'USD' }])('money that does not match (%j) is flagged, the order stays unpaid', async (wrong) => {
    const { number, gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder);
    gateway.payments.set(paymentId, { ...(await read(paymentId)), ...wrong });
    await webhook('payment.captured', aboutPayment(paymentId, gatewayOrder)).expect(200);
    await handled();
    expect((await orderOf(number)).paymentStatus).toBe('pending');
    expect(await PaymentModel.findById(paymentId).lean()).toMatchObject({ refundDue: 'amount', settled: true });
    // The right payment still works.
    const proof = gateway.pay(gatewayOrder);
    await applyPayment(gateway, await read(proof.paymentId));
    expect(states(await orderOf(number))).toEqual(PAID);
  });

  it.each(['captured', 'authorized'] as const)('money that does not match is not collected or kept (%s)', async (status) => {
    const { gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder, status);
    gateway.payments.set(paymentId, { ...(await read(paymentId)), amount: 1 });
    await applyPayment(gateway, await read(paymentId));
    expect((await read(paymentId)).status).toBe(status);
    expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe('amount');
  });

  it('a second payment is flagged, not lost', async () => {
    const { number, gatewayOrder, paymentId, p } = await paid();
    const second = gateway.pay(gatewayOrder);
    const third = gateway.pay(gatewayOrder, 'authorized');
    await jobs(3);
    expect((await orderOf(number)).charge).toBe(paymentId);
    expect(await PaymentModel.findById(second.paymentId).lean()).toMatchObject({ refundDue: 'second', settled: true });
    expect(await PaymentModel.findById(third.paymentId).lean()).toMatchObject({ refundDue: 'second', status: 'authorized' });
    expect(await stockOf(p.variantId)).toBe(9);
    const staff = await admin();
    const body: unknown = (await staff('get', '/refunds/due').expect(200)).body;
    expect((body as { items: { payment: string }[] }).items.map((i) => i.payment)).toEqual([second.paymentId, third.paymentId]);
    expect(code(await staff('post', `/payments/${third.paymentId}/refund`).expect(409))).toBe('NOT_CAPTURED');
    await staff('post', `/payments/${second.paymentId}/refund`).expect(200);
    expect(states(await orderOf(number))).toEqual(PAID);
    // The provider gave the uncollected one back by itself.
    gateway.payments.set(third.paymentId, { ...(await read(third.paymentId)), status: 'refunded', amountRefunded: 105_000 });
    await jobs(10);
    expect((await staff('get', '/refunds/due')).body).toEqual({ items: [] });
  });

  it('two payments at the same moment: one counts, one is flagged', async () => {
    const { number, gatewayOrder, p } = await pending();
    const both = [gateway.pay(gatewayOrder), gateway.pay(gatewayOrder)];
    await Promise.all(both.map(async ({ paymentId }) => applyPayment(gateway, await read(paymentId))));
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await PaymentModel.countDocuments({ refundDue: 'second' })).toBe(1);
    expect(await stockOf(p.variantId)).toBe(9);
  });

  it('a payment for an order nobody knows is flagged', async () => {
    const made = await gateway.createOrder({ amount: 500, currency: 'INR', receipt: 'other' });
    const { paymentId } = gateway.pay(made.id);
    await webhook('payment.captured', aboutPayment(paymentId, made.id)).expect(200);
    await handled();
    expect(await PaymentModel.findById(paymentId).lean()).toMatchObject({ refundDue: 'unknown-order', order: null });
  });

  it('an event about a payment the provider does not know is given up', async () => {
    await webhook('payment.captured', aboutPayment('pay_nothing', 'order_nothing'));
    for (let n = 1; n < 8; n++) await jobs(n * 120);
    expect(await WebhookEventModel.countDocuments({ done: true })).toBe(1);
  });
});

describe('stock and late payments (AC3)', () => {
  it('two buyers of the last unit: one succeeds', async () => {
    const p = await product({ stock: 1 });
    const buyers = [await customer(), await customer(B), await customer('+919876543212')];
    for (const me of buyers) await addToCart(me, p.variantId);
    const quotes = await Promise.all(buyers.map((me) => quoteOf(me)));
    const all = await Promise.all(buyers.map((me, n) => place(me, { quote: quotes[n]?.id ?? '' })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await stockOf(p.variantId)).toBe(0);
    expect(await OrderModel.countDocuments()).toBe(1);
  });

  it('takes all lines or none', async () => {
    const [a, b] = [await product({ stock: 5 }), await product({ stock: 1 })];
    const me = await customer();
    const other = await customer(B);
    for (const p of [a, b]) await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    await addToCart(other, b.variantId);
    await started(other);
    const res = await place(me, { quote: id });
    expect(res.status).toBe(409);
    expect(await stockOf(a.variantId)).toBe(5);
  });

  it('an expired order gives stock and coupon back once, and cannot be continued', async () => {
    await createCoupon({ code: 'ONE', kind: 'fixed', value: 1_000, maxUses: 1, startsAt: '2026-01-01T00:00:00Z' });
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId, 2);
    await me.call('put', '/cart/coupon').send({ code: 'ONE' }).expect(200);
    const { number } = await started(me);
    expect((await CouponModel.findOne().lean())?.uses).toBe(1);
    await jobs(29);
    expect(await stockOf(p.variantId)).toBe(8);
    await jobs(31);
    await jobs(31);
    expect(await stockOf(p.variantId)).toBe(10);
    expect((await CouponModel.findOne().lean())?.uses).toBe(0);
    expect(code(await me.call('post', `/orders/${number}/pay`).expect(409))).toBe('ORDER_EXPIRED');
    expect((await CartModel.findById(me._id).lean())?.lines).toHaveLength(1);
  });

  it('late with stock: fulfilled, coupon counted again', async () => {
    await createCoupon({ code: 'ONE', kind: 'fixed', value: 1_000, maxUses: 1, startsAt: '2026-01-01T00:00:00Z' });
    const p = await product({ stock: 1 });
    const me = await customer();
    await addToCart(me, p.variantId);
    await me.call('put', '/cart/coupon').send({ code: 'ONE' }).expect(200);
    const { number, gatewayOrder } = await started(me);
    await jobs(31);
    gateway.pay(gatewayOrder, 'authorized');
    await jobs(40);
    expect(states(await orderOf(number))).toEqual(PAID);
    expect(await stockOf(p.variantId)).toBe(0);
    expect((await CouponModel.findOne().lean())?.uses).toBe(1);
    expect((await CouponUseModel.findOne().lean())?.state).toBe('committed');
  });

  it('late without stock: flagged for refund, refunded, never sold twice', async () => {
    const first = await pending({ stock: 1 });
    await jobs(31);
    const other = await customer(B);
    await addToCart(other, first.p.variantId);
    await started(other);
    const { paymentId } = gateway.pay(first.gatewayOrder);
    await webhook('payment.captured', aboutPayment(paymentId, first.gatewayOrder)).expect(200);
    await handled();
    expect(states(await orderOf(first.number))).toMatchObject({ status: null, paymentStatus: 'refund-pending' });
    expect(await PaymentModel.findById(paymentId).lean()).toMatchObject({ refundDue: 'no-stock' });
    expect(await stockOf(first.p.variantId)).toBe(0);
    const staff = await admin();
    await staff('post', `/payments/${paymentId}/refund`).expect(200);
    expect((await orderOf(first.number)).paymentStatus).toBe('refunded');
    await jobs(40);
    expect(sent.map((e) => e.subject.split(' (')[0])).toEqual(['Your order could not be completed', 'Your money was returned']);
    const body: unknown = (await first.me.call('get', `/orders/${first.number}`).expect(200)).body;
    expect(body).toMatchObject({ paymentStatus: 'refunded', canPay: false });
  });

  it('late for an order that was replaced: refunded if the replacement was bought, else fulfilled', async () => {
    for (const bought of [true, false]) {
      const one = await pending({ phone: bought ? B : '+919876543210' });
      await one.me.call('put', `/cart/lines/${one.p.variantId}`).send({ quantity: 2 }).expect(200);
      const two = await started(one.me);
      if (bought) await confirm(one.me, two.number, gateway.pay(two.gatewayOrder)).expect(200);
      const { paymentId } = gateway.pay(one.gatewayOrder);
      await applyPayment(gateway, await read(paymentId));
      expect((await orderOf(one.number)).paymentStatus).toBe(bought ? 'refund-pending' : 'paid');
      expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe(bought ? 'replaced' : null);
    }
  });

  it('clears only what was bought from the bag', async () => {
    const { me, p, number, gatewayOrder } = await pending();
    const extra = await product();
    await addToCart(me, extra.variantId);
    await addToCart(me, p.variantId, 2);
    await confirm(me, number, gateway.pay(gatewayOrder)).expect(200);
    const cart = await CartModel.findById(me._id).orFail().lean();
    expect(cart.lines.map((l) => [l.variant.toHexString(), l.quantity])).toEqual([[p.variantId, 2], [extra.variantId, 1]]);
  });
});

describe('the coupon of an own unpaid order', () => {
  const coupon = (extra = {}) =>
    createCoupon({ code: 'ONE', kind: 'fixed', value: 1_000, startsAt: '2026-01-01T00:00:00Z', ...extra });
  const apply = (me: Client) => me.call('put', '/cart/coupon').send({ code: 'ONE' });
  const uses = async () => ({
    uses: (await CouponModel.findOne().orFail().lean()).uses,
    states: (await CouponUseModel.find().sort({ createdAt: 1 }).lean()).map((u) => u.state),
  });
  async function buyer(phone = '+919876543210', stock = 10) {
    const p = await product({ stock });
    const me = await customer(phone);
    await addToCart(me, p.variantId);
    return { p, me };
  }
  const more = (me: Client, p: { variantId: string }, quantity = 2) =>
    me.call('put', `/cart/lines/${p.variantId}`).send({ quantity }).expect(200);
  const KINDS = [{ audience: 'welcome' }, { maxUses: 1 }, { audience: 'welcome', maxUses: 1 }];

  describe.each(KINDS)('%j', (kind) => {
    beforeEach(() => coupon(kind));

    it('still counts for them in bag, quote and code, and the order is found again', async () => {
      const { me } = await buyer();
      await apply(me).expect(200);
      const first = await started(me);
      const cart = (await me.call('get', '/cart').expect(200)).body as { coupon: { problem: unknown }; summary: { discount: number } };
      expect(cart.coupon.problem).toBeNull();
      expect(cart.summary.discount).toBe(1_000);
      await apply(me).expect(200);
      expect((await quoteOf(me)).summary.discount).toBe(1_000);
      const again = await started(me);
      expect([again.number, again.payment?.amount]).toEqual([first.number, 104_000]);
      expect(await uses()).toEqual({ uses: 1, states: ['reserved'] });
    });

    it('a changed bag keeps it: the old use is released first', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      const first = await started(me);
      await more(me, p);
      const next = await started(me);
      expect(next.number).not.toBe(first.number);
      expect(next.payment?.amount).toBe(209_000);
      expect(await uses()).toEqual({ uses: 1, states: ['reserved'] });
    });

    it('two tabs at once get one order and one use', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      await started(me);
      await more(me, p);
      const { id } = await quoteOf(me);
      const all = await Promise.all([place(me, { quote: id }), place(me, { quote: id })]);
      expect(new Set(all.map((r) => (r.body as Started).number)).size).toBe(1);
      expect(await uses()).toEqual({ uses: 1, states: ['reserved'] });
    });

    it('two tabs with different orders at once leave one use', async () => {
      const { me } = await buyer();
      await apply(me).expect(200);
      const [a, b] = [await quoteOf(me), await quoteOf(me, { type: 'rapido' })];
      const all = await Promise.all([place(me, { quote: a.id }), place(me, { quote: b.id, fulfilment: { type: 'rapido' } })]);
      expect(all.map((r) => r.status).filter((s) => s === 201).length).toBeGreaterThanOrEqual(1);
      expect(await OrderModel.countDocuments({ stock: 'reserved' })).toBe(1);
      expect(await uses()).toEqual({ uses: 1, states: ['reserved'] });
    });

    it('a late payment of the replaced order takes the use, and the replacement ends', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      const first = await started(me);
      await more(me, p);
      const next = await started(me);
      const { paymentId } = gateway.pay(first.gatewayOrder);
      await applyPayment(gateway, await read(paymentId));
      expect(states(await orderOf(first.number))).toEqual(PAID);
      expect(states(await orderOf(next.number))).toMatchObject({ stock: 'released', closed: 'replaced' });
      expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
      expect(await stockOf(p.variantId)).toBe(9);
      // Its window was still open.
      const second = gateway.pay(next.gatewayOrder);
      await confirm(me, next.number, second).expect(200);
      expect((await PaymentModel.findById(second.paymentId).lean())?.refundDue).toBe('replaced');
      expect(await stockOf(p.variantId)).toBe(9);
      expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
    });

    it('both paid at the same moment: one counts', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      const first = await started(me);
      await more(me, p);
      const next = await started(me);
      const ids = [gateway.pay(first.gatewayOrder), gateway.pay(next.gatewayOrder)].map((x) => x.paymentId);
      await Promise.all(ids.map(async (id) => applyPayment(gateway, await read(id))));
      expect(await OrderModel.countDocuments({ paymentStatus: 'paid' })).toBe(1);
      expect(await PaymentModel.countDocuments({ refundDue: 'replaced' })).toBe(1);
      expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
    });

    it('never a committed one, and never another customer\'s', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      const other = await buyer(B);
      const first = await started(me);
      const theirs = await apply(other.me);
      if (kind.maxUses) expect(code(theirs)).toBe('COUPON_USED_UP');
      else expect(theirs.status).toBe(200);
      await confirm(me, first.number, gateway.pay(first.gatewayOrder)).expect(200);
      await addToCart(me, p.variantId);
      expect(code(await apply(me).expect(409))).toBe(kind.maxUses ? 'COUPON_USED_UP' : 'COUPON_WELCOME_USED');
    });

    it('a chain of replacements: the first paid late after the last was bought is refunded', async () => {
      const { me, p } = await buyer();
      await apply(me).expect(200);
      const first = await started(me);
      await more(me, p);
      await started(me);
      await more(me, p, 3);
      const last = await started(me);
      await confirm(me, last.number, gateway.pay(last.gatewayOrder)).expect(200);
      const { paymentId } = gateway.pay(first.gatewayOrder);
      await applyPayment(gateway, await read(paymentId));
      expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe('replaced');
      expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
    });
  });

  it('also when its order holds the last pieces and the code has a minimum', async () => {
    await coupon({ minOrder: 50_000 });
    const { me } = await buyer('+919876543210', 1);
    await apply(me).expect(200);
    await started(me);
    await apply(me).expect(200);
  });

  it('an expired order paid late does not use a welcome code that another order used', async () => {
    await coupon({ audience: 'welcome' });
    const { me, p } = await buyer();
    await apply(me).expect(200);
    const first = await started(me);
    await jobs(31);
    const next = await started(me);
    expect(next.number).not.toBe(first.number);
    await confirm(me, next.number, gateway.pay(next.gatewayOrder)).expect(200);
    const { paymentId } = gateway.pay(first.gatewayOrder);
    await applyPayment(gateway, await read(paymentId));
    expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe('coupon-used');
    expect(await stockOf(p.variantId)).toBe(9);
    expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
  });

  it('counts the late use also when the code ended meanwhile', async () => {
    await coupon({ audience: 'welcome' });
    const { me, p } = await buyer();
    await apply(me).expect(200);
    const first = await started(me);
    await more(me, p);
    const next = await started(me);
    await CouponModel.updateOne({}, { $set: { active: false } });
    await applyPayment(gateway, await read(gateway.pay(first.gatewayOrder).paymentId));
    expect((await orderOf(next.number)).closed).toBe('replaced');
    expect(await uses()).toEqual({ uses: 1, states: ['committed'] });
  });

  it('a coupon with enough uses lets both orders be bought', async () => {
    await coupon();
    const { me, p } = await buyer();
    await apply(me).expect(200);
    const first = await started(me);
    await more(me, p);
    const next = await started(me);
    await applyPayment(gateway, await read(gateway.pay(first.gatewayOrder).paymentId));
    expect((await orderOf(next.number)).paymentStatus).toBe('pending');
    expect(await uses()).toEqual({ uses: 2, states: expect.arrayContaining(['committed', 'reserved']) as string[] });
  });
});

describe('what an order keeps', () => {
  it('later edits do not change it (AC4)', async () => {
    const { me, number, p } = await paid();
    const before = (await me.call('get', `/orders/${number}`).expect(200)).body as unknown;
    await ProductModel.updateOne({ _id: p.id }, { name: 'New name', slug: 'new', images: [] });
    await VariantModel.updateOne({ _id: p.variantId }, { price: 5, mrp: 6, sku: 'NEW', colour: { name: 'Blue', hex: '' } });
    await saveSettings({ tax: { enabled: true, rate: 1_800 } });
    await ShippingMethodModel.deleteMany({});
    await removeAddress(me._id, me.addressId);
    await updateProfile(me._id, { name: 'Changed', email: 'new@example.com' });
    expect((await me.call('get', `/orders/${number}`).expect(200)).body).toEqual(before);
    await ProductModel.deleteOne({ _id: p.id });
    await VariantModel.deleteOne({ _id: p.variantId });
    expect((await me.call('get', `/orders/${number}`).expect(200)).body).toEqual(before);
  });

  it('has a number that cannot be guessed from another (AC6)', () => {
    const numbers = Array.from({ length: 2_000 }, orderNumber);
    expect(new Set(numbers).size).toBe(2_000);
    for (const n of numbers) expect(n).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    // Every place takes every character.
    for (const place of [0, 1, 5, 13]) expect(new Set(numbers.map((n) => n[place])).size).toBe(32);
  });

  it('belongs to its customer only', async () => {
    const { number, me, paymentId, signature } = await paid();
    const other = await customer(B);
    for (const [method, path] of [['get', ''], ['post', '/pay'], ['post', '/confirm'], ['post', '/refresh']] as const) {
      const res = await other.call(method, `/orders/${number}${path}`).send({ paymentId, signature });
      expect([res.status, code(res)]).toEqual([404, 'ORDER_NOT_FOUND']);
    }
    expect((await other.call('get', '/orders').expect(200)).body).toMatchObject({ items: [] });
    expect((await me.call('get', '/orders').expect(200)).body).toMatchObject({ items: [{ number }], pageCount: 1 });
  });

  it('says which products are in orders', async () => {
    const { p } = await pending();
    const other = await product();
    await mongoose.connection.transaction(async (session) => {
      expect(await isProductInAnyOrder(p.id, session)).toBe(true);
      expect(await isProductInAnyOrder(other.id, session)).toBe(false);
    });
  });

  it('shows no internal fields', async () => {
    const { me, number } = await paid();
    const text = JSON.stringify((await me.call('get', `/orders/${number}`)).body);
    for (const secret of ['gatewayOrder', 'charge', 'quote', 'starts', 'pay_mock', '"by"', 'customer']) expect(text).not.toContain(secret);
  });
});

describe('tracking without an account', () => {
  const track = (number: string, phone: string) => request(app).post('/api/v1/orders/track').send({ number, phone });

  it('needs the number and a phone of the order, and shows little', async () => {
    const { number } = await paid();
    for (const phone of ['9876500000', '+91 98765 43210']) {
      const body: unknown = (await track(number.toLowerCase().replaceAll('-', ' '), phone).expect(200)).body;
      expect(Object.keys(body as object).sort()).toEqual(['fulfilment', 'history', 'number', 'placedAt', 'status', 'tracking']);
      expect(JSON.stringify(body)).not.toMatch(/Ravi|Road|Asha|98765432|105000|Product/);
    }
  });

  it('tells nothing apart when it is wrong', async () => {
    const { number } = await paid();
    const unpaid = await pending({ phone: B });
    const wrong = [await track(number, '9876500001'), await track('AAAA-BBBB-CCCC', '9876500000'), await track(unpaid.number, '9876500000')];
    for (const res of wrong) expect([res.status, code(res)]).toEqual([404, 'ORDER_NOT_FOUND']);
    expect(new Set(wrong.map((r) => (r.body as { error: { message: string } }).error.message)).size).toBe(1);
    await track('x', '9876500000').expect(400);
    await track({ $ne: '' } as never, '9876500000').expect(400);
  });

  it('is limited', async () => {
    for (let n = 0; n < 20; n++) await track(orderNumber(), '9876500000').expect(404);
    expect((await track(orderNumber(), '9876500000')).status).toBe(429);
  });
});

const versionOf = async (call: Awaited<ReturnType<typeof admin>>, number: string) =>
  ((await call('get', `/orders/${number}`)).body as { version?: string }).version ?? '0';
const changeTo = async (call: Awaited<ReturnType<typeof admin>>, number: string, to: string, extra = {}) =>
  call('put', `/orders/${number}/status`).send({ status: to, version: await versionOf(call, number), ...extra });

describe('administrators', () => {
  const status = changeTo;

  it('are needed, and only super-admins move money', async () => {
    const { number, paymentId, me } = await paid();
    for (const [method, path] of [['get', `/orders/${number}`], ['put', `/orders/${number}/status`], ['get', '/refunds/due'], ['post', `/payments/${paymentId}/refund`]] as const) {
      await request(app)[method](`/api/v1/admin${path}`).expect(401);
      await me.call(method, `/admin${path}`).expect(401);
    }
    const staff = await admin('staff');
    await staff('get', `/orders/${number}`).expect(200);
    await staff('post', `/payments/${paymentId}/refund`).expect(403);
    await staff('get', '/refunds/due').expect(403);
    expect(gateway.refunds.size).toBe(0);
  });

  it('move an order through its statuses, with history and emails', async () => {
    const { number, me } = await paid();
    const call = await admin('staff');
    for (const bad of ['shipped', 'delivered', 'new2']) expect((await status(call, number, bad)).status).toBeGreaterThanOrEqual(400);
    for (const to of ['packed', 'shipped', 'out-for-delivery', 'delivered']) {
      expect((await status(call, number, to, to === 'shipped' ? { tracking: 'TRACK1' } : {})).status).toBe(200);
      expect((await status(call, number, to)).status).toBe(200);
    }
    for (const bad of ['cancelled', 'new', 'packed']) expect(code(await status(call, number, bad))).toBe('STATUS_NOT_ALLOWED');
    const body: unknown = (await me.call('get', `/orders/${number}`).expect(200)).body;
    expect(body).toMatchObject({ status: 'delivered', tracking: 'TRACK1' });
    expect((body as { history: { status: string }[] }).history.map((h) => h.status)).toEqual([null, 'new', 'packed', 'shipped', 'out-for-delivery', 'delivered']);
    await jobs();
    expect(sent).toHaveLength(5);
    expect(sent.find((e) => e.subject.includes('shipped'))?.text).toContain('TRACK1');
  });

  it('cannot handle an unpaid order', async () => {
    const { number } = await pending();
    expect((await status(await admin(), number, 'packed')).status).toBe(404);
  });

  it('two at once change it once', async () => {
    const { number } = await paid();
    const call = await admin();
    const all = await Promise.all([status(call, number, 'packed'), status(call, number, 'packed'), status(call, number, 'cancelled')]);
    expect(all.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    const { history } = await orderOf(number);
    const changes = history.map((h) => h.status);
    expect(new Set(changes).size).toBe(changes.length);
  });

  it('cancel before shipping: stock returns, money is due', async () => {
    const { number, paymentId, p } = await paid({ quantity: 2 });
    const call = await admin();
    await status(call, number, 'cancelled');
    await status(call, number, 'cancelled');
    expect(states(await orderOf(number))).toMatchObject({ status: 'cancelled', paymentStatus: 'refund-pending', stock: 'released' });
    expect(await stockOf(p.variantId)).toBe(10);
    expect((await ProductModel.findById(p.id).lean())?.salesCount).toBe(0);
    expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe('cancelled');
  });

  it('cancel on the way: stock does not return by itself', async () => {
    const { number, p } = await paid();
    const call = await admin();
    for (const to of ['packed', 'shipped', 'cancelled']) await status(call, number, to);
    expect(await stockOf(p.variantId)).toBe(9);
  });

  describe('an order without its money can only be cancelled', () => {
    const tryForward = async (call: Awaited<ReturnType<typeof admin>>, number: string) => {
      expect(code(await status(call, number, 'packed'))).toBe('NOT_PAID');
      expect((await call('get', `/orders/${number}`)).body).toMatchObject({ next: ['cancelled'] });
    };
    const cancelOnce = async (call: Awaited<ReturnType<typeof admin>>, number: string, variantId: string, payment: string) => {
      for (let n = 0; n < 2; n++) expect((await status(call, number, 'cancelled')).status).toBe(200);
      expect(states(await orderOf(number))).toMatchObject({ status: 'cancelled', paymentStatus: payment, stock: 'released' });
      expect(await stockOf(variantId)).toBe(10);
    };

    it('refunded by us', async () => {
      const { number, paymentId, p } = await paid();
      const call = await admin();
      await call('post', `/payments/${paymentId}/refund`).expect(200);
      await tryForward(call, number);
      await cancelOnce(call, number, p.variantId, 'refunded');
      expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBeNull();
    });

    it('refunded in the dashboard', async () => {
      const { number, paymentId, p } = await paid();
      const call = await admin();
      await gateway.refund({ paymentId, amount: 105_000, key: 'dashboard' });
      await applyPayment(gateway, await read(paymentId));
      await tryForward(call, number);
      await cancelOnce(call, number, p.variantId, 'refunded');
    });

    it('with a refund that failed: it stays due, and can be tried again before and after cancelling', async () => {
      const { number, paymentId, p } = await paid();
      const call = await admin();
      const no = () => vi.spyOn(gateway, 'refund').mockRejectedValueOnce(new GatewayError('refused', 'NO_BALANCE'));
      no();
      await call('post', `/payments/${paymentId}/refund`).expect(200);
      await tryForward(call, number);
      await cancelOnce(call, number, p.variantId, 'refund-pending');
      expect((await call('get', '/refunds/due')).body).toMatchObject({ items: [{ payment: paymentId, refund: { status: 'failed' } }] });
      no();
      await call('post', `/payments/${paymentId}/refund`).expect(200);
      expect((await call('post', `/payments/${paymentId}/refund`).expect(200)).body).toMatchObject({ status: 'processed' });
      expect(states(await orderOf(number))).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
      expect(await stockOf(p.variantId)).toBe(10);
    });

    it('on its way: not delivered either, cancelling does not restock', async () => {
      const { number, paymentId, p } = await paid();
      const call = await admin();
      for (const to of ['packed', 'shipped']) await status(call, number, to);
      await call('post', `/payments/${paymentId}/refund`).expect(200);
      expect(code(await status(call, number, 'delivered'))).toBe('NOT_PAID');
      expect((await status(call, number, 'cancelled')).status).toBe(200);
      expect(await stockOf(p.variantId)).toBe(9);
    });

    it('asked for both at once, it is never packed after its money went', async () => {
      const { number, paymentId } = await paid();
      const call = await admin();
      await Promise.all([status(call, number, 'packed'), call('post', `/payments/${paymentId}/refund`)]);
      const { history } = await orderOf(number);
      const gone = history.findIndex((h) => h.payment === 'refund-pending');
      expect(gone).toBeGreaterThan(0);
      expect(history.slice(gone).every((h) => h.status === history[gone]?.status)).toBe(true);
    });
  });

  it('Rapido orders skip shipping', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const { number, gatewayOrder } = await started(me, { fulfilment: { type: 'rapido' } });
    await confirm(me, number, gateway.pay(gatewayOrder)).expect(200);
    const call = await admin();
    await status(call, number, 'packed');
    expect(code(await status(call, number, 'shipped'))).toBe('STATUS_NOT_ALLOWED');
    expect((await status(call, number, 'out-for-delivery')).status).toBe(200);
  });

  it('refund once, however often it is asked', async () => {
    const { number, paymentId } = await paid();
    const call = await admin();
    const all = await Promise.all(Array.from({ length: 5 }, () => call('post', `/payments/${paymentId}/refund`)));
    expect(all.map((r) => r.status)).toEqual(Array(5).fill(200));
    await call('post', `/payments/${paymentId}/refund`).expect(200);
    expect(gateway.refunds.size).toBe(1);
    expect([...gateway.refunds.values()][0]).toMatchObject({ amount: 105_000, key: `refund-${paymentId}-1` });
    expect((await orderOf(number)).paymentStatus).toBe('refunded');
  });

  it('a refused refund is shown and can be tried again', async () => {
    const { number, paymentId } = await paid();
    const call = await admin();
    const poor = vi.spyOn(gateway, 'refund').mockRejectedValueOnce(new GatewayError('refused', 'NO_BALANCE'));
    expect((await call('post', `/payments/${paymentId}/refund`).expect(200)).body).toMatchObject({ status: 'failed', error: 'NO_BALANCE' });
    expect((await call('get', '/refunds/due')).body).toMatchObject({ items: [{ payment: paymentId, refund: { status: 'failed' } }] });
    expect((await orderOf(number)).paymentStatus).toBe('refund-pending');
    expect((await call('post', `/payments/${paymentId}/refund`).expect(200)).body).toMatchObject({ status: 'processed', attempt: 2 });
    expect(poor.mock.calls.map(([r]) => r.key)).toEqual([`refund-${paymentId}-1`, `refund-${paymentId}-2`]);
    expect((await orderOf(number)).paymentStatus).toBe('refunded');
  });

  it('a pending refund is followed until it is processed', async () => {
    const { number, paymentId } = await paid();
    const call = await admin();
    const later = { id: 'rfnd_later', paymentId, amount: 105_000, status: 'pending' as const };
    vi.spyOn(gateway, 'refund').mockResolvedValueOnce(later);
    gateway.refunds.set(later.id, { ...later, key: 'x' });
    await call('post', `/payments/${paymentId}/refund`).expect(200);
    expect((await orderOf(number)).paymentStatus).toBe('refund-pending');
    await jobs(5);
    expect((await RefundModel.findById(paymentId).lean())?.status).toBe('pending');
    gateway.refunds.set(later.id, { ...later, status: 'processed', key: 'x' });
    gateway.payments.set(paymentId, { ...(await read(paymentId)), status: 'refunded', amountRefunded: 105_000 });
    await jobs(10);
    expect((await orderOf(number)).paymentStatus).toBe('refunded');
  });

  it('a refund made in the provider\'s dashboard is noticed', async () => {
    const { number, paymentId, gatewayOrder } = await paid();
    await gateway.refund({ paymentId, amount: 105_000, key: 'dashboard' });
    await webhook('refund.processed', { refund: { entity: { payment_id: paymentId } }, ...aboutPayment(paymentId, gatewayOrder) }).expect(200);
    await handled();
    expect((await orderOf(number)).paymentStatus).toBe('refunded');
    const call = await admin();
    await call('post', `/payments/${paymentId}/refund`).expect(200);
    expect(gateway.refunds.size).toBe(1);
  });

  it('what was partly refunded elsewhere is refunded up to the rest', async () => {
    const { paymentId } = await paid();
    await gateway.refund({ paymentId, amount: 5_000, key: 'dashboard' });
    await applyPayment(gateway, await read(paymentId));
    const call = await admin();
    expect((await call('post', `/payments/${paymentId}/refund`).expect(200)).body).toMatchObject({ amount: 100_000, status: 'processed' });
  });

  it('cannot refund what is not there', async () => {
    const call = await admin();
    expect(code(await call('post', '/payments/pay_x/refund').expect(404))).toBe('PAYMENT_NOT_FOUND');
    const { gatewayOrder } = await pending();
    const { paymentId } = gateway.pay(gatewayOrder, 'failed');
    await applyPayment(gateway, await read(paymentId));
    expect(code(await call('post', `/payments/${paymentId}/refund`).expect(409))).toBe('NOT_REFUNDABLE');
  });
});

describe('deleting the account', () => {
  it('keeps finished orders without the person', async () => {
    const { number, me, p } = await paid();
    const call = await admin();
    for (const status of ['packed', 'shipped', 'delivered']) expect((await changeTo(call, number, status)).status).toBe(200);
    await deleteCustomer(me);
    const order = await orderOf(number);
    expect(order).toMatchObject({
      customer: null, contact: { name: '', phone: '', email: '' }, summary: { total: 105_000 }, status: 'delivered',
      address: { recipient: '', phone: '', address: '', city: '', pin: '', state: 'Telangana' },
    });
    expect(JSON.stringify(order)).not.toMatch(/Asha|Ravi|98765432|Road|example/);
    expect(order.lines[0]?.product).toEqual(p.id);
    await request(app).post('/api/v1/orders/track').send({ number, phone: '9876500000' }).expect(404);
  });

  it('an order on its way keeps its address until it arrives', async () => {
    const { number, me } = await paid();
    await deleteCustomer(me);
    expect(await orderOf(number)).toMatchObject({ customer: null, contact: { name: '', email: '', phone: me.phone }, address: { recipient: 'Ravi', pin: '500001' } });
    await jobs();
    expect(sent).toEqual([]);
    const call = await admin();
    for (const status of ['packed', 'shipped', 'delivered']) expect((await changeTo(call, number, status)).status).toBe(200);
    expect(JSON.stringify(await orderOf(number))).not.toMatch(/Ravi|98765432|Road/);
  });

  it('an unpaid order ends, and money that still comes is flagged', async () => {
    const { number, me, gatewayOrder, p } = await pending({ stock: 1 });
    await deleteCustomer(me);
    expect(states(await orderOf(number))).toMatchObject({ paymentStatus: 'failed', closed: 'account-deleted' });
    expect(await stockOf(p.variantId)).toBe(1);
    const { paymentId } = gateway.pay(gatewayOrder);
    await jobs(3);
    expect((await PaymentModel.findById(paymentId).lean())?.refundDue).toBe('account-deleted');
    expect((await orderOf(number)).paymentStatus).toBe('refund-pending');
    expect(await stockOf(p.variantId)).toBe(1);
  });

  it('is not undone by an order that was on its way', async () => {
    const p = await product();
    const me = await customer();
    await addToCart(me, p.variantId);
    const { id } = await quoteOf(me);
    await Promise.all([place(me, { quote: id }), deleteCustomer(me)]);
    expect(await CustomerModel.countDocuments()).toBe(0);
    expect(await OrderModel.countDocuments({ customer: { $ne: null } })).toBe(0);
    expect(await OrderModel.countDocuments({ stock: 'reserved' })).toBe(0);
    expect(await stockOf(p.variantId)).toBe(10);
    expect(JSON.stringify(await OrderModel.find().lean())).not.toMatch(/Asha|Ravi|98765432/);
  });
});
