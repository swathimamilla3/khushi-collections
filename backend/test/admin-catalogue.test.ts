import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { setProductOrderCheck } from '../src/modules/catalogue/order-usage.js';
import { ProductModel, SkuModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { createLocalStorage } from '../src/modules/media/storage.js';
import type { PhoneProof } from '../src/modules/phone/phone.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('admin-catalogue');

const sentOtps = new Map<string, string>();
const phoneProof: PhoneProof = {
  kind: 'code',
  send: (phone, code) => {
    sentOtps.set(phone, code);
    return Promise.resolve();
  },
};

let uploadDir: string;
let app: ReturnType<typeof testApp>;

beforeAll(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), 'store-admin-cat-'));
  const storage = createLocalStorage('cat-test', uploadDir);
  app = testApp({ RATE_LIMIT_MAX: '100000' }, { phoneProof, storage });
});

afterAll(async () => {
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});

beforeEach(() => {
  sentOtps.clear();
});

const cookieOf = (res: request.Response) => {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.[0]?.split(';')[0] ?? '';
};

async function signInAdmin(role: 'staff' | 'super-admin' = 'staff') {
  const email = `${role}@example.com`;
  const password = 'strong-admin-password';
  await AdminModel.create({
    name: `Admin ${role}`,
    email,
    passwordHash: await hashPassword(password),
    role,
    active: true,
  });
  const res = await request(app)
    .post('/api/v1/admin/auth/sign-in')
    .send({ email, password })
    .expect(200);
  return { cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken };
}

async function signInCustomer() {
  const phone = '+919876500001';
  await request(app).post('/api/v1/auth/otp/request').send({ phone }).expect(202);
  const code = sentOtps.get(phone) ?? '';
  const res = await request(app).post('/api/v1/auth/otp/verify').send({ phone, code }).expect(200);
  return { cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken };
}

function adminClient(session: { cookie: string; csrf: string }) {
  return {
    get: (p: string) => request(app).get(`/api/v1/admin${p}`).set('Cookie', session.cookie),
    post: (p: string) =>
      request(app).post(`/api/v1/admin${p}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf),
    put: (p: string) =>
      request(app).put(`/api/v1/admin${p}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf),
    del: (p: string) =>
      request(app).delete(`/api/v1/admin${p}`).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf),
  };
}

describe('authentication and CSRF enforcement', () => {
  it('blocks signed-out, customer-session, and missing-CSRF requests across admin catalogue endpoints', async () => {
    const customer = await signInCustomer();
    const staff = await signInAdmin('staff');
    const id = 'f'.repeat(24);

    const endpoints: { method: 'get' | 'post' | 'put' | 'delete'; path: string }[] = [
      { method: 'get', path: '/api/v1/admin/products' },
      { method: 'post', path: '/api/v1/admin/products' },
      { method: 'get', path: `/api/v1/admin/products/${id}` },
      { method: 'put', path: `/api/v1/admin/products/${id}` },
      { method: 'delete', path: `/api/v1/admin/products/${id}` },
      { method: 'post', path: `/api/v1/admin/products/${id}/duplicate` },
      { method: 'post', path: `/api/v1/admin/products/${id}/archive` },
      { method: 'post', path: `/api/v1/admin/products/${id}/variants/${id}/stock` },
      { method: 'get', path: '/api/v1/admin/categories' },
      { method: 'post', path: '/api/v1/admin/categories' },
      { method: 'put', path: `/api/v1/admin/categories/${id}` },
      { method: 'delete', path: `/api/v1/admin/categories/${id}` },
      { method: 'get', path: '/api/v1/admin/attributes' },
      { method: 'post', path: '/api/v1/admin/attributes' },
      { method: 'put', path: `/api/v1/admin/attributes/${id}` },
      { method: 'delete', path: `/api/v1/admin/attributes/${id}` },
      { method: 'post', path: '/api/v1/admin/media' },
      { method: 'delete', path: `/api/v1/admin/media/${id}` },
    ];

    for (const ep of endpoints) {
      await request(app)[ep.method](ep.path).expect(401);
      await request(app)[ep.method](ep.path)
        .set('Cookie', customer.cookie)
        .set('X-CSRF-Token', customer.csrf)
        .expect(401);
      if (ep.method !== 'get') {
        await request(app)[ep.method](ep.path).set('Cookie', staff.cookie).expect(403);
      }
    }

    // Staff session with CSRF succeeds on reads
    await adminClient(staff).get('/products').expect(200);
    await adminClient(staff).get('/categories').expect(200);
    await adminClient(staff).get('/attributes').expect(200);
  });
});

