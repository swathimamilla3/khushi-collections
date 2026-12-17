import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { createSession } from '../src/modules/auth/session.js';
import { CartModel } from '../src/modules/cart/cart.model.js';
import { ProductModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { AddressModel } from '../src/modules/customers/address.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import { OrderModel } from '../src/modules/orders/order.model.js';
import { createMockGateway } from '../src/modules/payments/mock.js';
import { ShippingMethodModel } from '../src/modules/shipping/shipping.js';
import { TrackedLinkModel } from '../src/modules/tracking/tracking.model.js';
import { isBotUserAgent } from '../src/modules/tracking/tracking.service.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('tracking');

let app: ReturnType<typeof testApp>;

beforeEach(() => {
  app = testApp({ RATE_LIMIT_MAX: '100000' }, { gateway: createMockGateway() });
});

async function adminCall(path: string) {
  const made = await AdminModel.create({
    name: 'Admin',
    email: `${randomUUID()}@example.com`,
    passwordHash: 'x',
    role: 'super-admin',
    active: true,
  });
  const { token, session } = await createSession('admin', made._id);
  return request(app)
    .get(`/api/v1/admin${path}`)
    .set('Cookie', `admin-session=${token}`)
    .set('X-CSRF-Token', session.csrfToken);
}

async function setupBuyerCheckout(pricePaise = 149900) {
  const customer = await CustomerModel.create({
    name: 'Priya',
    phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
    email: `${randomUUID()}@example.com`,
  });
  const address = await AddressModel.create({
    customer: customer._id,
    label: 'Home',
    recipient: 'Priya',
    phone: customer.phone,
    address: '12 MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pin: '560001',
    isDefault: true,
  });
  const productSku = `PROD-${randomUUID().slice(0, 8)}`;
  const product = await ProductModel.create({
    name: 'Kanchipuram Silk Saree',
    slug: `kanchipuram-silk-${randomUUID().slice(0, 6)}`,
    sku: productSku,
    searchText: 'kanchipuram silk saree',
    status: 'active',
    price: pricePaise,
    mrp: pricePaise + 10000,
  });
  const variant = await VariantModel.create({
    product: product._id,
    sku: `SKU-${randomUUID().slice(0, 8)}`,
    colour: { name: 'Red', hex: '#991b1b' },
    size: 'Free Size',
    price: pricePaise,
    mrp: pricePaise + 10000,
    stock: 10,
    position: 0,
  });
  const method = await ShippingMethodModel.create({
    name: 'Standard Delivery',
    cost: 0,
    time: '3-5 days',
    description: 'Free shipping',
    active: true,
    position: 1,
  });
  await CartModel.create({
    _id: customer._id,
    lines: [{ variant: variant._id, quantity: 1, addOns: [], seen: { name: product.name, price: pricePaise } }],
  });
  const { token, session } = await createSession('customer', customer._id);
  const cookie = `session=${token}`;
  const csrf = session.csrfToken;
  const body = {
    addressId: address._id.toHexString(),
    fulfilment: { type: 'delivery', methodId: method._id.toHexString() },
  };
  return { customer, cookie, csrf, body, product, variant };
}

describe('Tier 1: Tracked redirect links (/r/:code)', () => {
  it('redirects with UTM params, sets readable kc_ref cookie, and atomically records human opens', async () => {
    await TrackedLinkModel.create({
      code: 'Ab12Cd34',
      campaign: 'wa-recovery-2026-12-17',
      customerName: 'Ananya',
      customerPhone: '+919876543210',
      destinationPath: '/product/kanchipuram-silk-saree',
      productSlug: 'kanchipuram-silk-saree',
    });

    const first = await request(app)
      .get('/r/Ab12Cd34')
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15')
      .expect(302);

    expect(first.headers.location).toBe(
      '/product/kanchipuram-silk-saree?utm_source=whatsapp&utm_campaign=wa-recovery-2026-12-17&utm_content=Ab12Cd34',
    );
    expect(first.headers['cache-control']).toBe('no-store');
    const cookies = first.headers['set-cookie'] as unknown as string[];
    const refCookie = cookies.find((c) => c.startsWith('kc_ref=Ab12Cd34'));
    expect(refCookie).toBeDefined();
    expect(refCookie).toContain('SameSite=Lax');
    expect(refCookie).toContain('Path=/');
    expect(refCookie).not.toContain('HttpOnly');

    const afterFirst = await TrackedLinkModel.findOne({ code: 'Ab12Cd34' }).lean();
    expect(afterFirst?.openCount).toBe(1);
    expect(afterFirst?.botOpenCount).toBe(0);
    expect(afterFirst?.firstOpenAt).toBeInstanceOf(Date);
    expect(afterFirst?.lastOpenAt).toBeInstanceOf(Date);
    expect(afterFirst?.userAgents).toHaveLength(1);

    const firstOpenAt = afterFirst!.firstOpenAt!.getTime();

    // Second human open increments openCount and keeps original firstOpenAt.
    await request(app)
      .get('/r/Ab12Cd34')
      .set('User-Agent', 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0')
      .expect(302);

    const afterSecond = await TrackedLinkModel.findOne({ code: 'Ab12Cd34' }).lean();
    expect(afterSecond?.openCount).toBe(2);
    expect(afterSecond?.firstOpenAt?.getTime()).toBe(firstOpenAt);
    expect(afterSecond?.lastOpenAt!.getTime()).toBeGreaterThanOrEqual(firstOpenAt);
    expect(afterSecond?.userAgents).toHaveLength(2);
  });

  it('redirects unknown or malformed codes to / without erroring', async () => {
    const unknown = await request(app).get('/r/doesnotexist').expect(302);
    expect(unknown.headers.location).toBe('/');

    const malformed = await request(app).get('/r/!!bad!!').expect(302);
    expect(malformed.headers.location).toBe('/');
  });

  it('splits bot/preview UAs from human opens so WhatsApp link preview does not inflate counts', async () => {
    expect(isBotUserAgent('WhatsApp/2.23.20.0 A')).toBe(true);
    expect(isBotUserAgent('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isBotUserAgent('Slackbot-LinkExpanding 1.0 (preview)')).toBe(true);
    expect(isBotUserAgent('MyCustomCrawler/1.0')).toBe(true);
    expect(isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe(false);

    await TrackedLinkModel.create({
      code: 'BotTest1',
      campaign: 'wa-recovery-2026-12-17',
      customerName: 'Meera',
      customerPhone: '+919876543211',
      destinationPath: '/product/banarasi-saree',
      productSlug: 'banarasi-saree',
    });

    await request(app).get('/r/BotTest1').set('User-Agent', 'WhatsApp/2.23.20.0 A').expect(302);
    await request(app).get('/r/BotTest1').set('User-Agent', 'facebookexternalhit/1.1').expect(302);

    const afterBots = await TrackedLinkModel.findOne({ code: 'BotTest1' }).lean();
    expect(afterBots?.openCount).toBe(0);
    expect(afterBots?.botOpenCount).toBe(2);
    expect(afterBots?.firstOpenAt).toBeNull();
    expect(afterBots?.lastOpenAt).toBeNull();

    // Now a real human clicks
    await request(app).get('/r/BotTest1').set('User-Agent', 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0').expect(302);
    const afterHuman = await TrackedLinkModel.findOne({ code: 'BotTest1' }).lean();
    expect(afterHuman?.openCount).toBe(1);
    expect(afterHuman?.botOpenCount).toBe(2);
    expect(afterHuman?.firstOpenAt).toBeInstanceOf(Date);
  });
});

describe('Tier 2: Conversion tie-back at order creation', () => {
  it('attributes an order to an unconverted tracked link, stores trackingRef, and never overwrites a converted link', async () => {
    await TrackedLinkModel.create({
      code: 'Conv1234',
      campaign: 'wa-recovery-2026-12-17',
      customerName: 'Priya',
      customerPhone: '+919876543210',
      destinationPath: '/product/kanchipuram-silk',
      productSlug: 'kanchipuram-silk',
      openCount: 1,
      firstOpenAt: new Date(),
      lastOpenAt: new Date(),
    });

    const buyer = await setupBuyerCheckout(149900);
    const quoteRes = await request(app)
      .post('/api/v1/checkout/quote')
      .set('Cookie', buyer.cookie)
      .set('X-CSRF-Token', buyer.csrf)
      .send(buyer.body)
      .expect(200);

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', buyer.cookie)
      .set('X-CSRF-Token', buyer.csrf)
      .send({
        ...buyer.body,
        quote: quoteRes.body.id,
        key: randomUUID(),
        ref: 'Conv1234',
      })
      .expect(201);

    const savedOrder = await OrderModel.findOne({ number: orderRes.body.number }).lean();
    expect(savedOrder?.trackingRef).toBe('Conv1234');

    const link = await TrackedLinkModel.findOne({ code: 'Conv1234' }).lean();
    expect(link?.convertedAt).toBeInstanceOf(Date);
    expect(link?.orderId?.toHexString()).toBe(savedOrder?._id.toHexString());
    expect(link?.orderNumber).toBe(savedOrder?.number);
    expect(link?.orderAmount).toBe(savedOrder?.summary.total);

    // Second order with the same ref must succeed without overwriting the first conversion
    const buyer2 = await setupBuyerCheckout(250000);
    const quote2 = await request(app)
      .post('/api/v1/checkout/quote')
      .set('Cookie', buyer2.cookie)
      .set('X-CSRF-Token', buyer2.csrf)
      .send(buyer2.body)
      .expect(200);

    await request(app)
      .post('/api/v1/orders')
      .set('Cookie', buyer2.cookie)
      .set('X-CSRF-Token', buyer2.csrf)
      .send({
        ...buyer2.body,
        quote: quote2.body.id,
        key: randomUUID(),
        ref: 'Conv1234',
      })
      .expect(201);

    const linkAfterSecond = await TrackedLinkModel.findOne({ code: 'Conv1234' }).lean();
    expect(linkAfterSecond?.orderNumber).toBe(savedOrder?.number);
    expect(linkAfterSecond?.orderAmount).toBe(savedOrder?.summary.total);
  });

  it('never blocks an order when ref does not match any tracked link', async () => {
    const buyer = await setupBuyerCheckout(99900);
    const quoteRes = await request(app)
      .post('/api/v1/checkout/quote')
      .set('Cookie', buyer.cookie)
      .set('X-CSRF-Token', buyer.csrf)
      .send(buyer.body)
      .expect(200);

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Cookie', buyer.cookie)
      .set('X-CSRF-Token', buyer.csrf)
      .send({
        ...buyer.body,
        quote: quoteRes.body.id,
        key: randomUUID(),
        ref: 'NoSuchCode',
      })
      .expect(201);

    expect(orderRes.body.number).toBeTruthy();
  });
});

describe('Tier 4: Admin tracking stats endpoint', () => {
  it('requires admin auth and computes accurate totals and campaign filtering', async () => {
    await request(app).get('/api/v1/admin/tracking').expect(401);

    const now = new Date();
    await TrackedLinkModel.create([
      {
        code: 'Link0001',
        campaign: 'camp-a',
        customerName: 'Asha',
        customerPhone: '+919000000001',
        destinationPath: '/product/saree-1',
        productSlug: 'saree-1',
        openCount: 3,
        botOpenCount: 1,
        firstOpenAt: now,
        lastOpenAt: now,
        convertedAt: now,
        orderNumber: 'ORD1-1111-1111',
        orderAmount: 150000,
      },
      {
        code: 'Link0002',
        campaign: 'camp-a',
        customerName: 'Bhavna',
        customerPhone: '+919000000002',
        destinationPath: '/product/saree-2',
        productSlug: 'saree-2',
        openCount: 2,
        botOpenCount: 0,
        firstOpenAt: now,
        lastOpenAt: now,
      },
      {
        code: 'Link0003',
        campaign: 'camp-a',
        customerName: 'Chitra',
        customerPhone: '+919000000003',
        destinationPath: '/product/saree-3',
        productSlug: 'saree-3',
        openCount: 0,
        botOpenCount: 2,
      },
      {
        code: 'Link0004',
        campaign: 'camp-b',
        customerName: 'Divya',
        customerPhone: '+919000000004',
        destinationPath: '/product/saree-4',
        productSlug: 'saree-4',
        openCount: 1,
        botOpenCount: 0,
        firstOpenAt: now,
        lastOpenAt: now,
        convertedAt: now,
        orderNumber: 'ORD2-2222-2222',
        orderAmount: 200000,
      },
    ]);

    const allRes = await adminCall('/tracking');
    expect(allRes.status).toBe(200);
    expect(allRes.body.campaigns).toEqual(['camp-a', 'camp-b']);
    expect(allRes.body.totals).toEqual({
      sent: 4,
      opened: 3,
      uniqueOpens: 3,
      totalOpens: 6,
      botOpens: 3,
      conversions: 2,
      conversionRate: 50,
      revenue: 350000,
    });
    expect(allRes.body.items).toHaveLength(4);

    const filtered = await adminCall('/tracking?campaign=camp-a');
    expect(filtered.status).toBe(200);
    expect(filtered.body.totals).toEqual({
      sent: 3,
      opened: 2,
      uniqueOpens: 2,
      totalOpens: 5,
      botOpens: 3,
      conversions: 1,
      conversionRate: 33.3,
      revenue: 150000,
    });
    expect(filtered.body.items).toHaveLength(3);
  });
});
