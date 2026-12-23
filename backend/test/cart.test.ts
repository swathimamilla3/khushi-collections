import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession, Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSession } from '../src/modules/auth/session.js';
import { CartModel, MergeClaimModel, WishlistModel } from '../src/modules/cart/cart.model.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { CouponModel, CouponUseModel, WelcomeMemoryModel } from '../src/modules/coupons/coupon.model.js';
import {
  type Buyer, checkCoupon, commitCoupon, createCoupon, releaseCoupon, reserveCoupon,
} from '../src/modules/coupons/coupon.service.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import { customerForPhone, deleteCustomer } from '../src/modules/customers/customer.service.js';
import { priceCart } from '../src/modules/pricing/pricing.service.js';
import { discountFor, portion, shippingFor, taxFor, totalFor } from '../src/modules/pricing/rules.js';
import { saveSettings } from '../src/modules/settings/settings.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('cart');
const app = testApp({ RATE_LIMIT_MAX: '100000' });

interface Line {
  variantId: string;
  quantity: number;
  counted: number;
  lineTotal: number;
  addOns: string[];
  problem: string | null;
  item: { name: string; price: number; stock: number; addOns: { id: string; fee: number }[] } | null;
  seen?: { name: string; price: number } | null;
}
interface Summary {
  mrpTotal: number;
  savings: number;
  addOnTotal: number;
  subtotal: number;
  discount: number;
  tax: { label: string; rate: number; amount: number } | null;
  shipping: number | null;
  total: number;
}
interface CartBody {
  lines: Line[];
  quantity: number;
  summary: Summary;
  coupon: { code: string; problem: { code: string; message: string } | null } | null;
}
const cartOf = (res: request.Response) => res.body as CartBody;
const errorCode = (res: request.Response) => (res.body as { error?: { code?: string } }).error?.code;

let count = 0;
/** A product with one variant. */
async function product(fields: { price?: number; mrp?: number; stock?: number; addOns?: string[]; status?: string } = {}) {
  count += 1;
  const { price = 100_000, mrp = 150_000, stock = 10, ...rest } = fields;
  const created = await createProduct({
    name: `Product ${count}`, sku: `P-${count}`, price, mrp, status: 'active', ...rest,
    variants: [{ sku: `P-${count}-1`, stock }],
  });
  const variant = await VariantModel.findOne({ product: created._id }).orFail().lean();
  return { id: created._id.toHexString(), variantId: variant._id.toHexString() };
}

interface Client extends Buyer {
  call: (method: 'get' | 'post' | 'put' | 'delete', path: string) => request.Test;
  cookie: string;
}
async function customer(phone: string): Promise<Client> {
  const { _id } = await customerForPhone(phone);
  const { token, session } = await createSession('customer', _id);
  const cookie = `session=${token}`;
  return {
    _id, phone, cookie,
    call: (method, path) =>
      request(app)[method](`/api/v1${path}`).set('Cookie', cookie).set('X-CSRF-Token', session.csrfToken),
  };
}

const A = '+919876543210';
const B = '+919876543211';
const price = (body: object) => request(app).post('/api/v1/cart/price').send(body);
const line = (variantId: string, quantity = 1, extra = {}) => ({ variantId, quantity, ...extra });
const add = (me: Client, variantId: string, quantity = 1, extra = {}) =>
  me.call('post', '/cart/lines').send(line(variantId, quantity, extra));
const read = async (me: Client) => cartOf(await me.call('get', '/cart').expect(200));
const merge = (me: Client, body: object) => me.call('post', '/cart/merge').send({ id: randomUUID(), ...body });
const quantities = async (me: Client) => (await read(me)).lines.map((l) => [l.variantId, l.quantity]);
const wishes = async (me: Client) => ((await me.call('get', '/wishlist').expect(200)).body as { ids: string[] }).ids;

describe('pricing rules (AC2)', () => {
  it.each([
    [100, 500, 5], [101, 500, 5], [110, 500, 6], [109, 500, 5], [1, 4_999, 0], [1, 5_000, 1], [0, 5_000, 0],
    [99_999, 1_800, 18_000], [100_000_000_000_000, 10_000, 100_000_000_000_000],
  ])('rounds %i at %i to %i', (amount, rate, expected) => expect(portion(amount, rate)).toBe(expected));

  it('caps discounts at the subtotal', () => {
    expect(discountFor(1000, { kind: 'percentage', value: 1_250 })).toBe(125);
    expect(discountFor(1000, { kind: 'percentage', value: 10_000 })).toBe(1000);
    expect(discountFor(1000, { kind: 'fixed', value: 300 })).toBe(300);
    expect(discountFor(1000, { kind: 'fixed', value: 5000 })).toBe(1000);
  });

  it('taxes only when enabled', () => {
    expect(taxFor(1000, { enabled: true, rate: 1800 })).toBe(180);
    expect(taxFor(1000, { enabled: false, rate: 1800 })).toBe(0);
  });

  it('ships per item, and by Rapido for nothing', () => {
    expect(shippingFor({ type: 'delivery', methodCost: 5000 }, 3)).toBe(15_000);
    expect(shippingFor({ type: 'rapido' }, 3)).toBe(0);
  });

  it('never goes below zero', () => {
    expect(totalFor({ subtotal: 100, tax: 10, shipping: 5, discount: 50 })).toBe(65);
    expect(totalFor({ subtotal: 100, tax: 0, shipping: 0, discount: 500 })).toBe(0);
  });
});

