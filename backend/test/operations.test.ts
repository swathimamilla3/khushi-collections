import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { ResetModel } from '../src/modules/admins/password-reset.js';
import { audit, AuditModel } from '../src/modules/audit/audit.js';
import { createSession, SessionModel } from '../src/modules/auth/session.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import type { Email, Mailer } from '../src/modules/email/mailer.js';
import { cell } from '../src/modules/operations/csv.js';
import { dashboard } from '../src/modules/operations/dashboard.js';
import { dayOf } from '../src/modules/operations/query.js';
import { type Order, OrderModel } from '../src/modules/orders/order.model.js';
import { applyPayment } from '../src/modules/orders/settle.js';
import { GatewayError } from '../src/modules/payments/gateway.js';
import { createMockGateway, type MockGateway } from '../src/modules/payments/mock.js';
import { type Payment, PaymentModel, RefundModel } from '../src/modules/payments/payment.model.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('operations');

const config = loadConfig({ NODE_ENV: 'test' });
let gateway: MockGateway;
let app: ReturnType<typeof testApp>;
let sent: Email[];
let mailer: Mailer;

beforeEach(() => {
  gateway = createMockGateway();
  sent = [];
  mailer = { available: true, send: (email) => Promise.resolve(void sent.push(email)) };
  app = testApp({ RATE_LIMIT_MAX: '100000' }, { gateway, mailer });
});

async function admin(role: 'super-admin' | 'staff' = 'super-admin') {
  const made = await AdminModel.create({ name: `The ${role}`, email: `${randomUUID()}@example.com`, passwordHash: 'x', role, active: true });
  const { token, session } = await createSession('admin', made._id);
  const call = (method: 'get' | 'post' | 'put', path: string) =>
    request(app)[method](`/api/v1/admin${path}`).set('Cookie', `admin-session=${token}`).set('X-CSRF-Token', session.csrfToken);
  return { id: made._id, hex: made._id.toHexString(), call };
}
const code = (res: request.Response) => (res.body as { error?: { code?: string } }).error?.code;
const items = (res: request.Response) => (res.body as { items: Record<string, unknown>[] }).items;

