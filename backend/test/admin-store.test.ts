import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { AuditModel } from '../src/modules/audit/audit.js';
import { createSession } from '../src/modules/auth/session.js';
import { CategoryModel } from '../src/modules/catalogue/category.model.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { CouponModel, CouponUseModel } from '../src/modules/coupons/coupon.model.js';
import { createCoupon, reserveCoupon } from '../src/modules/coupons/coupon.service.js';
import { MediaAssetModel } from '../src/modules/media/media.model.js';
import { isPublicIdReferenced } from '../src/modules/media/media.service.js';
import { createLocalStorage, type StorageAdapter } from '../src/modules/media/storage.js';
import { createGateway } from '../src/modules/payments/create.js';
import { loadConfig } from '../src/config/config.js';
import { pricingSettings, SettingsModel, serviceCities } from '../src/modules/settings/settings.js';
import { activeMethods, createShippingMethod, ShippingMethodModel } from '../src/modules/shipping/shipping.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('admin-store');

let dir: string;
let storage: StorageAdapter;
let app: ReturnType<typeof testApp>;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'admin-store-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));
beforeEach(async () => {
  await Promise.all(mongoose.modelNames().map((name) => mongoose.connection.collection(mongoose.model(name).collection.name).deleteMany({})));
  storage = { ...createLocalStorage('store-test', dir), owns: (id) => id.startsWith('store/test/'), delete: () => Promise.resolve() };
  app = testApp({ RATE_LIMIT_MAX: '100000' }, { storage });
});

type Method = 'get' | 'post' | 'put' | 'delete';
async function signIn(role: 'super-admin' | 'staff' = 'super-admin', to = app) {
  const made = await AdminModel.create({ name: 'A', email: `${randomUUID()}@example.com`, passwordHash: 'x', role, active: true });
  const { token, session } = await createSession('admin', made._id);
  return (method: Method, url: string) =>
    request(to)[method](`/api/v1/admin${url}`).set('Cookie', `admin-session=${token}`).set('X-CSRF-Token', session.csrfToken);
}
const code = (res: request.Response) => (res.body as { error?: { code?: string } }).error?.code;
const actions = async () => (await AuditModel.find().sort({ at: 1, _id: 1 }).lean()).map((e) => e.action);

const general = (more = {}) => ({
  tagline: 'Hello', description: 'One', searchHints: ['sarees'], contact: { email: 'hello@example.com', phone: '1800', address: 'Street' },
  social: { instagram: 'https://example.com/i', youtube: '', whatsapp: '' }, logo: null, footerLogo: null, favicon: null, revision: 0, ...more,
});
async function picture() {
  const publicId = `store/test/${randomUUID()}`;
  const url = `/api/v1/media/local/${randomUUID()}.webp`;
  await MediaAssetModel.create({ publicId, url, width: 1, height: 1, bytes: 1, uploadedBy: new Types.ObjectId() });
  return { publicId, url };
}

describe('who may', () => {
  const paths: [Method, string][] = [
    ['get', '/settings'], ['put', '/settings/general'], ['put', '/settings/fees'], ['put', '/settings/tax'], ['put', '/settings/cities'],
    ['get', '/shipping-methods'], ['post', '/shipping-methods'], ['put', '/shipping-methods/order'],
    ['get', '/coupons'], ['post', '/coupons'], ['delete', `/coupons/${'a'.repeat(24)}`], ['get', '/payment-status'],
  ];
  it.each(paths)('%s %s: super-admins only', async (method, url) => {
    const staff = await signIn('staff');
    expect((await staff(method, url).send({})).status).toBe(403);
    expect((await request(app)[method](`/api/v1/admin${url}`).send({})).status).toBe(401);
    expect(await AuditModel.countDocuments()).toBe(0);
  });
});