describe('the pricing service', () => {
  it('adds everything up', async () => {
    await saveSettings({ addOnFees: { fallPico: 5_000, underskirt: 20_000 }, tax: { enabled: true, label: 'GST', rate: 500 } });
    const one = await product({ price: 100_010, mrp: 150_000, addOns: ['fallPico', 'underskirt'] });
    const two = await product({ price: 50_000, mrp: 50_000 });
    await createCoupon({ code: 'TEN', kind: 'percentage', value: 1000, startsAt: '2026-01-01T00:00:00Z' });
    const cart = cartOf(await price({ lines: [line(one.variantId, 2, { addOns: ['fallPico'] }), line(two.variantId)], coupon: 'ten' }).expect(200));
    // 2 x (100010 + 5000) + 50000
    expect(cart.summary).toEqual({
      mrpTotal: 350_000, savings: 99_980, addOnTotal: 10_000, subtotal: 260_020, discount: 26_002,
      discountLines: [{ key: 'coupon', label: 'Coupon', amount: 26_002 }], walletBalance: 0, walletApplied: 0,
      tax: { label: 'GST', rate: 500, amount: 13_001 }, shipping: null, total: 247_019,
    });
    expect(cart.quantity).toBe(3);
  });

  it('charges shipping when checkout knows it', async () => {
    const { variantId } = await product();
    const choices = [{ variantId, quantity: 3, addOns: [] }];
    expect((await priceCart(choices, { fulfilment: { type: 'delivery', methodCost: 4_000 } })).summary).toMatchObject({ shipping: 12_000, total: 312_000 });
    expect((await priceCart(choices, { fulfilment: { type: 'rapido' } })).summary).toMatchObject({ shipping: 0, total: 300_000 });
  });

  it('stacks year-end, member and wallet discounts', async () => {
    await saveSettings({ promotions: { memberRate: 1500, yearEndSlabs: [{ spend: 599_900, save: 140_000 }] } });
    const { variantId } = await product({ price: 300_000, mrp: 300_000, stock: 10 });
    // subtotal 600_000 reaches the slab; member 15% = 90_000; wallet caps at 20% of the 370_000 total.
    const summary = (await priceCart([{ variantId, quantity: 2, addOns: [] }], { member: true, wallet: { balance: 100_000, use: true } })).summary;
    expect(summary.discountLines).toEqual([
      { key: 'year-end', label: 'Year End Sale', amount: 140_000 },
      { key: 'member', label: 'Member discount (15%)', amount: 90_000 },
    ]);
    expect(summary.discount).toBe(230_000);
    expect(summary.walletBalance).toBe(100_000);
    expect(summary.walletApplied).toBe(74_000);
    expect(summary.total).toBe(296_000);
  });

  it('keeps the member discount off until settings enable it', async () => {
    const { variantId } = await product({ price: 300_000, mrp: 300_000, stock: 10 });
    const summary = (await priceCart([{ variantId, quantity: 2, addOns: [] }], { member: true })).summary;
    expect(summary.discount).toBe(0);
    expect(summary.discountLines).toEqual([]);
  });

  it('does not stack coupon with year-end sale slab (either coupon or year-end)', async () => {
    await saveSettings({ promotions: { memberRate: 0, yearEndSlabs: [{ spend: 599_900, save: 140_000 }] } });
    const { variantId } = await product({ price: 300_000, mrp: 300_000, stock: 10 });
    // Without coupon: Year End Sale ₹1,400 applies automatically.
    const withoutCoupon = (await priceCart([{ variantId, quantity: 2, addOns: [] }])).summary;
    expect(withoutCoupon.discountLines).toEqual([{ key: 'year-end', label: 'Year End Sale', amount: 140_000 }]);
    expect(withoutCoupon.discount).toBe(140_000);
    // With 20% coupon (₹1,200): only the coupon applies, NOT both.
    const withCoupon = (await priceCart([{ variantId, quantity: 2, addOns: [] }], {
      coupon: () => ({ kind: 'percentage', value: 2000 }),
    })).summary;
    expect(withCoupon.discountLines).toEqual([{ key: 'coupon', label: 'Coupon', amount: 120_000 }]);
    expect(withCoupon.discount).toBe(120_000);
    expect(withCoupon.total).toBe(480_000);
  });

  it('works inside a transaction', async () => {
    const { variantId } = await product();
    const total = await mongoose.connection.transaction(async (session) =>
      (await priceCart([{ variantId, quantity: 1, addOns: [] }], { session })).summary.total);
    expect(total).toBe(100_000);
  });

  it('ignores every price a client sends (AC1)', async () => {
    await saveSettings({ addOnFees: { fallPico: 5_000 } });
    const { variantId } = await product({ addOns: ['fallPico'] });
    const tampered = {
      lines: [line(variantId, 1, {
        addOns: ['fallPico'], price: 1, mrp: 1, unitPrice: 1, lineTotal: 1, fee: 0, stock: 999, seen: { price: 1 }, item: { price: 1 },
      })],
      summary: { total: 1 }, subtotal: 1, discount: 99_999, tax: 0, shipping: -5, total: 1, fulfilment: { type: 'delivery', methodCost: -100_000 },
    };
    const clean = cartOf(await price({ lines: [line(variantId, 1, { addOns: ['fallPico'] })] }));
    expect(cartOf(await price(tampered).expect(200))).toEqual(clean);
    expect(clean.summary.total).toBe(105_000);
    const me = await customer(A);
    await me.call('post', '/cart/lines').send({ ...tampered.lines[0], total: 1 }).expect(200);
    await me.call('put', `/cart/lines/${variantId}`).send({ ...tampered.lines[0], quantity: 2 }).expect(200);
    expect((await read(me)).summary.total).toBe(210_000);
    await merge(me, { lines: [{ ...tampered.lines[0] }], total: 1 }).expect(200);
    expect((await read(me)).summary.total).toBe(315_000);
  });

  it.each([
    {}, { lines: 'x' }, { lines: [{}] },
    ...[0, -1, 1.5, '2', null, 1000, 1e21].map((quantity) => ({ lines: [{ variantId: 'a'.repeat(24), quantity }] })),
    { lines: [{ variantId: { $ne: null }, quantity: 1 }] },
    { lines: [line('a'.repeat(24)), line('a'.repeat(24))] },
    { lines: [line('a'.repeat(24), 1, { addOns: ['free'] })] },
    { lines: Array.from({ length: 101 }, (_, n) => line(String(n).padStart(24, '0'))) },
    { lines: [], coupon: { $gt: '' } },
  ])('refuses %j', async (body) => {
    await price(body).expect(400);
  });

  it('offers add-ons only where both the product and a fee allow them', async () => {
    await saveSettings({ addOnFees: { fallPico: 5_000, underskirt: null } });
    const both = await product({ addOns: ['fallPico', 'underskirt'] });
    const none = await product();
    const chosen = { addOns: ['fallPico', 'underskirt'] };
    const cart = cartOf(await price({ lines: [line(both.variantId, 1, chosen), line(none.variantId, 1, chosen)] }));
    expect(cart.lines.map((l) => l.addOns)).toEqual([['fallPico'], []]);
    expect(cart.summary.addOnTotal).toBe(5_000);
    const { slug } = await ProductModel.findById(both.id).orFail().lean();
    const detail = (await request(app).get(`/api/v1/products/${slug}`)).body as { addOns: unknown };
    expect(detail.addOns).toEqual([{ id: 'fallPico', label: 'Fall & Pico', fee: 5_000 }]);
  });

  it('keeps what cannot be bought, marked and not counted', async () => {
    const sold = await product({ stock: 0 });
    const few = await product({ stock: 2 });
    const gone = await product();
    await ProductModel.updateOne({ _id: gone.id }, { status: 'inactive' });
    const draft = await product({ status: 'draft' });
    const unknown = 'f'.repeat(24);
    const cart = cartOf(await price({ lines: [sold, few, gone, draft, { variantId: unknown }].map((p) => line(p.variantId, 5)) }));
    expect(cart.lines.map((l) => [l.problem, l.counted, l.lineTotal])).toEqual([
      ['out-of-stock', 0, 0], ['quantity', 2, 200_000], ['unavailable', 0, 0], ['unavailable', 0, 0], ['unavailable', 0, 0],
    ]);
    // Nothing is told about products that are not public.
    expect(cart.lines.slice(2).map((l) => l.item)).toEqual([null, null, null]);
    expect(cart.quantity).toBe(2);
    expect(cart.summary).toMatchObject({ total: 200_000, mrpTotal: 300_000 });
  });

  it('keeps settings that price things out of the public settings', async () => {
    await saveSettings({ addOnFees: { fallPico: 1 }, tax: { enabled: true, rate: 1 } });
    expect(Object.keys((await request(app).get('/api/v1/settings/public')).body as object)).not.toContain('tax');
  });
});

