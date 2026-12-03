import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { AuditModel } from '../src/modules/audit/audit.js';
import { createSession } from '../src/modules/auth/session.js';
import {
  createAdminProduct, deleteOrArchiveAdminProduct, duplicateAdminProduct, getAdminProduct, updateAdminProduct,
} from '../src/modules/catalogue/admin-product.service.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import { deleteCustomer } from '../src/modules/customers/customer.service.js';
import { type Order, OrderModel } from '../src/modules/orders/order.model.js';
import { takeStock } from '../src/modules/orders/stock.js';
import { ReviewModel } from '../src/modules/reviews/review.model.js';
import { TicketModel } from '../src/modules/support/ticket.model.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('merge');

// What S08, S10 and S11 share with orders, add-ons and the audit log.
const app = testApp({ RATE_LIMIT_MAX: '100000' });
let n = 0;
beforeEach(() => {
  n += 1;
});

const input = (extra = {}) => ({
  name: `Saree ${n}`, sku: `M-${n}`, mrp: 2_000, price: 1_000, status: 'active', addOns: ['fallPico'],
  variants: [{ sku: `M-${n}-1`, size: 'S', stock: 5 }, { sku: `M-${n}-2`, size: 'M', stock: 5 }], ...extra,
});
type Saved = Awaited<ReturnType<typeof getAdminProduct>>;
const edit = (p: Saved, variants = p.variants, extra = {}) => ({
  name: p.name, sku: p.sku, mrp: p.mrp, price: p.price, status: p.status, revision: p.revision,
  variants: variants.map((v) => ({ id: v.id, sku: v.sku, size: v.size, price: v.price, mrp: v.mrp })), ...extra,
});