describe('admin products, concurrency, stock adjustments, and order hook', () => {
  it('creates, filters, updates, reorders media/variants, duplicates, archives, and reflects on storefront', async () => {
    const admin = adminClient(await signInAdmin('staff'));

    // Build category hierarchy
    const main = (await admin.post('/categories').send({ name: 'Sarees', level: 'main' }).expect(201)).body as { id: string };
    const sub = (await admin.post('/categories').send({ name: 'Silk', level: 'sub', parent: main.id }).expect(201))
      .body as { id: string };

    const createdRes = await admin
      .post('/products')
      .send({
        name: 'Banarasi Zari Saree',
        sku: 'BNR-001',
        brand: 'Heritage Weaves',
        category: sub.id,
        fabric: 'Silk',
        mrp: 150_000,
        price: 120_000,
        status: 'active',
        flags: ['festive', 'bestseller'],
        tags: ['bridal', 'zari'],
        images: [
          { url: '/api/v1/media/local/cat-test/a.webp', alt: 'First' },
          { url: '/api/v1/media/local/cat-test/b.webp', alt: 'Second' },
        ],
        seo: { title: 'Banarasi Zari', description: 'Handwoven silk' },
        variants: [
          { sku: 'BNR-001-RED', colour: { name: 'Red', hex: '#aa1111' }, size: 'Free', stock: 3 },
          { sku: 'BNR-001-GOLD', colour: { name: 'Gold', hex: '#d4af37' }, size: 'Free', stock: 10 },
        ],
      })
      .expect(201);

    const created = createdRes.body as {
      id: string;
      slug: string;
      revision: number;
      variants: { id: string; sku: string; stock: number }[];
    };
    expect(created.revision).toBe(0);
    expect(created.variants).toHaveLength(2);

    // Storefront immediately sees the new active product
    const publicList = await request(app).get('/api/v1/products?flag=festive').expect(200);
    expect((publicList.body as { items: { slug: string }[] }).items[0]?.slug).toBe(created.slug);

    // Filter by parent category (main) finds product in child/sub category
    const byMainCat = await admin.get(`/products?category=${main.id}`).expect(200);
    expect((byMainCat.body as { total: number }).total).toBe(1);

    // Filter by tag, flag, status, stock
    expect(((await admin.get('/products?tag=Bridal&status=active&stock=in-stock').expect(200)).body as { total: number }).total).toBe(1);
    expect(((await admin.get('/products?stock=out-of-stock').expect(200)).body as { total: number }).total).toBe(0);

    // Rejects writing absolute `stock` on existing variants
    await admin
      .put(`/products/${created.id}`)
      .send({
        name: 'Banarasi Zari Saree',
        sku: 'BNR-001',
        mrp: 150_000,
        price: 120_000,
        status: 'active',
        revision: created.revision,
        variants: [
          { id: created.variants[0]!.id, sku: 'BNR-001-RED', stock: 999 },
          { id: created.variants[1]!.id, sku: 'BNR-001-GOLD', stockDelta: 0 },
        ],
      })
      .expect(400);

    // Update product: reorder images, swap variant SKUs, add a new variant
    const updatedRes = await admin
      .put(`/products/${created.id}`)
      .send({
        name: 'Banarasi Zari Saree Updated',
        sku: 'BNR-001',
        category: sub.id,
        mrp: 150_000,
        price: 115_000,
        status: 'active',
        flags: ['trending'],
        tags: ['bridal'],
        revision: created.revision,
        images: [
          { url: '/api/v1/media/local/cat-test/b.webp', alt: 'Second' },
          { url: '/api/v1/media/local/cat-test/a.webp', alt: 'First' },
        ],
        variants: [
          {
            id: created.variants[0]!.id,
            colour: { name: 'Red', hex: '#aa1111' },
            size: 'Free',
            sku: 'BNR-001-GOLD',
            stockDelta: 0,
          },
          {
            id: created.variants[1]!.id,
            colour: { name: 'Gold', hex: '#d4af37' },
            size: 'Free',
            sku: 'BNR-001-RED',
            stockDelta: 0,
          },
          {
            colour: { name: 'Green', hex: '#1d6b3a' },
            size: 'Free',
            sku: 'BNR-001-GRN',
            initialStock: 2,
          },
        ],
      })
      .expect(200);

    const updated = updatedRes.body as {
      id: string;
      name: string;
      revision: number;
      images: { url: string }[];
      variants: { id: string; sku: string; stock: number }[];
    };
    expect(updated.revision).toBe(1);
    expect(updated.images[0]?.url).toBe('/api/v1/media/local/cat-test/b.webp');
    expect(updated.variants.map((v) => v.sku)).toEqual(['BNR-001-GOLD', 'BNR-001-RED', 'BNR-001-GRN']);

    // Storefront reflects edited product
    const publicDetail = await request(app).get(`/api/v1/products/${created.slug}`).expect(200);
    expect((publicDetail.body as { name: string }).name).toBe('Banarasi Zari Saree Updated');

    // Duplicate creates draft copy with stock 0 and unique SKUs
    const dupRes = await admin.post(`/products/${created.id}/duplicate`).expect(201);
    const dup = dupRes.body as {
      id: string;
      status: string;
      slug: string;
      sku: string;
      variants: { sku: string; stock: number }[];
    };
    expect(dup.status).toBe('draft');
    expect(dup.slug).toBe(`${created.slug}-copy`);
    expect(dup.sku).toBe('BNR-001-COPY');
    expect(dup.variants.every((v) => v.stock === 0)).toBe(true);

    // Archive hides product from public storefront
    await admin.post(`/products/${created.id}/archive`).send({ revision: updated.revision }).expect(200);
    await request(app).get(`/api/v1/products/${created.slug}`).expect(404);
  });

  it('auto-numbers the slug when products share a name, instead of erroring', async () => {
    const admin = adminClient(await signInAdmin('staff'));
    const create = (sku: string) =>
      admin.post('/products').send({
        name: 'Pattu Half Saree',
        sku,
        mrp: 2_000,
        price: 1_500,
        status: 'active',
        variants: [{ sku: `${sku}-V`, colour: { name: 'Red', hex: '#aa1111' }, size: 'Free', stock: 5 }],
      });

    const first = (await create('PHS-1').expect(201)).body as { slug: string };
    const second = (await create('PHS-2').expect(201)).body as { slug: string };
    const third = (await create('PHS-3').expect(201)).body as { slug: string };

    expect(first.slug).toBe('pattu-half-saree');
    expect(second.slug).toBe('pattu-half-saree-2');
    expect(third.slug).toBe('pattu-half-saree-3');

    // An explicit slug that is already taken still errors (deliberate choice).
    await admin
      .post('/products')
      .send({
        name: 'Anything',
        slug: 'pattu-half-saree',
        sku: 'PHS-5',
        mrp: 2_000,
        price: 1_500,
        variants: [{ sku: 'PHS-5-V', colour: { name: 'Red', hex: '#aa1111' }, size: 'Free', stock: 5 }],
      })
      .expect(409);
  });

  it('prevents stale overwrites (409) and preserves concurrent stock sales on save (AC3)', async () => {
    const admin = adminClient(await signInAdmin('staff'));
    const created = (
      await admin
        .post('/products')
        .send({
          name: 'Kanjeevaram Classic',
          sku: 'KNJ-100',
          mrp: 200_000,
          price: 180_000,
          status: 'active',
          variants: [{ sku: 'KNJ-100-1', stock: 10 }],
        })
        .expect(201)
    ).body as { id: string; revision: number; variants: { id: string; sku: string; stock: number }[] };

    const variantId = created.variants[0]!.id;

    // Simulate two admins opening revision 0; first saves successfully
    await admin
      .put(`/products/${created.id}`)
      .send({
        name: 'Kanjeevaram First Edit',
        sku: 'KNJ-100',
        mrp: 200_000,
        price: 180_000,
        status: 'active',
        revision: 0,
        variants: [{ id: variantId, sku: 'KNJ-100-1', stockDelta: 0 }],
      })
      .expect(200);

    // Second admin saves with stale revision 0 -> 409 CONFLICT
    const conflict = await admin
      .put(`/products/${created.id}`)
      .send({
        name: 'Kanjeevaram Stale Overwrite',
        sku: 'KNJ-100',
        mrp: 200_000,
        price: 180_000,
        status: 'active',
        revision: 0,
        variants: [{ id: variantId, sku: 'KNJ-100-1', stockDelta: 0 }],
      })
      .expect(409);
    expect(conflict.body).toMatchObject({ error: { code: 'CONFLICT' } });

    const docAfter = await ProductModel.findById(created.id).lean();
    expect(docAfter?.name).toBe('Kanjeevaram First Edit');

    // Simulate 3 units sold while admin is editing revision 1
    await VariantModel.updateOne({ _id: variantId }, { $inc: { stock: -3 } });

    // Admin saves title edit with stockDelta: +2 -> stock becomes 10 - 3 + 2 = 9 (NOT 10 + 2!)
    const afterDelta = (
      await admin
        .put(`/products/${created.id}`)
        .send({
          name: 'Kanjeevaram Concurrent Sale',
          sku: 'KNJ-100',
          mrp: 200_000,
          price: 180_000,
          status: 'active',
          revision: 1,
          variants: [{ id: variantId, sku: 'KNJ-100-1', stockDelta: 2 }],
        })
        .expect(200)
    ).body as { variants: { stock: number }[] };
    expect(afterDelta.variants[0]?.stock).toBe(9);

    // Negative adjustment exceeding current stock fails cleanly with 409 INSUFFICIENT_STOCK
    await admin
      .put(`/products/${created.id}`)
      .send({
        name: 'Kanjeevaram Overdraft',
        sku: 'KNJ-100',
        mrp: 200_000,
        price: 180_000,
        status: 'active',
        revision: 2,
        variants: [{ id: variantId, sku: 'KNJ-100-1', stockDelta: -20 }],
      })
      .expect(409);

    // Dedicated stock adjustment endpoint
    const stockRes = await admin
      .post(`/products/${created.id}/variants/${variantId}/stock`)
      .send({ delta: -4 })
      .expect(200);
    expect(stockRes.body).toEqual({ id: variantId, stock: 5 });

    await admin
      .post(`/products/${created.id}/variants/${variantId}/stock`)
      .send({ delta: -6 })
      .expect(409);
  });

  it('archives instead of deleting when product is in past orders, and deletes otherwise (AC2)', async () => {
    const admin = adminClient(await signInAdmin('staff'));

    const p1 = (
      await admin
        .post('/products')
        .send({
          name: 'No Order Product',
          sku: 'DEL-1',
          mrp: 50_000,
          price: 45_000,
          status: 'active',
          variants: [{ sku: 'DEL-1-V', stock: 5 }],
        })
        .expect(201)
    ).body as { id: string };

    const p2 = (
      await admin
        .post('/products')
        .send({
          name: 'Ordered Product',
          sku: 'ORD-1',
          mrp: 50_000,
          price: 45_000,
          status: 'active',
          variants: [{ sku: 'ORD-1-V', stock: 5 }],
        })
        .expect(201)
    ).body as { id: string };

    // Default hook returns false -> p1 is deleted
    const del1 = await admin.del(`/products/${p1.id}`).expect(200);
    expect(del1.body).toEqual({ action: 'deleted', id: p1.id });
    expect(await ProductModel.exists({ _id: p1.id })).toBeNull();
    expect(await VariantModel.exists({ product: p1.id })).toBeNull();
    expect(await SkuModel.exists({ product: p1.id })).toBeNull();

    // Hook returning true -> p2 is archived instead of deleted
    const restore = setProductOrderCheck((productId) => Promise.resolve(productId.toHexString() === p2.id));
    try {
      const del2 = await admin.del(`/products/${p2.id}`).expect(200);
      expect(del2.body).toEqual({ action: 'archived', id: p2.id });
      const stored = await ProductModel.findById(p2.id).lean();
      expect(stored?.status).toBe('archived');
      expect(await VariantModel.countDocuments({ product: p2.id })).toBe(1);
    } finally {
      restore();
    }
  });
});