describe('a customer\'s cart', () => {
  it('adds, changes and removes', async () => {
    const me = await customer(A);
    const { variantId } = await product({ stock: 5 });
    await add(me, variantId, 2).expect(200);
    expect(cartOf(await add(me, variantId, 3).expect(200)).lines).toMatchObject([{ quantity: 5 }]);
    expect(errorCode(await add(me, variantId).expect(409))).toBe('NOT_ENOUGH_STOCK');
    await me.call('put', `/cart/lines/${variantId}`).send({ quantity: 1 }).expect(200);
    expect(await quantities(me)).toEqual([[variantId, 1]]);
    expect(cartOf(await me.call('delete', `/cart/lines/${variantId}`).expect(200)).lines).toEqual([]);
    await me.call('delete', `/cart/lines/${variantId}`).expect(200);
    expect(errorCode(await me.call('put', `/cart/lines/${variantId}`).send({ quantity: 1 }).expect(404))).toBe('LINE_NOT_FOUND');
  });

  it('refuses what cannot be bought', async () => {
    const me = await customer(A);
    expect(errorCode(await add(me, (await product({ stock: 0 })).variantId).expect(409))).toBe('OUT_OF_STOCK');
    expect(errorCode(await add(me, (await product({ status: 'draft' })).variantId).expect(409))).toBe('UNAVAILABLE');
    expect(errorCode(await add(me, 'f'.repeat(24)).expect(409))).toBe('UNAVAILABLE');
    await add(me, 'x').expect(400);
    await me.call('put', '/cart/lines/%00').send({ quantity: 1 }).expect(400);
  });

  it('loses nothing when several requests add at once', async () => {
    const me = await customer(A);
    const items = await Promise.all([1, 2, 3].map(() => product()));
    const same = await product({ stock: 3 });
    const results = await Promise.all([
      ...items.map((p) => add(me, p.variantId)), ...[1, 2, 3, 4, 5].map(() => add(me, same.variantId)),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(6);
    expect((await read(me)).lines.map((l) => l.quantity).sort()).toEqual([1, 1, 1, 3]);
  });

  it('shows that a price changed until the customer has seen it, and charges the new one', async () => {
    const me = await customer(A);
    const { variantId } = await product();
    await add(me, variantId);
    await VariantModel.updateOne({ _id: variantId }, { price: 120_000 });
    const [changed] = (await read(me)).lines;
    expect(changed?.seen?.price).toBe(100_000);
    expect(changed?.lineTotal).toBe(120_000);
    const after = cartOf(await me.call('post', '/cart/accept-prices').expect(200));
    expect(after.lines[0]?.seen?.price).toBe(120_000);
  });

  it('remembers the name of a product that is gone', async () => {
    const me = await customer(A);
    const { id, variantId } = await product();
    await add(me, variantId);
    const { name } = await ProductModel.findByIdAndDelete(id).orFail().lean();
    await VariantModel.deleteOne({ _id: variantId });
    expect((await read(me)).lines).toMatchObject([{ problem: 'unavailable', item: null, seen: { name } }]);
  });

  it('belongs to its customer only', async () => {
    const [a, b] = [await customer(A), await customer(B)];
    const [p, q] = [await product(), await product()];
    await add(a, p.variantId, 2);
    await a.call('put', `/wishlist/${p.id}`).expect(200);
    await add(b, q.variantId);
    expect(await quantities(b)).toEqual([[q.variantId, 1]]);
    expect(await wishes(b)).toEqual([]);
    expect(errorCode(await b.call('put', `/cart/lines/${p.variantId}`).send({ quantity: 9, customer: String(a._id), _id: String(a._id) }))).toBe('LINE_NOT_FOUND');
    await b.call('delete', `/cart/lines/${p.variantId}`).send({ customer: String(a._id) });
    await b.call('delete', `/wishlist/${p.id}`);
    await merge(b, { lines: [line(q.variantId)], customer: String(a._id), _id: String(a._id) }).expect(200);
    expect(await quantities(a)).toEqual([[p.variantId, 2]]);
    expect(await wishes(a)).toEqual([p.id]);
  });

  const writes = [
    ['post', '/cart/lines'], ['put', `/cart/lines/${'a'.repeat(24)}`], ['delete', `/cart/lines/${'a'.repeat(24)}`],
    ['post', '/cart/accept-prices'], ['put', '/cart/coupon'], ['delete', '/cart/coupon'], ['post', '/cart/merge'],
    ['put', `/wishlist/${'a'.repeat(24)}`], ['delete', `/wishlist/${'a'.repeat(24)}`],
  ] as const;

  it.each(writes)('%s %s needs the session and its CSRF token', async (method, path) => {
    const me = await customer(A);
    await request(app)[method](`/api/v1${path}`).send({}).expect(401);
    const other = await customer(B);
    for (const token of ['', 'x']) {
      const res = await request(app)[method](`/api/v1${path}`).set('Cookie', me.cookie).set('X-CSRF-Token', token).send({});
      expect(errorCode(res)).toBe('CSRF_REFUSED');
    }
    const foreign = await other.call(method, path).set('Cookie', me.cookie).send({});
    expect(errorCode(foreign)).toBe('CSRF_REFUSED');
  });

  it('reads need the session', async () => {
    await request(app).get('/api/v1/cart').expect(401);
    await request(app).get('/api/v1/wishlist').expect(401);
  });
});

describe('merging at sign-in', () => {
  it('adds quantities up to the stock, once', async () => {
    const me = await customer(A);
    const p = await product({ stock: 5 });
    const q = await product({ stock: 2 });
    await add(me, p.variantId, 2);
    const body = { id: randomUUID(), lines: [line(p.variantId, 2), line(q.variantId, 2)], wishlist: [p.id] };
    expect((await merge(me, body).expect(200)).body).toEqual({ reduced: false });
    expect(await quantities(me)).toEqual([[p.variantId, 4], [q.variantId, 2]]);
    // A lost answer, or the other tab.
    for (let n = 0; n < 3; n++) await merge(me, body).expect(200);
    expect(await quantities(me)).toEqual([[p.variantId, 4], [q.variantId, 2]]);
    expect((await merge(me, { lines: [line(p.variantId, 4)] })).body).toEqual({ reduced: true });
    expect(await quantities(me)).toEqual([[p.variantId, 5], [q.variantId, 2]]);
  });

  it('adds once for simultaneous requests', async () => {
    const me = await customer(A);
    const p = await product({ stock: 100 });
    const body = { id: randomUUID(), lines: [line(p.variantId, 2)] };
    const results = await Promise.all([1, 2, 3, 4, 5, 6].map(() => merge(me, body)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await quantities(me)).toEqual([[p.variantId, 2]]);
  });

  it('gives one guest cart to one customer', async () => {
    const [a, b] = [await customer(A), await customer(B)];
    const p = await product();
    const body = { id: randomUUID(), lines: [line(p.variantId)], wishlist: [p.id] };
    await Promise.all([merge(a, body), merge(b, body)]);
    await merge(a, body);
    await merge(b, body);
    expect([...(await quantities(a)), ...(await quantities(b))]).toHaveLength(1);
    expect([...(await wishes(a)), ...(await wishes(b))]).toEqual([p.id]);
    expect(JSON.stringify(await MergeClaimModel.find().lean())).not.toContain(String(a._id));
  });

  it('does not bring back what was removed meanwhile', async () => {
    const me = await customer(A);
    const p = await product();
    const body = { id: randomUUID(), lines: [line(p.variantId)] };
    await merge(me, body);
    await me.call('delete', `/cart/lines/${p.variantId}`);
    await merge(me, body);
    expect(await quantities(me)).toEqual([]);
  });

  it('keeps sold-out items and drops unknown ones', async () => {
    const me = await customer(A);
    const sold = await product({ stock: 0 });
    const res = await merge(me, { lines: [line(sold.variantId, 4), line('f'.repeat(24))], wishlist: ['e'.repeat(24)] }).expect(200);
    expect(res.body).toEqual({ reduced: true });
    expect((await read(me)).lines).toMatchObject([{ problem: 'out-of-stock', counted: 0 }]);
    expect(await wishes(me)).toEqual([]);
  });

  it('takes the guest\'s coupon only when there is none', async () => {
    const me = await customer(A);
    for (const code of ['ONE', 'TWO']) await createCoupon({ code, kind: 'fixed', value: 100, startsAt: '2026-01-01T00:00:00Z' });
    await merge(me, { coupon: 'one' }).expect(200);
    await merge(me, { coupon: 'two' }).expect(200);
    await merge(me, { coupon: 'nonsense' }).expect(200);
    expect((await read(me)).coupon?.code).toBe('ONE');
  });

  it.each([{ id: 'x' }, { id: null }, { lines: [{ variantId: 'x', quantity: 1 }] }, { wishlist: ['x'] }, { wishlist: Array.from({ length: 201 }, () => 'a'.repeat(24)) }])(
    'refuses %j',
    async (body) => {
      await merge(await customer(A), body).expect(400);
      expect(await CartModel.countDocuments()).toBe(0);
    },
  );
});

describe('the wishlist', () => {
  it('is safe to repeat and newest first', async () => {
    const me = await customer(A);
    const [p, q] = [await product(), await product()];
    for (const id of [p.id, q.id, q.id]) await me.call('put', `/wishlist/${id}`).expect(200);
    expect(await wishes(me)).toEqual([q.id, p.id]);
    for (let n = 0; n < 2; n++) await me.call('delete', `/wishlist/${q.id}`).expect(200);
    expect(await wishes(me)).toEqual([p.id]);
    await me.call('put', `/wishlist/${'f'.repeat(24)}`).expect(404);
    await me.call('put', '/wishlist/x').expect(400);
  });

  it('keeps all simultaneous additions', async () => {
    const me = await customer(A);
    const items = await Promise.all([1, 2, 3, 4].map(() => product()));
    await Promise.all(items.map((p) => me.call('put', `/wishlist/${p.id}`)));
    expect(await wishes(me)).toHaveLength(4);
  });

  it('shows products for guests and customers, marking those that are gone', async () => {
    const [p, gone] = [await product({ stock: 0 }), await product({ status: 'draft' })];
    const res = await request(app).post('/api/v1/wishlist/products').send({ ids: [gone.id, p.id, p.id] }).expect(200);
    expect(res.body).toMatchObject({ items: [{ id: gone.id, product: null }, { id: p.id, product: { inStock: false } }] });
    await request(app).post('/api/v1/wishlist/products').send({ ids: ['x'] }).expect(400);
  });
});

const coupon = (fields: object = {}) =>
  createCoupon({ code: 'CODE', kind: 'fixed', value: 10_000, startsAt: '2026-01-01T00:00:00Z', ...fields });
const inTransaction = <T>(work: (session: ClientSession) => Promise<T>) => mongoose.connection.transaction(work);
const reserve = (buyer: Buyer, order = new Types.ObjectId(), code = 'CODE', subtotal = 100_000) =>
  inTransaction((session) => reserveCoupon(session, { order, code, subtotal, buyer })).then(() => order);
const uses = async () => (await CouponModel.findOne({ code: 'CODE' }).orFail().lean()).uses;

describe('coupons (AC2)', () => {
  it.each([
    { code: 'x' }, { code: 'has space' }, { value: 0 }, { value: 1.5 }, { value: -5 }, { kind: 'percentage', value: 10_001 },
    { kind: 'gift' }, { minOrder: -1 }, { maxUses: 0 }, { startsAt: '2026-01-01' }, { startsAt: '2026-01-01T00:00:00' },
    { endsAt: '2026-01-01T00:00:00Z' }, { audience: 'all' },
  ])('cannot be created with %j', async (fields) => {
    await expect(coupon(fields)).rejects.toMatchObject({ status: 400 });
  });

  it('has one spelling', async () => {
    await coupon({ code: 'Mixed-10' });
    await expect(coupon({ code: 'mixed-10' })).rejects.toMatchObject({ code: 'COUPON_TAKEN' });
    const { variantId } = await product();
    expect(cartOf(await price({ lines: [line(variantId)], coupon: ' mIxEd-10 ' })).summary.discount).toBe(10_000);
  });

  it('checks exact instants, whatever zone they were written in', async () => {
    await coupon({ startsAt: '2026-06-01T00:00:00+05:30', endsAt: '2026-06-02T00:00:00+05:30' });
    const at = async (now: string) => (await checkCoupon({ code: 'CODE', subtotal: 1, buyer: null, now: new Date(now) })).problem;
    expect(await at('2026-05-31T18:29:59.999Z')).toBe('INVALID');
    expect(await at('2026-05-31T18:30:00Z')).toBeNull();
    expect(await at('2026-06-01T18:29:59.999Z')).toBeNull();
    expect(await at('2026-06-01T18:30:00Z')).toBe('EXPIRED');
  });

  it('needs the minimum order, counting the subtotal before the discount', async () => {
    await coupon({ minOrder: 200_000 });
    const { variantId } = await product();
    const at = async (n: number) => cartOf(await price({ lines: [line(variantId, n)], coupon: 'CODE' }));
    expect(await at(1)).toMatchObject({ summary: { discount: 0, total: 100_000 }, coupon: { problem: { code: 'MINIMUM' } } });
    expect(await at(2)).toMatchObject({ summary: { discount: 10_000, total: 190_000 }, coupon: { problem: null } });
  });

  it('reaches zero, not less, also with tax', async () => {
    await saveSettings({ tax: { enabled: true, rate: 1_000 } });
    await coupon({ value: 999_999_999 });
    const { variantId } = await product();
    expect(cartOf(await price({ lines: [line(variantId)], coupon: 'CODE' })).summary).toMatchObject({ discount: 100_000, total: 10_000 });
    await saveSettings({});
    expect(cartOf(await price({ lines: [line(variantId)], coupon: 'CODE' })).summary.total).toBe(0);
  });

  it('is kept in the cart, uses nothing up, and stops when it no longer fits', async () => {
    await coupon({ minOrder: 150_000, maxUses: 1 });
    const me = await customer(A);
    const { variantId } = await product();
    await add(me, variantId);
    expect(errorCode(await me.call('put', '/cart/coupon').send({ code: 'code' }).expect(409))).toBe('COUPON_MINIMUM');
    await add(me, variantId);
    for (let n = 0; n < 3; n++) await me.call('put', '/cart/coupon').send({ code: 'code' }).expect(200);
    expect((await read(me)).summary.discount).toBe(10_000);
    expect(await uses()).toBe(0);
    await me.call('put', `/cart/lines/${variantId}`).send({ quantity: 1 });
    expect(await read(me)).toMatchObject({ summary: { discount: 0 }, coupon: { problem: { code: 'MINIMUM' } } });
    await CouponModel.updateOne({}, { active: false });
    expect((await read(me)).coupon?.problem?.code).toBe('INVALID');
    expect((cartOf(await me.call('delete', '/cart/coupon').expect(200))).coupon).toBeNull();
  });

  it('asks guests to sign in for a welcome coupon', async () => {
    await coupon({ audience: 'welcome' });
    const { variantId } = await product();
    expect(cartOf(await price({ lines: [line(variantId)], coupon: 'CODE' })).coupon?.problem?.code).toBe('SIGN_IN');
  });

  it('limits guessing per address, whatever X-Forwarded-For says, and not the use of real codes', async () => {
    await coupon();
    const { variantId } = await product();
    const guess = (code: string, n = 0) => price({ lines: [line(variantId)], coupon: code }).set('X-Forwarded-For', `10.0.0.${n}`);
    for (let n = 0; n < 30; n++) expect(cartOf(await guess('CODE')).coupon?.problem).toBeNull();
    for (let n = 0; n < 20; n++) expect(cartOf(await guess(`WRONG${n}`, n)).coupon?.problem?.code).toBe('INVALID');
    expect(cartOf(await guess('CODE', 99))).toMatchObject({ summary: { discount: 0 }, coupon: { problem: { code: 'LIMITED' } } });
  });

  it('limits guessing per customer, also by merging and in parallel', async () => {
    await coupon();
    const me = await customer(A);
    const results = await Promise.all(Array.from({ length: 25 }, (_, n) => me.call('put', '/cart/coupon').send({ code: `WRONG${n}` })));
    expect(results.filter((r) => errorCode(r) === 'COUPON_INVALID').length).toBeLessThanOrEqual(20);
    expect(errorCode(await me.call('put', '/cart/coupon').send({ code: 'CODE' }).expect(429))).toBe('COUPON_LIMITED');
    await merge(me, { coupon: 'CODE' }).expect(200);
    expect((await read(me)).coupon).toBeNull();
  });

  it('lists only those meant for it, while they work', async () => {
    await coupon({ code: 'SHOWN', listed: true, maxUses: 5 });
    await coupon({ code: 'HIDDEN' });
    await coupon({ code: 'INACTIVE', listed: true, active: false });
    await coupon({ code: 'ENDED', listed: true, endsAt: '2026-01-02T00:00:00Z' });
    await coupon({ code: 'FUTURE', listed: true, startsAt: '2099-01-02T00:00:00Z' });
    await coupon({ code: 'EMPTY', listed: true, maxUses: 1 });
    await CouponModel.updateOne({ code: 'EMPTY' }, { uses: 1 });
    const { items } = (await request(app).get('/api/v1/coupons').expect(200)).body as { items: object[] };
    expect(items).toEqual([
      { code: 'SHOWN', description: '', kind: 'fixed', value: 10_000, minOrder: 0, endsAt: null, audience: 'regular' },
    ]);
  });
});

describe('using coupons (AC3)', () => {
  it('never exceeds the maximum with parallel reservations', async () => {
    await coupon({ maxUses: 3 });
    const buyers = await Promise.all(Array.from({ length: 12 }, (_, n) => customer(`+9198765433${String(n).padStart(2, '0')}`)));
    const results = await Promise.allSettled(buyers.map((b) => reserve(b)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'COUPON_USED_UP' });
    expect(await uses()).toBe(3);
    expect(await CouponUseModel.countDocuments()).toBe(3);
  });

  it('stays exact while reservations and releases mix', async () => {
    await coupon({ maxUses: 2 });
    const buyers = await Promise.all(Array.from({ length: 8 }, (_, n) => customer(`+9198765433${String(n).padStart(2, '0')}`)));
    await Promise.allSettled(buyers.map(async (b) => {
      const order = await reserve(b);
      await inTransaction((s) => releaseCoupon(s, order));
    }));
    expect(await uses()).toBe(await CouponUseModel.countDocuments());
    expect(await uses()).toBe(0);
  });

  it('reserves once per order', async () => {
    await coupon({ maxUses: 5 });
    const me = await customer(A);
    const order = new Types.ObjectId();
    await Promise.all([1, 2, 3].map(() => reserve(me, order)));
    expect(await uses()).toBe(1);
    await coupon({ code: 'OTHER' });
    await expect(reserve(me, order, 'OTHER')).rejects.toMatchObject({ code: 'COUPON_CHANGED' });
  });

  it('commits and releases once', async () => {
    await coupon({ maxUses: 1 });
    const me = await customer(A);
    const order = await reserve(me);
    const release = () => inTransaction((s) => releaseCoupon(s, order));
    expect([await release(), await release()]).toEqual([true, false]);
    expect(await uses()).toBe(0);
    expect(await inTransaction((s) => commitCoupon(s, order))).toBe(false);
    const second = await reserve(me);
    for (let n = 0; n < 2; n++) expect(await inTransaction((s) => commitCoupon(s, second))).toBe(true);
    expect(await inTransaction((s) => releaseCoupon(s, second))).toBe(false);
    expect(await uses()).toBe(1);
  });

  it('takes nothing when the order fails', async () => {
    await coupon({ maxUses: 1 });
    const me = await customer(A);
    await expect(inTransaction(async (s) => {
      await reserveCoupon(s, { order: new Types.ObjectId(), code: 'CODE', subtotal: 1, buyer: me });
      throw new Error('no stock');
    })).rejects.toThrow('no stock');
    expect(await uses()).toBe(0);
    expect(await CouponUseModel.countDocuments()).toBe(0);
  });

  it('checks again when reserving', async () => {
    await coupon({ minOrder: 500 });
    const me = await customer(A);
    await expect(reserve(me, undefined, 'CODE', 499)).rejects.toMatchObject({ code: 'COUPON_MINIMUM' });
    await CouponModel.updateOne({}, { endsAt: new Date(0) });
    await expect(reserve(me)).rejects.toMatchObject({ code: 'COUPON_EXPIRED' });
  });

  it('gives a welcome coupon once to each customer, also in parallel', async () => {
    await coupon({ audience: 'welcome' });
    const [a, b] = [await customer(A), await customer(B)];
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => reserve(a)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await expect(reserve(a)).rejects.toMatchObject({ code: 'COUPON_WELCOME_USED' });
    await reserve(b);
    // Reserved by their own unpaid order it is still theirs, but not once that order is paid.
    await a.call('put', '/cart/coupon').send({ code: 'CODE' }).expect(200);
    const [own] = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    await inTransaction((s) => commitCoupon(s, own ?? new Types.ObjectId()));
    expect(errorCode(await a.call('put', '/cart/coupon').send({ code: 'CODE' }))).toBe('COUPON_WELCOME_USED');
    expect(await uses()).toBe(2);
  });

  it('gives a welcome coupon back when the order is not paid', async () => {
    await coupon({ audience: 'welcome' });
    const me = await customer(A);
    const order = await reserve(me);
    await inTransaction((s) => releaseCoupon(s, order));
    await reserve(me);
  });
});

describe('deleting the account', () => {
  beforeEach(() => coupon({ audience: 'welcome' }));
  const remove = async (me: Client) => deleteCustomer(me);

  it('removes cart, wishlist and personal coupon data', async () => {
    const [a, b] = [await customer(A), await customer(B)];
    const p = await product();
    for (const me of [a, b]) {
      await add(me, p.variantId);
      await me.call('put', `/wishlist/${p.id}`);
      await inTransaction((s) => reserveCoupon(s, { order: new Types.ObjectId(), code: 'CODE', subtotal: 1, buyer: me }));
    }
    await remove(a);
    expect(await CartModel.find({}, '_id').lean()).toMatchObject([{ _id: b._id }]);
    expect(await WishlistModel.countDocuments()).toBe(1);
    const left = JSON.stringify([await CouponUseModel.find().lean(), await WelcomeMemoryModel.find().lean()]);
    expect(left).not.toContain(String(a._id));
    expect(left).not.toContain(A.slice(3));
    expect(left).toContain(String(b._id));
    expect(await uses()).toBe(2);
  });

  it('does not give the welcome coupon to the same phone again, but to others', async () => {
    const a = await customer(A);
    const order = await reserve(a);
    await inTransaction((s) => commitCoupon(s, order));
    await remove(a);
    const again = await customer(A);
    await expect(reserve(again)).rejects.toMatchObject({ code: 'COUPON_WELCOME_USED' });
    expect(errorCode(await again.call('put', '/cart/coupon').send({ code: 'CODE' }))).toBe('COUPON_WELCOME_USED');
    await reserve(await customer(B));
    // Other coupons are not affected, and nothing links them.
    await coupon({ code: 'OTHER', audience: 'welcome' });
    await reserve(again, undefined, 'OTHER');
    // Deleting a second time keeps it.
    await remove(again);
    await expect(reserve(await customer(A))).rejects.toMatchObject({ code: 'COUPON_WELCOME_USED' });
  });

  it('forgets it when the pending order is released afterwards', async () => {
    const a = await customer(A);
    const order = await reserve(a);
    await remove(a);
    await inTransaction((s) => releaseCoupon(s, order));
    expect(await WelcomeMemoryModel.countDocuments()).toBe(0);
    await reserve(await customer(A));
  });

  it('remembers nothing about regular coupons', async () => {
    await coupon({ code: 'PLAIN' });
    const a = await customer(A);
    await reserve(a, undefined, 'PLAIN');
    await remove(a);
    expect(await WelcomeMemoryModel.countDocuments()).toBe(0);
  });

  it('is not undone by a request that was on its way', async () => {
    const a = await customer(A);
    const p = await product();
    await Promise.all([remove(a), ...[1, 2, 3].map(() => add(a, p.variantId)), a.call('put', `/wishlist/${p.id}`)]);
    expect(await CustomerModel.countDocuments()).toBe(0);
    expect(await CartModel.countDocuments()).toBe(0);
    expect(await WishlistModel.countDocuments()).toBe(0);
  });
});