let n = 0;
interface Options {
  at?: string;
  total?: number;
  quantity?: number;
  name?: string;
  phone?: string;
  order?: Partial<Order>;
  payment?: Partial<Payment>;
  product?: Types.ObjectId;
}
/** A paid order with its payment, or with `order` something else. */
async function order({ at = '2026-11-10T06:00:00Z', total = 100_000, quantity = 1, name = 'Asha Rao', phone = '+919876543210', product, ...more }: Options = {}) {
  n += 1;
  const number = `${String(n).padStart(4, '0')}-AAAA-${String(n).padStart(4, '0')}`;
  const charge = `pay_${n}`;
  const made = await OrderModel.create({
    number, customer: new Types.ObjectId(), key: randomUUID(), quote: 'q', quantity,
    lines: [{
      product: product ?? new Types.ObjectId(), variant: new Types.ObjectId(), name: `Product ${n}`, slug: 'p', sku: `S${n}`, colour: '', size: '',
      image: null, price: total, mrp: total, addOns: [], quantity, lineTotal: total,
    }],
    summary: { mrpTotal: total, savings: 0, addOnTotal: 0, subtotal: total, discount: 0, tax: null, shipping: 0, total },
    currency: 'INR', fulfilment: { type: 'delivery', name: 'Standard', time: '' },
    address: { recipient: 'Ravi', phone: '+919800000000', address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
    contact: { name, phone, email: 'a@example.com' },
    status: 'new', paymentStatus: 'paid', stock: 'sold', expiresAt: new Date(at), placedAt: new Date(at), gatewayOrder: `order_${n}`, charge,
    history: [{ at: new Date(at), status: 'new', payment: 'paid', by: null }],
    ...more.order,
  });
  await OrderModel.collection.updateOne({ _id: made._id }, { $set: { createdAt: new Date(at) } });
  if (made.charge) {
    await PaymentModel.create({
      _id: made.charge, order: made._id, gatewayOrder: `order_${n}`, amount: total, currency: 'INR', status: 'captured', settled: true, ...more.payment,
    });
    await PaymentModel.collection.updateOne({ _id: made.charge as never }, { $set: { createdAt: new Date(at) } });
    gateway.payments.set(made.charge, { id: made.charge, orderId: `order_${n}`, amount: total, currency: 'INR', status: 'captured', amountRefunded: 0 });
  }
  return { number, charge: made.charge ?? '', _id: made._id };
}

describe('the dashboard (AC1)', () => {
  it('matches a hand calculation, in India time', async () => {
    const saree = (await createProduct({
      name: 'Saree', sku: 'D-1', price: 1_000, mrp: 1_000, status: 'active', images: [], variants: [{ sku: 'D-1-1', stock: 1 }],
    }))._id;
    await createProduct({ name: 'Draft', sku: 'D-2', price: 1_000, mrp: 1_000, status: 'draft', images: [], variants: [{ sku: 'D-2-1', stock: 1 }] });
    // 1 November in India is 31 October 18:30 to 1 November 18:30 in UTC.
    await order({ at: '2026-10-31T18:29:59Z', total: 7_777 }); // 31 October: outside
    const a = await order({ at: '2026-10-31T18:30:00Z', total: 100_000, quantity: 2, product: saree }); // 1 November
    await order({ at: '2026-11-01T18:29:59Z', total: 50_050 }); // 1 November
    const b = await order({ at: '2026-11-01T18:30:00Z', total: 30_000, quantity: 3, product: saree }); // 2 November
    await order({ at: '2026-11-03T18:29:59Z', total: 20_000, order: { status: 'cancelled', paymentStatus: 'refund-pending' } }); // 3 November
    await order({ at: '2026-11-03T18:30:00Z', total: 8_888 }); // 4 November: outside
    // Never paid, and paid for nothing: neither orders nor sales.
    await order({ at: '2026-11-02T06:00:00Z', order: { status: null, paymentStatus: 'pending', placedAt: null, charge: null } });
    await order({ at: '2026-11-02T06:00:00Z', total: 60_000, order: { status: null, paymentStatus: 'refunded', placedAt: null },
      payment: { status: 'refunded', amountRefunded: 60_000, refunds: [{ amount: 60_000, at: new Date('2026-11-02T06:00:00Z'), ofSale: false }] } });
    // The first order returned in two parts: on 2 November at 23:59 in India, and on 3 November.
    await PaymentModel.updateOne({ _id: a.charge }, { amountRefunded: 100_000, status: 'refunded', refunds: [
      { amount: 40_000, at: new Date('2026-11-02T18:29:59Z'), ofSale: true }, { amount: 60_000, at: new Date('2026-11-02T18:30:00Z'), ofSale: true },
    ] });
    // One returned after the range.
    await PaymentModel.updateOne({ _id: b.charge }, { amountRefunded: 1_000, refunds: [{ amount: 1_000, at: new Date('2026-11-03T18:30:00Z'), ofSale: true }] });
    for (const [phone, at] of [['+919000000001', '2026-11-01T00:00:00Z'], ['+919000000002', '2026-10-31T18:29:59Z']] as const) {
      const { _id } = await CustomerModel.create({ phone });
      await CustomerModel.collection.updateOne({ _id }, { $set: { createdAt: new Date(at) } });
    }

    const { call } = await admin();
    const { body } = (await call('get', '/dashboard?from=2026-11-01&to=2026-11-03').expect(200)) as { body: Record<string, unknown> };
    expect(body).toMatchObject({
      volume: 200_050, refunded: 100_000, revenue: 100_050, orders: 4, pieces: 7, products: 1, customers: 2, newCustomers: 1,
      days: [
        { day: '2026-11-01', orders: 2, revenue: 150_050 },
        { day: '2026-11-02', orders: 1, revenue: -10_000 },
        { day: '2026-11-03', orders: 1, revenue: -40_000 },
      ],
    });
    expect((body.topProducts as object[])[0]).toEqual({ name: expect.stringContaining('Product') as string, pieces: 5, amount: 130_000 });
    expect(body.topProducts).toHaveLength(2);
    expect(body.recentOrders).toHaveLength(6);
    // The range before is unchanged by the later refunds.
    const before = (await call('get', '/dashboard?from=2026-11-01&to=2026-11-01')).body as object;
    expect(before).toMatchObject({ revenue: 150_050 });
  });

  it('a refund counts when it is seen to have gone back, once, and only of an order', async () => {
    const { call } = await admin();
    const one = await order({ at: new Date().toISOString() });
    const today = dayOf(new Date());
    const revenue = async () => ((await call('get', `/dashboard?from=${today}&to=${today}`).expect(200)).body as { revenue: number; refunded: number });
    await gateway.refund({ paymentId: one.charge, amount: 30_000, key: 'dashboard' });
    for (let i = 0; i < 2; i++) await applyPayment(gateway, await gateway.fetchPayment(one.charge));
    expect(await revenue()).toMatchObject({ revenue: 70_000, refunded: 30_000 });
    await call('post', `/payments/${one.charge}/refund`).expect(200);
    expect(await revenue()).toMatchObject({ revenue: 0, refunded: 100_000 });
  });

  it('shows the last 30 days by default, and refuses odd ranges', async () => {
    const body = await dashboard(config, {}, new Date('2026-11-30T18:29:00Z'));
    expect([body.from, body.to, body.days.length]).toEqual(['2026-11-01', '2026-11-30', 30]);
    expect((await dashboard(config, {}, new Date('2026-11-30T18:30:00Z'))).to).toBe('2026-12-01');
    const { call } = await admin('staff');
    for (const range of ['from=2026-11-02&to=2026-11-01', 'from=2025-01-01&to=2026-11-01', 'from=x', 'from=2026-02-30', 'from=9999-12-31&to=9999-12-31']) {
      expect((await call('get', `/dashboard?${range}`)).status).toBe(400);
    }
  });

  it('shows money that must go back', async () => {
    await order({ payment: { refundDue: 'second', amountRefunded: 10_000 } });
    const failed = await order();
    await RefundModel.create({ _id: failed.charge, amount: 100_000, status: 'failed', nextAt: new Date() });
    const { call } = await admin('staff');
    expect((await call('get', '/dashboard')).body).toMatchObject({ refundsDue: { count: 2, amount: 190_000 } });
  });
});

describe('order lists', () => {
  it('search, filter and page', async () => {
    const { call } = await admin('staff');
    const a = await order({ at: '2026-11-01T18:29:59Z', name: 'Asha (Rao)', phone: '+919811111111' });
    const b = await order({ at: '2026-11-01T18:30:00Z', order: { status: 'packed', fulfilment: { type: 'rapido', name: 'Rapido', time: '' } } });
    const c = await order({ order: { paymentStatus: 'refunded' }, payment: { amountRefunded: 100_000, status: 'refunded' } });
    await order({ order: { placedAt: null, status: null, paymentStatus: 'pending', charge: null } });
    const find = async (query: string) => items(await call('get', `/orders?${query}`).expect(200)).map((o) => o.number);
    expect(await find('')).toEqual([c.number, b.number, a.number]);
    expect(await find(`q=${a.number.replaceAll('-', '').toLowerCase()}`)).toEqual([a.number]);
    expect(await find('q=98111%2011111')).toEqual([a.number]);
    expect(await find('q=%2B919800000000')).toHaveLength(3);
    expect(await find('q=(rao)')).toEqual([a.number]);
    expect(await find('q=.*')).toEqual([]);
    expect(await find('status=packed')).toEqual([b.number]);
    expect(await find('type=rapido')).toEqual([b.number]);
    expect(await find('payment=refunded&status=')).toEqual([c.number]);
    expect(await find('from=2026-11-01&to=2026-11-01')).toEqual([a.number]);
    expect(items(await call('get', '/orders'))[0]).toMatchObject({ total: 100_000, paid: 0, customer: 'Asha Rao', paymentStatus: 'refunded' });
    for (const bad of ['status=x', 'page=0', 'from=2026-13-01', `q=${'a'.repeat(81)}`, 'status=new&status=packed']) {
      expect([bad, (await call('get', `/orders?${bad}`)).status]).toEqual([bad, 400]);
    }
    for (let i = 0; i < 20; i++) await order({ at: '2026-01-01T00:00:00Z' });
    const second = (await call('get', '/orders?page=2')).body as { items: unknown[]; total: number; pageCount: number };
    expect([second.items.length, second.total, second.pageCount]).toEqual([3, 23, 2]);
  });

  it('missed bookings are the ones that were never paid', async () => {
    const { call } = await admin('staff');
    const later = new Date(Date.now() + 600_000);
    const none = { placedAt: null, status: null, charge: null };
    const pending = await order({ order: { ...none, paymentStatus: 'pending', stock: 'reserved', expiresAt: later } });
    const failed = await order({ order: { ...none, paymentStatus: 'pending', stock: 'reserved', expiresAt: later, payFailed: true } });
    const expired = await order({ order: { ...none, paymentStatus: 'failed', stock: 'released', closed: 'expired' } });
    const due = await order({ order: { ...none, paymentStatus: 'pending', stock: 'reserved' } }); // the job did not run yet
    await order({ order: { ...none, paymentStatus: 'failed', stock: 'released', closed: 'replaced' } });
    await order({ order: { ...none, charge: 'pay_x', paymentStatus: 'refund-pending' } });
    await order();
    const find = async (query: string) => items(await call('get', `/missed-bookings?${query}`).expect(200)).map((o) => o.number).sort();
    expect(await find('')).toEqual([pending.number, failed.number, expired.number, due.number].sort());
    expect(await find('state=pending')).toEqual([pending.number, failed.number].sort());
    expect(await find('state=failed')).toEqual([failed.number]);
    expect(await find('state=expired')).toEqual([expired.number, due.number].sort());
    expect(items(await call('get', `/missed-bookings?q=${failed.number}`))[0]).toMatchObject({ state: 'pending', paymentFailed: true });
  });

  it('a failed payment marks the checkout, until it is paid it is missed', async () => {
    const { call } = await admin('staff');
    const open = await order({ order: { placedAt: null, status: null, charge: null, paymentStatus: 'pending', stock: 'reserved', expiresAt: new Date(Date.now() + 600_000) } });
    const { gatewayOrder } = await OrderModel.findById(open._id).orFail().lean();
    const read = { id: 'pay_bad', orderId: gatewayOrder, amount: 100_000, currency: 'INR', status: 'failed' as const, amountRefunded: 0 };
    await applyPayment(gateway, read);
    expect(items(await call('get', '/missed-bookings?state=failed'))).toHaveLength(1);
    await applyPayment(gateway, { ...read, id: 'pay_good', status: 'captured' });
    expect(items(await call('get', '/missed-bookings'))).toHaveLength(0);
  });

  it('transactions', async () => {
    const { call } = await admin();
    const a = await order({ payment: { refundDue: 'second' } });
    const b = await order({ at: '2026-11-11T00:00:00Z' });
    await PaymentModel.create({ _id: 'pay_lost', order: null, gatewayOrder: 'order_lost', amount: 5, currency: 'INR', status: 'failed' });
    await RefundModel.create({ _id: b.charge, amount: 100_000, status: 'failed', nextAt: new Date() });
    const find = async (query: string) => items(await call('get', `/transactions?${query}`).expect(200)).map((t) => t.id);
    expect(await find('')).toEqual(['pay_lost', b.charge, a.charge]);
    expect(await find('due=yes')).toEqual([b.charge, a.charge]);
    expect(await find('status=failed')).toEqual(['pay_lost']);
    expect(await find(`q=${a.number}`)).toEqual([a.charge]);
    expect(await find('q=order_lost')).toEqual(['pay_lost']);
    expect(await find('q=9999-AAAA-9999')).toEqual([]);
    expect(await find('from=2026-11-10&to=2026-11-10')).toEqual([a.charge]);
    expect(items(await call('get', '/transactions?due=yes'))[0]).toMatchObject({ order: b.number, isCharge: true, refund: { status: 'failed' } });
  });

  it('customers', async () => {
    const { call } = await admin('staff');
    const [a, b] = await CustomerModel.create([{ phone: '+919876543210', name: 'Asha' }, { phone: '+919876543211', name: 'Bina', blocked: true }]);
    await order({ order: { customer: a?._id ?? null } });
    await order({ order: { customer: a?._id ?? null, placedAt: null, status: null, charge: null, paymentStatus: 'failed' } });
    const find = async (query: string) => items(await call('get', `/customers?${query}`).expect(200)).map((c) => [c.name, c.orders]);
    expect(await find('q=98765%2043210')).toEqual([['Asha', 1]]);
    expect(await find('q=BIN')).toEqual([['Bina', 0]]);
    expect(await find('blocked=yes')).toEqual([['Bina', 0]]);
    expect(Object.keys(items(await call('get', '/customers'))[0] ?? {}).sort()).toEqual(['blocked', 'id', 'joined', 'name', 'orders', 'phone']);
    expect(b).toBeTruthy();
  });
});

describe('two administrators on one order', () => {
  const change = (who: Awaited<ReturnType<typeof admin>>, number: string, body: object) => who.call('put', `/orders/${number}/status`).send(body);
  const look = async (who: Awaited<ReturnType<typeof admin>>, number: string) =>
    (await who.call('get', `/orders/${number}`).expect(200)).body as { version: string; status: string; tracking: string };

  it('the second sees the new state and overwrites nothing', async () => {
    const [a, b] = [await admin('staff'), await admin('staff')];
    const { number } = await order();
    const { version } = await look(a, number);
    expect((await change(a, number, { status: 'packed', version })).status).toBe(200);
    expect(code(await change(b, number, { status: 'cancelled', version }))).toBe('ORDER_CHANGED');
    // Both wanted the same: nothing happens twice.
    expect((await change(b, number, { status: 'packed', version })).body).toMatchObject({ status: 'packed' });
    expect((await OrderModel.findOne({ number }).orFail().lean()).history).toHaveLength(2);
    expect(code(await change(b, number, { status: 'shipped' }))).toBe('VALIDATION_FAILED');
  });

  it('tracking numbers too', async () => {
    const [a, b] = [await admin('staff'), await admin('staff')];
    const { number } = await order();
    const { version } = await look(a, number);
    await change(a, number, { status: 'new', tracking: 'ONE', version }).expect(200);
    expect(code(await change(b, number, { status: 'new', tracking: 'TWO', version }))).toBe('ORDER_CHANGED');
    await change(b, number, { status: 'new', tracking: 'ONE', version }).expect(200);
    expect((await look(b, number)).tracking).toBe('ONE');
  });

  it('at the same moment one of them wins', async () => {
    const [a, b] = [await admin('staff'), await admin('staff')];
    for (let i = 0; i < 5; i++) {
      const { number } = await order();
      const { version } = await look(a, number);
      const both = await Promise.all([change(a, number, { status: 'packed', version }), change(b, number, { status: 'cancelled', version })]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      const won = both.find((r) => r.status === 200)?.body as { status: string };
      expect((await look(a, number)).status).toBe(won.status);
    }
  });

  it('a refund made meanwhile is seen before the order goes on', async () => {
    const [a, b] = [await admin(), await admin()];
    const { number, charge } = await order();
    const { version } = await look(a, number);
    await b.call('post', `/payments/${charge}/refund`).expect(200);
    expect(code(await change(a, number, { status: 'packed', version }))).toBe('ORDER_CHANGED');
  });
});

describe('refunds', () => {
  it('refuse an amount that is no longer what is left', async () => {
    const { call } = await admin();
    const { charge } = await order();
    await gateway.refund({ paymentId: charge, amount: 10_000, key: 'dashboard' });
    await applyPayment(gateway, await gateway.fetchPayment(charge));
    expect(code(await call('post', `/payments/${charge}/refund`).send({ amount: 100_000, attempt: 0 }))).toBe('AMOUNT_CHANGED');
    await call('post', `/payments/${charge}/refund`).send({ amount: 90_000, attempt: 0 }).expect(200);
    expect(gateway.refunds.size).toBe(2);
  });

  it('a lost answer, repeated, does not become a second try', async () => {
    const { call } = await admin();
    const { charge, number } = await order();
    const sends = vi.spyOn(gateway, 'refund').mockRejectedValueOnce(new GatewayError('refused', 'NO_BALANCE'));
    const ask = (attempt: number) => call('post', `/payments/${charge}/refund`).send({ amount: 100_000, attempt }).expect(200);
    expect((await ask(0)).body).toMatchObject({ status: 'failed', attempt: 1 });
    // The browser did not hear of it and asks again for what it knows.
    expect((await ask(0)).body).toMatchObject({ status: 'failed', attempt: 1 });
    expect(sends).toHaveBeenCalledTimes(1);
    expect((await ask(1)).body).toMatchObject({ status: 'processed', attempt: 2 });
    expect((await ask(1)).body).toMatchObject({ status: 'processed', attempt: 2 });
    expect(gateway.refunds.size).toBe(1);
    expect((await OrderModel.findOne({ number }).orFail().lean()).paymentStatus).toBe('refunded');
    expect(await AuditModel.countDocuments({ action: 'payment.refund' })).toBe(2);
  });

  it('two retries of a failed refund at once are one', async () => {
    const { call } = await admin();
    const { charge } = await order();
    vi.spyOn(gateway, 'refund').mockRejectedValueOnce(new GatewayError('refused', 'NO_BALANCE'));
    const ask = (attempt: number) => call('post', `/payments/${charge}/refund`).send({ amount: 100_000, attempt });
    await ask(0).expect(200);
    await Promise.all([ask(1), ask(1), ask(1)]);
    expect(await RefundModel.findById(charge).lean()).toMatchObject({ status: 'processed', attempt: 2 });
    expect(gateway.refunds.size).toBe(1);
  });
});

describe('staff limits and administrators (AC3)', () => {
  it('staff cannot use what is for super-admins', async () => {
    const staff = await admin('staff');
    const { charge } = await order();
    const customer = await CustomerModel.create({ phone: '+919876543210' });
    const paths = [
      ['put', `/customers/${customer._id.toHexString()}/blocked`], ['get', '/transactions'], ['get', '/audit-log'], ['get', '/administrators'],
      ['post', '/administrators'], ['put', `/administrators/${staff.hex}`], ['get', '/exports/orders'], ['get', '/exports/transactions'],
      ['post', `/payments/${charge}/refund`], ['get', '/refunds/due'],
    ] as const;
    for (const [method, path] of paths) {
      const res = await staff.call(method, path).send(method === 'get' ? undefined : { blocked: true, to: { role: 'super-admin', active: true }, seen: { role: 'staff', active: true } });
      expect([path, res.status, code(res)]).toEqual([path, 403, 'FORBIDDEN']);
    }
    expect(await AdminModel.countDocuments({ role: 'super-admin' })).toBe(0);
    expect(await AuditModel.countDocuments()).toBe(0);
    for (const path of ['/dashboard', '/orders', '/missed-bookings', '/customers']) await staff.call('get', path).expect(200);
  });

  const full = { role: 'super-admin', active: true };
  const to = (who: Awaited<ReturnType<typeof admin>>, id: string, change: object, seen: object = full) =>
    who.call('put', `/administrators/${id}`).send({ to: { ...seen, ...change }, seen });

  it('a super-admin changes roles and blocks, at once', async () => {
    const [a, b] = [await admin(), await admin()];
    expect((await to(a, b.hex, { role: 'staff' })).body).toMatchObject({ role: 'staff' });
    await b.call('get', '/transactions').expect(403);
    await b.call('get', '/orders').expect(200);
    await ResetModel.create({ _id: b.id, tokenHash: 'x', expiresAt: new Date(Date.now() + 60_000) });
    await to(a, b.hex, { active: false }, { role: 'staff', active: true }).expect(200);
    await b.call('get', '/orders').expect(401);
    expect(await SessionModel.countDocuments({ subject: b.id })).toBe(0);
    expect(await ResetModel.countDocuments()).toBe(0);
    await to(a, b.hex, { active: true }, { role: 'staff', active: false }).expect(200);
    await b.call('get', '/orders').expect(401);
    expect((await AuditModel.find({ action: 'admin.change' }).sort({ _id: 1 }).lean()).map((e) => e.details)).toEqual([
      { fromRole: 'super-admin', toRole: 'staff', fromActive: true, toActive: true },
      { fromRole: 'staff', toRole: 'staff', fromActive: true, toActive: false },
      { fromRole: 'staff', toRole: 'staff', fromActive: false, toActive: true },
    ]);
  });

  it('the last super-admin stays', async () => {
    const a = await admin();
    await admin('staff');
    const gone = await admin();
    await AdminModel.updateOne({ _id: gone.id }, { active: false });
    for (const change of [{ role: 'staff' }, { active: false }]) expect(code(await to(a, a.hex, change))).toBe('LAST_SUPER_ADMIN');
    expect(await AuditModel.countDocuments()).toBe(0);
  });

  it('also when the last two remove each other, or themselves, at the same moment', async () => {
    for (let i = 0; i < 6; i++) {
      await AdminModel.deleteMany({});
      const [a, b] = [await admin(), await admin()];
      const results = await Promise.all(
        i % 2 ? [to(a, b.hex, { role: 'staff' }), to(b, a.hex, { active: false })] : [to(a, a.hex, { role: 'staff' }), to(b, b.hex, { role: 'staff' })],
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(await AdminModel.countDocuments({ role: 'super-admin', active: true })).toBe(1);
    }
  });

  it('two at once on one administrator: the second sees the change', async () => {
    const [a, b, c] = [await admin(), await admin(), await admin()];
    const both = await Promise.all([to(a, c.hex, { role: 'staff' }), to(b, c.hex, { active: false })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.map(code).filter(Boolean)).toEqual(['ADMIN_CHANGED']);
    expect((await to(a, 'x', {})).status).toBe(404);
    expect((await to(a, '0'.repeat(24), {})).status).toBe(404);
  });

  it('invites with a link, not with a password', async () => {
    const a = await admin();
    const made = await a.call('post', '/administrators').send({ name: 'New', email: 'New@Example.com', role: 'staff' }).expect(201);
    expect(made.body).toEqual({ id: expect.any(String) as string, name: 'New', email: 'new@example.com', role: 'staff', active: true, invited: true });
    expect(sent.map((e) => e.to)).toEqual(['new@example.com']);
    const token = /token=([\w-]+)/.exec(sent[0]?.text ?? '')?.[1];
    await request(app).post('/api/v1/admin/auth/password-reset/confirm').send({ token, password: 'a long password' }).expect(204);
    await request(app).post('/api/v1/admin/auth/sign-in').send({ email: 'new@example.com', password: 'a long password' }).expect(200);
    expect(code(await a.call('post', '/administrators').send({ name: 'New', email: 'new@example.com', role: 'staff' }))).toBe('ADMIN_EXISTS');
    expect((await a.call('post', '/administrators').send({ name: '', email: 'x', role: 'owner' })).status).toBe(400);
    expect(JSON.stringify((await a.call('get', '/administrators')).body)).not.toContain('passwordHash');
    mailer.available = false;
    expect(code(await a.call('post', '/administrators').send({ name: 'B', email: 'b@example.com', role: 'staff' }))).toBe('EMAIL_UNAVAILABLE');
  });

  it('says so when the invitation could not be sent', async () => {
    const a = await admin();
    mailer.send = () => Promise.reject(new Error('x'));
    expect((await a.call('post', '/administrators').send({ name: 'B', email: 'b@example.com', role: 'staff' })).body).toMatchObject({ invited: false });
  });

  it('blocking a customer ends the sessions at once, and is logged once', async () => {
    const a = await admin();
    const { _id } = await CustomerModel.create({ phone: '+919876543210' });
    const { token } = await createSession('customer', _id);
    const orders = () => request(app).get('/api/v1/orders').set('Cookie', `session=${token}`);
    await orders().expect(200);
    const block = (blocked: boolean) => a.call('put', `/customers/${_id.toHexString()}/blocked`).send({ blocked });
    for (let i = 0; i < 2; i++) await block(true).expect(204);
    await orders().expect(401);
    await block(false).expect(204);
    await orders().expect(401);
    expect((await AuditModel.find().sort({ _id: 1 }).lean()).map((e) => [e.action, e.target])).toEqual([
      ['customer.block', _id.toHexString()], ['customer.unblock', _id.toHexString()],
    ]);
    await block(true).expect(204);
    expect((await a.call('put', '/customers/x/blocked').send({ blocked: true })).status).toBe(404);
  });
});

describe('the audit log', () => {
  it('holds every action, with ids only', async () => {
    const a = await admin();
    const { number, charge } = await order({ name: 'Secret Person', phone: '+919812345678' });
    const shown = (await a.call('get', `/orders/${number}`)).body as { version: string };
    await a.call('put', `/orders/${number}/status`).send({ status: 'packed', tracking: 'TRACK-SECRET', version: shown.version }).expect(200);
    await a.call('post', `/payments/${charge}/refund`).send({ amount: 100_000, attempt: 0 }).expect(200);
    await a.call('get', '/exports/orders?q=Secret%20Person&status=packed').expect(200);
    await a.call('get', '/exports/transactions?from=2026-01-01').expect(200);
    await a.call('post', '/administrators').send({ name: 'Other Person', email: 'other@example.com', role: 'staff' }).expect(201);
    await AdminModel.create({ name: 'S', email: 's@example.com', passwordHash: await hashPassword('a long password'), role: 'staff', active: true });
    await request(app).post('/api/v1/admin/auth/sign-in').send({ email: 's@example.com', password: 'a long password' }).expect(200);
    await request(app).post('/api/v1/admin/auth/sign-in').send({ email: 's@example.com', password: 'a wrong password' }).expect(401);
    const log = await AuditModel.find().sort({ _id: 1 }).lean();
    expect(log.map((e) => e.action)).toEqual([
      'order.tracking', 'order.status', 'payment.refund', 'export.orders', 'export.transactions', 'admin.create', 'admin.sign-in',
    ]);
    expect(log.map((e) => e.target).slice(0, 4)).toEqual([number, number, charge, null]);
    expect(log[3]?.details).toEqual({ searched: true, status: 'packed', payment: null, method: null, type: null, from: null, to: null });
    const all = JSON.stringify(log);
    for (const secret of ['Secret', '9812345678', 'TRACK', 'example.com', 'Person', 'password', 'Road']) expect(all).not.toContain(secret);
  });

  it('is read by super-admins, with filters', async () => {
    const a = await admin();
    await audit(null, a.id, 'order.status', 'AAAA-1111-BBBB', { from: 'new', to: 'packed' });
    await audit(null, a.id, 'export.orders', null, { searched: false, status: null });
    const find = async (query: string) => items(await a.call('get', `/audit-log?${query}`).expect(200));
    expect((await find('')).map((e) => e.action)).toEqual(['export.orders', 'order.status']);
    expect(await find('action=order.status')).toMatchObject([{
      admin: 'The super-admin', target: 'AAAA-1111-BBBB', details: [{ name: 'from', value: 'new' }, { name: 'to', value: 'packed' }],
    }]);
    expect(await find('q=aaaa1111bbbb')).toHaveLength(1);
    expect(await find(`from=${dayOf(new Date())}`)).toHaveLength(2);
    expect(await find('to=2026-01-01')).toHaveLength(0);
  });

  it('is append-only', async () => {
    const a = await admin();
    await audit(null, a.id, 'export.orders', null);
    const entry = await AuditModel.findOne().orFail();
    entry.action = 'order.status';
    await expect(entry.save()).rejects.toThrow('append-only');
    const tries: (() => PromiseLike<unknown>)[] = [
      () => AuditModel.updateOne({}, { action: 'x' }), () => AuditModel.updateMany({}, { action: 'x' }), () => AuditModel.deleteOne({}),
      () => AuditModel.deleteMany({}), () => AuditModel.replaceOne({}, {}), () => AuditModel.findOneAndUpdate({}, { action: 'x' }),
      () => AuditModel.findOneAndDelete({}), () => AuditModel.findOneAndReplace({}, {}), () => AuditModel.findByIdAndDelete(entry._id),
      () => entry.deleteOne(), () => AuditModel.bulkWrite([{ deleteMany: { filter: {} } }]),
    ];
    for (const change of tries) await expect((async () => change())()).rejects.toThrow('append-only');
    expect(await AuditModel.countDocuments({ action: 'export.orders' })).toBe(1);
    for (const method of ['put', 'post'] as const) expect((await a.call(method, '/audit-log')).status).toBe(404);
  });

  it('a change that cannot be logged does not happen', async () => {
    const a = await admin();
    const { number } = await order();
    const shown = (await a.call('get', `/orders/${number}`)).body as { version: string };
    vi.spyOn(AuditModel, 'create').mockRejectedValue(new Error('full'));
    await a.call('put', `/orders/${number}/status`).send({ status: 'packed', version: shown.version }).expect(500);
    await a.call('get', '/exports/orders').expect(500);
    vi.restoreAllMocks();
    expect((await OrderModel.findOne({ number }).orFail().lean()).status).toBe('new');
  });
});

describe('CSV (AC2)', () => {
  it.each([
    ['=1+1', `"'=1+1"`], ['+91', `"'+91"`], ['-2', `"'-2"`], ['@SUM(A1)', `"'@SUM(A1)"`], ['\t=1', `"'\t=1"`], ['\r=1', `"'\r=1"`],
    ['  =1', `"'  =1"`], ['\n@x', `"'\n@x"`], ['＝1', `"'＝1"`], ['＋1', `"'＋1"`], [`${String.fromCharCode(0x200b)}=1`, `"'${String.fromCharCode(0x200b)}=1"`],
    [`${String.fromCharCode(0xa0)}=1`, `"'${String.fromCharCode(0xa0)}=1"`], ['say "hi", you', '"say ""hi"", you"'], ['a\r\nb', '"a\r\nb"'], ['a=b', '"a=b"'], ['', '""'],
  ])('%j is shown as text', (value, expected) => {
    expect(cell(value)).toBe(expected);
  });

  it('numbers stay numbers', () => {
    expect([cell(-12.5), cell(0), cell(null)]).toEqual(['-12.5', '0', '""']);
  });

  const text = async (who: Awaited<ReturnType<typeof admin>>, path: string) => {
    const res = await who.call('get', path).expect(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="\w+\.csv"$/);
    expect(res.headers['cache-control']).toBe('no-store');
    return res.text.replace(String.fromCharCode(0xfeff), '');
  };

  it('orders: the columns of the list and nothing more', async () => {
    const a = await admin();
    const { number } = await order({ at: '2026-11-01T18:30:00Z', name: '=HYPERLINK("http://x")', total: 123_456 });
    await order({ order: { status: 'packed' } });
    expect(await text(a, '/exports/orders?status=new')).toBe(
      '"Order","Customer","Phone","Date (India)","Total","Paid","Payment","Method","Status"\r\n' +
        `"${number}","'=HYPERLINK(""http://x"")","'+919876543210","2026-11-02",1234.56,1234.56,"paid","Online","new"\r\n`,
    );
  });

  it('transactions hold no personal data', async () => {
    const a = await admin();
    const { number, charge } = await order({ payment: { refundDue: 'second', amountRefunded: 5 } });
    expect(await text(a, '/exports/transactions?due=yes')).toBe(
      '"Payment","Order","Date (India)","Amount","Refunded","Status","Refund due","Refund"\r\n' +
        `"${charge}","${number}","2026-11-10",1000,0.05,"captured","second",""\r\n`,
    );
  });

  it('an empty list is a file with a head, and wrong filters are refused', async () => {
    const a = await admin();
    expect((await text(a, '/exports/orders')).split('\r\n')).toHaveLength(2);
    expect((await a.call('get', '/exports/orders?status=x')).status).toBe(400);
    expect(await AuditModel.countDocuments()).toBe(1);
  });

  it('every row of a large set, once, also to a slow reader; stops reading when the browser leaves', async () => {
    const a = await admin();
    const { _id } = await order();
    const template = await OrderModel.collection.findOne({ _id });
    const many = Array.from({ length: 12_000 }, (_, i) => ({
      ...template, _id: new Types.ObjectId(), number: `N${i}`, key: `k${i}`, gatewayOrder: `g${i}`, charge: null, placedAt: new Date(1_790_000_000_000 + (i % 7)),
      customer: null,
    }));
    await OrderModel.collection.insertMany(many);
    const numbers = (await text(a, '/exports/orders')).split('\r\n').slice(1, -1).map((line) => line.split(',')[0]);
    expect(numbers).toHaveLength(12_001);
    expect(new Set(numbers).size).toBe(12_001);

    const { token } = await createSession('admin', a.id);
    const server = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const nexts = vi.spyOn(mongoose.mongo.FindCursor.prototype, 'next');
    const open = () =>
      new Promise<http.IncomingMessage>((resolve) => {
        http.get({ port, host: '127.0.0.1', path: '/api/v1/admin/exports/orders', headers: { cookie: `admin-session=${token}` } }, resolve);
      });
    const stuck = await open();
    stuck.pause();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    const read = nexts.mock.calls.length;
    stuck.destroy();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(nexts.mock.calls.length - read).toBeLessThan(1_500);
    nexts.mockRestore();
    const slow = await open();
    let body = '';
    for await (const chunk of slow) {
      body += String(chunk);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(body.split('\r\n')).toHaveLength(12_003);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }, 60_000);
});