describe('settings', () => {
  it('reach the store at once, and one part leaves the others', async () => {
    const call = await signIn();
    await call('put', '/settings/tax').send({ tax: { enabled: true, label: 'GST', rate: 500 }, revision: 0 }).expect(200);
    await call('put', '/settings/fees').send({ addOnFees: { fallPico: 5_000, underskirt: null }, revision: 1 }).expect(200);
    await call('put', '/settings/cities').send({ serviceCities: ['Chennai', ' chennai ', 'Pune'], revision: 2 }).expect(200);
    const saved = await call('put', '/settings/general').send(general({ revision: 3 })).expect(200);
    expect(saved.body).toMatchObject({ revision: 4, tagline: 'Hello', tax: { rate: 500 }, store: { currency: 'INR' } });
    expect(await pricingSettings()).toEqual({ addOnFees: { fallPico: 5_000, underskirt: null }, tax: { enabled: true, label: 'GST', rate: 500 } });
    expect(await serviceCities()).toEqual(['chennai', 'Pune']);
    const shown = await request(app).get('/api/v1/settings/public').expect(200);
    expect(shown.body).toEqual({
      tagline: 'Hello', description: 'One', searchHints: ['sarees'], contact: { email: 'hello@example.com', phone: '1800', address: 'Street' },
      social: { instagram: 'https://example.com/i', youtube: '', whatsapp: '' }, logo: null, footerLogo: null, favicon: null,
    });
    expect(await actions()).toEqual(['settings.tax', 'settings.fees', 'settings.cities', 'settings.general']);
  });

  it('refuses what was not seen, also when two save first at once', async () => {
    const call = await signIn();
    const tax = (rate: number, revision: number) => call('put', '/settings/tax').send({ tax: { enabled: true, label: 'GST', rate }, revision });
    const both = await Promise.all([tax(100, 0), tax(200, 0)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(code(await tax(300, 0))).toBe('CONFLICT');
    expect(code(await tax(300, 7))).toBe('CONFLICT');
    expect(await SettingsModel.countDocuments()).toBe(1);
    expect(await AuditModel.countDocuments()).toBe(1);
  });

  it.each([
    ['general', { ...general(), contact: { email: 'no', phone: '', address: '' } }],
    ['general', { ...general(), social: { instagram: 'javascript:alert(1)', youtube: '', whatsapp: '' } }],
    ['general', { ...general(), logo: undefined }],
    ['fees', { addOnFees: { fallPico: 1.5, underskirt: null }, revision: 0 }],
    ['fees', { addOnFees: { fallPico: -1, underskirt: null }, revision: 0 }],
    ['fees', { addOnFees: { fallPico: 1 }, revision: 0 }],
    ['tax', { tax: { enabled: true, label: 'GST', rate: 10_001 }, revision: 0 }],
    ['tax', { tax: { enabled: true, label: '', rate: 1 }, revision: 0 }],
    ['cities', { serviceCities: [''], revision: 0 }],
    ['cities', { serviceCities: ['Pune'] }],
  ])('%s refuses %j', async (part, body) => {
    const call = await signIn();
    expect((await call('put', `/settings/${part}`).send(body)).status).toBe(400);
    expect(await SettingsModel.countDocuments()).toBe(0);
  });

  it('never stores what is not a setting, such as a secret', async () => {
    const call = await signIn();
    await call('put', '/settings/general').send({ ...general(), keySecret: 'x', tax: { enabled: true, label: 'a', rate: 1 } }).expect(200);
    const doc = await SettingsModel.collection.findOne({});
    expect(Object.keys(doc ?? {})).not.toContain('keySecret');
    expect((await pricingSettings()).tax.enabled).toBe(false);
  });

  it('pictures: only ones uploaded here, kept while used', async () => {
    const call = await signIn();
    const logo = await picture();
    const foreign = { url: 'https://example.com/x.png', publicId: 'other/x' };
    expect(code(await call('put', '/settings/general').send(general({ logo: foreign })))).toBe('INVALID_MEDIA');
    await call('put', '/settings/general').send(general({ logo, favicon: logo })).expect(200);
    expect(await isPublicIdReferenced(logo.publicId)).toBe(true);
    const shown = (await request(app).get('/api/v1/settings/public')).body as Record<string, unknown>;
    expect(shown).toMatchObject({ logo: logo.url, footerLogo: logo.url, favicon: logo.url });
    expect(JSON.stringify(shown)).not.toContain(logo.publicId);
    await call('put', '/settings/general').send(general({ favicon: logo, revision: 1 })).expect(200);
    expect(await MediaAssetModel.countDocuments()).toBe(1);
    await call('put', '/settings/general').send(general({ revision: 2 })).expect(200);
    expect(await MediaAssetModel.countDocuments()).toBe(0);
  });
});

describe('shipping methods', () => {
  const method = (more = {}) => ({ name: 'Standard', cost: 5_000, time: '5 days', description: '', active: true, ...more });

  it('are added, changed, ordered, disabled and deleted', async () => {
    const call = await signIn();
    const made: { id: string; revision: number }[] = [];
    for (const name of ['A', 'B', 'C']) made.push((await call('post', '/shipping-methods').send(method({ name })).expect(201)).body as never);
    const [a, b, c] = made.map((m) => m.id) as [string, string, string];
    const names = async () => (await activeMethods()).map((m) => m.name);
    expect(await names()).toEqual(['A', 'B', 'C']);
    await call('put', '/shipping-methods/order').send({ ids: [c, a, b] }).expect(200);
    expect(await names()).toEqual(['C', 'A', 'B']);
    await call('put', `/shipping-methods/${a}`).send(method({ name: 'A', active: false, revision: 0 })).expect(200);
    expect(await names()).toEqual(['C', 'B']);
    expect(code(await call('put', `/shipping-methods/${a}`).send(method({ revision: 0 })))).toBe('CONFLICT');
    expect(code(await call('delete', `/shipping-methods/${a}?revision=0`))).toBe('CONFLICT');
    expect((await call('delete', `/shipping-methods/${a}`)).status).toBe(400);
    await call('delete', `/shipping-methods/${a}?revision=1`).expect(204);
    expect((await call('delete', `/shipping-methods/${a}?revision=1`)).status).toBe(404);
    expect(await ShippingMethodModel.countDocuments()).toBe(2);
    expect(await actions()).toEqual([
      'shipping.create', 'shipping.create', 'shipping.create', 'shipping.order', 'shipping.change', 'shipping.delete',
    ]);
  });

  it('refuses an order that leaves one out, repeats one or is out of date', async () => {
    const call = await signIn();
    const a = (await createShippingMethod({ name: 'A', cost: 0 }))._id.toHexString();
    const b = (await createShippingMethod({ name: 'B', cost: 0, position: 1 }))._id.toHexString();
    for (const ids of [[a], [a, a], [a, b, 'a'.repeat(24)]]) expect(code(await call('put', '/shipping-methods/order').send({ ids }))).toBe('CONFLICT');
  });

  it.each([{ cost: -1 }, { cost: 1.5 }, { name: '' }, { cost: '5' }, { active: undefined }])('refuses %j', async (more) => {
    const call = await signIn();
    expect((await call('post', '/shipping-methods').send(method(more))).status).toBe(400);
  });

  it('changes one that was made before revisions existed', async () => {
    const call = await signIn();
    const old = await createShippingMethod({ name: 'Old', cost: 0 });
    await ShippingMethodModel.collection.updateOne({ _id: old._id }, { $unset: { revision: 1 } });
    const res = await call('put', `/shipping-methods/${old._id.toHexString()}`).send(method({ revision: 0 })).expect(200);
    expect(res.body).toMatchObject({ revision: 1 });
  });
});

describe('coupons', () => {
  const coupon = (more = {}) => ({
    code: 'welcome10', description: 'Ten', kind: 'percentage', value: 1_000, minOrder: 0, maxUses: null, startsAt: '2026-01-01T00:00:00Z',
    endsAt: null, active: true, audience: 'regular', listed: true, ...more,
  });
  const change = (more = {}) => {
    const body: Record<string, unknown> = coupon({ revision: 0, ...more });
    delete body.code;
    delete body.audience;
    return body;
  };

  it('are added, changed, disabled and deleted', async () => {
    const call = await signIn();
    const made = (await call('post', '/coupons').send(coupon()).expect(201)).body as { id: string; code: string };
    expect(made.code).toBe('WELCOME10');
    expect(code(await call('post', '/coupons').send(coupon()))).toBe('COUPON_TAKEN');
    const listed = async () => ((await request(app).get('/api/v1/coupons')).body as { items: unknown[] }).items.length;
    expect(await listed()).toBe(1);
    const off = await call('put', `/coupons/${made.id}`).send({ ...change({ active: false }), code: 'OTHER', audience: 'welcome', uses: 99 }).expect(200);
    expect(off.body).toMatchObject({ code: 'WELCOME10', audience: 'regular', uses: 0, state: 'disabled', revision: 1 });
    expect(await listed()).toBe(0);
    expect(code(await call('put', `/coupons/${made.id}`).send(change()))).toBe('CONFLICT');
    expect(code(await call('delete', `/coupons/${made.id}?revision=0`))).toBe('CONFLICT');
    await call('delete', `/coupons/${made.id}?revision=1`).expect(204);
    expect((await call('get', `/coupons/${made.id}`)).status).toBe(404);
    expect(await actions()).toEqual(['coupon.create', 'coupon.change', 'coupon.delete']);
  });

  it('that an order uses stay, and their uses survive a change', async () => {
    const call = await signIn();
    const made = await createCoupon(coupon());
    const id = made._id.toHexString();
    await mongoose.connection.transaction(async (session) => {
      await reserveCoupon(session, { order: new Types.ObjectId(), code: 'WELCOME10', subtotal: 10_000, buyer: { _id: new Types.ObjectId(), phone: '+919876543210' } });
    });
    expect(code(await call('delete', `/coupons/${id}?revision=0`))).toBe('COUPON_USED');
    const changed = await call('put', `/coupons/${id}`).send(change({ maxUses: 1 })).expect(200);
    expect(changed.body).toMatchObject({ uses: 1, state: 'used-up' });
    expect(await CouponUseModel.countDocuments()).toBe(1);
  });

  it('a deletion and an order at the same moment: never an order with a coupon that is gone', async () => {
    const call = await signIn();
    for (let n = 0; n < 8; n += 1) {
      const id = (await createCoupon(coupon({ code: `RACE${n}` })))._id.toHexString();
      const take = mongoose.connection.transaction(async (session) => {
        await reserveCoupon(session, { order: new Types.ObjectId(), code: `RACE${n}`, subtotal: 10_000, buyer: { _id: new Types.ObjectId(), phone: '+919876543210' } });
      }).then(() => true, () => false);
      const [taken, removed] = await Promise.all([take, call('delete', `/coupons/${id}?revision=0`)]);
      expect(taken).toBe(removed.status !== 204);
      expect(await CouponUseModel.countDocuments({ coupon: new Types.ObjectId(id) })).toBe(taken ? 1 : 0);
    }
  });

  it('are found by the start of the code, state and start date', async () => {
    const call = await signIn();
    const past = '2026-01-01T00:00:00Z';
    await createCoupon(coupon({ code: 'WORKS' }));
    await createCoupon(coupon({ code: 'OFF', active: false }));
    await createCoupon(coupon({ code: 'LATER', startsAt: '2090-05-05T00:00:00Z' }));
    await createCoupon(coupon({ code: 'OVER', endsAt: '2026-01-02T00:00:00Z' }));
    const full = await createCoupon(coupon({ code: 'FULL', maxUses: 1, startsAt: past }));
    await CouponModel.updateOne({ _id: full._id }, { uses: 1 });
    const codes = async (query: string) => ((await call('get', `/coupons?${query}`).expect(200)).body as { items: { code: string; state: string }[] }).items;
    for (const [state, name] of [['working', 'WORKS'], ['disabled', 'OFF'], ['scheduled', 'LATER'], ['expired', 'OVER'], ['used-up', 'FULL']]) {
      expect((await codes(`state=${state}`)).map((c) => [c.code, c.state])).toEqual([[name, state]]);
    }
    expect((await codes('q=wor')).map((c) => c.code)).toEqual(['WORKS']);
    expect(await codes('q=.*')).toEqual([]);
    expect((await codes('from=2090-05-05')).map((c) => c.code)).toEqual(['LATER']);
    expect(await codes('')).toHaveLength(5);
  });

  it.each([{ value: 10_001 }, { value: 0 }, { value: 1.5 }, { endsAt: '2025-01-01T00:00:00Z' }, { maxUses: 0 }, { minOrder: -1 }])('refuses %j when changed too', async (more) => {
    const call = await signIn();
    expect((await call('post', '/coupons').send(coupon(more))).status).toBe(400);
    const id = (await createCoupon(coupon()))._id.toHexString();
    expect((await call('put', `/coupons/${id}`).send(change(more))).status).toBe(400);
  });
});

describe('payment status', () => {
  it('says where payments go, and nothing of a key', async () => {
    const call = await signIn();
    expect((await call('get', '/payment-status').expect(200)).body).toEqual({ provider: 'mock', environment: 'mock', currency: 'INR', lastNotice: null });
    const env = { PAYMENT_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_Abcdefgh', RAZORPAY_KEY_SECRET: 'secretvalue', RAZORPAY_WEBHOOK_SECRET: 'hookvalue' };
    const real = testApp({ RATE_LIMIT_MAX: '100000', ...env }, { gateway: createGateway(loadConfig({ NODE_ENV: 'test', ...env })) });
    const res = await (await signIn('super-admin', real))('get', '/payment-status').expect(200);
    expect(res.body).toMatchObject({ provider: 'razorpay', environment: 'test' });
    for (const secret of ['Abcdefgh', 'secretvalue', 'hookvalue', 'rzp_']) expect(res.text).not.toContain(secret);
  });
});

describe('the audit entry and the change', () => {
  it('neither exists without the other', async () => {
    const call = await signIn();
    const product = await createProduct({ name: 'Saree', sku: 'A-1', price: 1_000, mrp: 1_000, status: 'active', images: [], variants: [{ sku: 'A-1-1', stock: 5 }] });
    const id = product._id.toHexString();
    const variant = await VariantModel.findOne({ product: product._id }).lean();
    const category = (await call('post', '/categories').send({ name: 'Cat', level: 'main', parent: null }).expect(201)).body as { id: string };
    const method = await createShippingMethod({ name: 'A', cost: 0 });
    vi.spyOn(AuditModel, 'create').mockRejectedValue(new Error('no log'));
    for (const [verb, url, body] of [
      ['post', `/products/${id}/variants/${variant?._id.toHexString()}/stock`, { delta: 3 }],
      ['post', `/products/${id}/archive`, {}],
      ['post', `/products/${id}/duplicate`, {}],
      ['delete', `/products/${id}`, {}],
      ['delete', `/categories/${category.id}`, {}],
      ['put', '/settings/tax', { tax: { enabled: true, label: 'GST', rate: 100 }, revision: 0 }],
      ['delete', `/shipping-methods/${method._id.toHexString()}?revision=0`, {}],
      ['post', '/coupons', { code: 'NOLOG', kind: 'fixed', value: 100, startsAt: '2026-01-01T00:00:00Z' }],
    ] as [Method, string, object][]) expect((await call(verb, url).send(body)).status, url).toBe(500);
    vi.restoreAllMocks();
    expect((await VariantModel.findOne().lean())?.stock).toBe(5);
    expect((await ProductModel.find().lean()).map((p) => p.status)).toEqual(['active']);
    expect(await CategoryModel.countDocuments()).toBe(1);
    expect(await SettingsModel.countDocuments()).toBe(0);
    expect(await ShippingMethodModel.countDocuments()).toBe(1);
    expect(await CouponModel.countDocuments()).toBe(0);
  });
});