const order = (customer: Types.ObjectId, product: Saved, extra: Partial<Order> = {}) =>
  OrderModel.create({
    number: randomUUID(), customer, key: randomUUID(), quote: 'q', quantity: 1,
    lines: [{
      product: new Types.ObjectId(product.id), variant: new Types.ObjectId(product.variants[0]?.id), name: product.name, slug: product.slug, sku: 'S',
      colour: 'Red', size: 'S', image: null, price: 1_000, mrp: 1_000, addOns: [], quantity: 1, lineTotal: 1_000,
    }],
    summary: { mrpTotal: 1_000, savings: 0, addOnTotal: 0, subtotal: 1_000, discount: 0, tax: null, shipping: 0, total: 1_000 },
    currency: 'INR', fulfilment: { type: 'delivery', name: 'Standard', time: '' },
    address: { recipient: 'R', phone: '+919800000000', address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
    contact: { name: 'A', phone: '+919800000000', email: '' }, status: 'new', paymentStatus: 'paid', stock: 'sold', expiresAt: new Date(), placedAt: new Date(),
    history: [], ...extra,
  });

async function customer() {
  const made = await CustomerModel.create({ phone: `+9198${String(Date.now()).slice(-6)}${String(n).padStart(2, '0')}`, name: 'Asha' });
  const { token, session } = await createSession('customer', made._id);
  const post = (path: string, body: object) =>
    request(app).post(`/api/v1${path}`).set('Cookie', `session=${token}`).set('X-CSRF-Token', session.csrfToken).send(body);
  return { id: made._id, phone: made.phone, post };
}
async function admin() {
  const made = await AdminModel.create({ name: 'Owner', email: `${randomUUID()}@example.com`, passwordHash: 'x', role: 'super-admin', active: true });
  const { token, session } = await createSession('admin', made._id);
  return {
    id: made._id,
    call: (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) =>
      request(app)[method](`/api/v1/admin${path}`).set('Cookie', `admin-session=${token}`).set('X-CSRF-Token', session.csrfToken).send(body),
  };
}

describe('products and add-ons', () => {
  it('are copied, kept when an editor does not send them, and changed when it does', async () => {
    const made = await createAdminProduct(input());
    expect((await duplicateAdminProduct(made.id)).addOns).toEqual(['fallPico']);
    const kept = await updateAdminProduct(made.id, edit(made));
    expect(kept.addOns).toEqual(['fallPico']);
    const changed = await updateAdminProduct(made.id, edit(kept, kept.variants, { addOns: ['underskirt'] }));
    expect(changed.addOns).toEqual(['underskirt']);
    expect((await updateAdminProduct(made.id, edit(changed, changed.variants, { addOns: [] }))).addOns).toEqual([]);
  });
});

describe('products and orders', () => {
  it('a product in any order is archived, another is deleted', async () => {
    const ordered = await createAdminProduct(input());
    await order(new Types.ObjectId(), ordered, { status: null, placedAt: null, paymentStatus: 'pending' });
    expect((await getAdminProduct(ordered.id)).inOrders).toBe(true);
    expect((await deleteOrArchiveAdminProduct(ordered.id)).action).toBe('archived');
    n += 1;
    const free = await createAdminProduct(input());
    expect((await deleteOrArchiveAdminProduct(free.id)).action).toBe('deleted');
    expect(await ProductModel.exists({ _id: free.id })).toBeNull();
  });

  it('a variant that is taken away leaves the order as it was', async () => {
    const made = await createAdminProduct(input());
    const placed = await order(new Types.ObjectId(), made);
    await updateAdminProduct(made.id, edit(made, made.variants.slice(1)));
    expect(await VariantModel.countDocuments({ product: made.id })).toBe(1);
    const { call } = await admin();
    expect((await call('get', `/orders/${placed.number}`).expect(200)).body).toMatchObject({ lines: [{ name: made.name }] });
    expect((await OrderModel.findById(placed._id).lean())?.lines[0]).toMatchObject({ name: made.name, size: 'S', price: 1_000 });
  });

  it('an editor that saves does not bring back stock that was sold meanwhile', async () => {
    const made = await createAdminProduct(input());
    const first = made.variants[0];
    if (!first) throw new Error('no variant');
    const line = { variant: new Types.ObjectId(first.id), product: new Types.ObjectId(made.id), quantity: 3 };
    await OrderModel.db.transaction((session) => takeStock(session, [line]));
    const saved = await updateAdminProduct(made.id, { ...edit(made), variants: edit(made).variants.map((v, i) => (i ? v : { ...v, stockDelta: 10 })) });
    expect(saved.variants.map((v) => v.stock)).toEqual([12, 5]);
  });
});

describe('reviews', () => {
  it('need an order of the same customer that was delivered', async () => {
    const product = await createAdminProduct(input());
    const me = await customer();
    const review = () => me.post(`/products/${product.slug}/reviews`, { rating: 5, comment: 'Very good' });
    await review().expect(403);
    await order(new Types.ObjectId(), product, { status: 'delivered' });
    const mine = await order(me.id, product, { status: 'cancelled' });
    await review().expect(403);
    await OrderModel.updateOne({ _id: mine._id }, { status: 'shipped' });
    await review().expect(403);
    await OrderModel.updateOne({ _id: mine._id }, { status: 'delivered' });
    await review().expect(201);
    await review().expect(409);
  });

  it('and tickets lose the person when the account is deleted, also at the same moment', async () => {
    const product = await createAdminProduct(input());
    const me = await customer();
    await order(me.id, product, { status: 'delivered' });
    await Promise.all([
      me.post(`/products/${product.slug}/reviews`, { rating: 5, comment: 'Very good' }),
      me.post('/support/tickets', { name: 'Asha', email: 'asha@example.com', phone: '', subject: 'Help', message: 'Please help' }),
      deleteCustomer({ _id: me.id, phone: me.phone }),
    ]);
    expect(await ReviewModel.countDocuments({ customer: me.id })).toBe(0);
    expect(await TicketModel.countDocuments({ customer: me.id })).toBe(0);
    expect(await ReviewModel.countDocuments({ authorName: 'Asha' })).toBe(0);
  });
});

describe('the audit log', () => {
  it('holds catalogue, content, review and ticket changes, without their contents', async () => {
    const { id, call } = await admin();
    const made = (await call('post', '/products', input()).expect(201)).body as Saved;
    await call('put', `/products/${made.id}`, edit(made)).expect(200);
    const variant = made.variants[0]?.id ?? '';
    await call('post', `/products/${made.id}/variants/${variant}/stock`, { delta: -2 }).expect(200);
    await call('post', `/products/${made.id}/variants/${variant}/stock`, { delta: -200 }).expect(409);
    const copy = (await call('post', `/products/${made.id}/duplicate`).expect(201)).body as Saved;
    await call('post', `/products/${copy.id}/archive`, {}).expect(200);
    await call('delete', `/products/${copy.id}`).expect(200);
    const category = (await call('post', '/categories', { name: `Cat ${n}`, level: 'main' }).expect(201)).body as { id: string };
    await call('delete', `/categories/${category.id}`).expect(204);
    const faq = (await call('post', '/content/faqs', { category: 'Secret', question: 'Secret?', answerHtml: '<p>Secret</p>' }).expect(201)).body as { id: string };
    await call('put', '/content/pages/shipping', { title: 'Secret', bodyHtml: '<p>Secret</p>', isPlaceholder: true, revision: 0 }).expect(200);
    const review = await ReviewModel.create({ product: made.id, customer: new Types.ObjectId(), authorName: 'Secret', rating: 5, title: '', comment: 'Secret', status: 'pending' });
    await call('post', `/reviews/${review._id.toHexString()}/approve`).expect(200);
    await call('delete', `/reviews/${review._id.toHexString()}`).expect(204);
    const ticket = await TicketModel.create({ ticketNumber: `T-${n}`, customer: null, name: 'Secret', email: 's@example.com', phone: '', subject: 'Secret', message: 'Secret', status: 'open' });
    await call('patch', `/support/tickets/${ticket._id.toHexString()}`, { status: 'resolved', adminNote: 'Secret' }).expect(200);

    const log = await AuditModel.find({ admin: id }).sort({ _id: 1 }).lean();
    expect(log.map((e) => [e.action, e.target])).toEqual([
      ['product.create', made.id], ['product.change', made.id], ['product.stock', made.id], ['product.duplicate', copy.id], ['product.archive', copy.id],
      ['product.delete', copy.id], ['category.create', category.id], ['category.delete', category.id], ['faq.create', faq.id], ['page.change', 'shipping'],
      ['review.approve', review._id.toHexString()], ['review.delete', review._id.toHexString()], ['ticket.change', ticket._id.toHexString()],
    ]);
    expect(log[2]?.details).toEqual({ variant, delta: -2, stock: 3 });
    expect(JSON.stringify(log)).not.toMatch(/secret|saree/i);
  });
});

describe('the content security policy', () => {
  it('allows Cloudinary pictures, Razorpay and Firebase together', async () => {
    const all = testApp({
      FIREBASE_PROJECT_ID: 'demo', FIREBASE_API_KEY: 'key', FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com', FIREBASE_APP_ID: '1:2:web:3',
      RAZORPAY_KEY_ID: 'rzp_test_Fake1', RAZORPAY_KEY_SECRET: 'fake', RAZORPAY_WEBHOOK_SECRET: 'fake', CLOUDINARY_URL: 'cloudinary://key:fake@demo',
    });
    const csp = String((await request(all).get('/api/v1/health/live')).headers['content-security-policy']);
    const part = (name: string) => csp.split(';').find((d) => d.trim().startsWith(name)) ?? '';
    expect(part('img-src')).toContain('https://res.cloudinary.com');
    expect(part('script-src')).toMatch(/recaptcha.*checkout\.razorpay\.com/);
    expect(part('frame-src')).toMatch(/recaptcha.*api\.razorpay\.com/);
    expect(part('connect-src')).toMatch(/googleapis/);
    expect(csp).not.toContain('unsafe');
  });
});