describe('admin categories and attributes (AC2 & AC3)', () => {
  it('prevents deleting categories in use and rejects stale category edits', async () => {
    const admin = adminClient(await signInAdmin('staff'));

    const main = (await admin.post('/categories').send({ name: 'Ethnic', level: 'main' }).expect(201)).body as {
      id: string;
      revision: number;
    };
    const sub = (
      await admin.post('/categories').send({ name: 'Handloom', level: 'sub', parent: main.id }).expect(201)
    ).body as { id: string; revision: number };
    const child = (
      await admin.post('/categories').send({ name: 'Tussar', level: 'child', parent: sub.id }).expect(201)
    ).body as { id: string; revision: number };

    await admin
      .post('/products')
      .send({
        name: 'Tussar Draft',
        sku: 'TUS-1',
        mrp: 40_000,
        price: 35_000,
        category: child.id,
        status: 'draft',
        variants: [{ sku: 'TUS-1-V', stock: 1 }],
      })
      .expect(201);

    // Cannot delete main/sub (has children) or child (has product)
    await admin.del(`/categories/${main.id}`).expect(409);
    await admin.del(`/categories/${sub.id}`).expect(409);
    await admin.del(`/categories/${child.id}`).expect(409);

    // Concurrent edit on category
    await admin
      .put(`/categories/${child.id}`)
      .send({ name: 'Tussar Silk', level: 'child', parent: sub.id, revision: child.revision })
      .expect(200);
    await admin
      .put(`/categories/${child.id}`)
      .send({ name: 'Stale Name', level: 'child', parent: sub.id, revision: child.revision })
      .expect(409);
  });

  it('creates, updates with revision check, and deletes attributes', async () => {
    const admin = adminClient(await signInAdmin('staff'));

    const created = (
      await admin.post('/attributes').send({ name: 'Colour', values: ['Red', 'Gold'] }).expect(201)
    ).body as { id: string; revision: number };

    // Case-insensitive duplicate blocked
    await admin.post('/attributes').send({ name: 'colour', values: ['Blue'] }).expect(409);

    const updated = (
      await admin
        .put(`/attributes/${created.id}`)
        .send({ name: 'Colour', values: ['Red', 'Gold', 'Green'], revision: created.revision })
        .expect(200)
    ).body as { revision: number; values: string[] };
    expect(updated.revision).toBe(1);
    expect(updated.values).toEqual(['Red', 'Gold', 'Green']);

    // Stale revision rejected
    await admin
      .put(`/attributes/${created.id}`)
      .send({ name: 'Colour', values: ['Red'], revision: 0 })
      .expect(409);

    await admin.del(`/attributes/${created.id}`).expect(204);
    const list = await admin.get('/attributes').expect(200);
    expect((list.body as { items: unknown[] }).items).toHaveLength(0);
  });
});
