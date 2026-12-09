import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { createAdminProduct, updateAdminProduct } from '../src/modules/catalogue/admin-product.service.js';
import { CategoryModel } from '../src/modules/catalogue/category.model.js';
import { createCategory, deleteCategory } from '../src/modules/catalogue/category.service.js';
import { ProductModel } from '../src/modules/catalogue/product.model.js';
import { MediaAssetModel } from '../src/modules/media/media.model.js';
import { decodeAndSanitiseImage } from '../src/modules/media/image.js';
import { createCloudinaryStorage, createLocalStorage } from '../src/modules/media/storage.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';
import sharp from 'sharp';

useDatabase('s08-fixes');

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'store-s08-fixes-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const own = () => createLocalStorage('env-a', dir);

function product(sku: string, extra: Record<string, unknown> = {}) {
  return { name: `Product ${sku}`, sku, mrp: 250_000, price: 200_000, status: 'active', variants: [{ sku: `${sku}-V`, stock: 3 }], ...extra };
}

async function signIn(app: ReturnType<typeof testApp>) {
  const password = 'strong-admin-password';
  await AdminModel.create({ name: 'Staff', email: 'staff@example.com', passwordHash: await hashPassword(password), role: 'staff', active: true });
  const res = await request(app).post('/api/v1/admin/auth/sign-in').send({ email: 'staff@example.com', password }).expect(200);
  const cookie = ((res.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
  const csrf = (res.body as { csrfToken: string }).csrfToken;
  return {
    post: (p: string) => request(app).post(`/api/v1/admin${p}`).set('Cookie', cookie).set('X-CSRF-Token', csrf),
    put: (p: string) => request(app).put(`/api/v1/admin${p}`).set('Cookie', cookie).set('X-CSRF-Token', csrf),
    get: (p: string) => request(app).get(`/api/v1/admin${p}`).set('Cookie', cookie),
  };
}

/** A file and its record, as an upload into the given folder would leave them. */
async function plantAsset(folder: string) {
  const id = randomUUID();
  await mkdir(path.join(dir, folder), { recursive: true });
  const file = path.join(dir, folder, `${id}.webp`);
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#aa5522' } }).webp().toBuffer();
  await writeFile(file, new Uint8Array(png));
  const publicId = `${folder}/${id}`;
  const url = `/api/v1/media/local/${folder}/${id}.webp`;
  await MediaAssetModel.create({ publicId, url, width: 4, height: 4, bytes: png.length, uploadedBy: new CategoryModel()._id });
  return { publicId, url, file };
}

describe('S08-1: a product is never left in a category that was deleted', () => {
  it('create conflicts with a parallel delete', async () => {
    for (let n = 0; n < 15; n++) {
      const id = (await createCategory({ name: `Race ${n}`, level: 'main' }))._id.toHexString();
      await Promise.allSettled([deleteCategory(id), createAdminProduct(product(`RACE-${n}`, { category: id }))]);
      if (await ProductModel.exists({ sku: `RACE-${n}` })) expect(await CategoryModel.exists({ _id: id })).not.toBeNull();
    }
  });

  it('moving a product into a category conflicts with a parallel delete', async () => {
    for (let n = 0; n < 15; n++) {
      const id = (await createCategory({ name: `Move ${n}`, level: 'main' }))._id.toHexString();
      const made = await createAdminProduct(product(`MOVE-${n}`));
      const variant = made.variants[0];
      if (!variant) throw new Error('no variant');
      await Promise.allSettled([
        deleteCategory(id),
        updateAdminProduct(made.id, {
          ...product(`MOVE-${n}`), category: id, revision: made.revision,
          variants: [{ id: variant.id, sku: variant.sku, stockDelta: 0 }],
        }),
      ]);
      const stored = await ProductModel.findOne({ sku: `MOVE-${n}` }).lean();
      if (stored?.category) expect(await CategoryModel.exists({ _id: stored.category })).not.toBeNull();
    }
  });
});

describe('S08-3: only images uploaded here, into this folder, are accepted or deleted', () => {
  it('refuses a public id without a record, from another folder, or with another URL', async () => {
    const storage = own();
    const unknown = { url: '/api/v1/media/local/env-a/x.webp', alt: '', publicId: `env-a/${randomUUID()}` };
    await expect(createAdminProduct(product('M-1', { images: [unknown] }), storage)).rejects.toMatchObject({ code: 'INVALID_MEDIA' });

    const foreign = await plantAsset('env-b');
    await expect(
      createAdminProduct(product('M-2', { images: [{ url: foreign.url, alt: '', publicId: foreign.publicId }] }), storage),
    ).rejects.toMatchObject({ code: 'INVALID_MEDIA' });

    const mine = await plantAsset('env-a');
    await expect(
      createAdminProduct(product('M-3', { images: [{ url: '/somewhere/else.webp', alt: '', publicId: mine.publicId }] }), storage),
    ).rejects.toMatchObject({ code: 'INVALID_MEDIA' });
    await expect(
      createCategory({ name: 'Cat', level: 'main', image: mine.url, imagePublicId: foreign.publicId }, storage),
    ).rejects.toMatchObject({ code: 'INVALID_MEDIA' });
    await expect(createCategory({ name: 'Cat2', level: 'main', imagePublicId: mine.publicId }, undefined)).rejects.toMatchObject({
      code: 'INVALID_MEDIA',
    });

    await expect(
      createAdminProduct(product('M-4', { images: [{ url: mine.url, alt: '', publicId: mine.publicId }] }), storage),
    ).resolves.toBeDefined();
  });

  it('never deletes a file of another folder, even one a product points to', async () => {
    const storage = own();
    const foreign = await plantAsset('env-b');
    const made = await createAdminProduct(product('F-1', { images: [{ url: '/placeholders/1.svg', alt: '' }] }), storage);
    // Data written before the check existed, or by a script.
    await ProductModel.updateOne({ _id: made.id }, { $set: { 'images.0.publicId': foreign.publicId, 'images.0.url': foreign.url } });
    const loaded = await ProductModel.findById(made.id).lean();
    const variant = made.variants[0];
    if (!variant || !loaded) throw new Error('missing');
    await updateAdminProduct(
      made.id,
      { ...product('F-1'), images: [], revision: loaded.revision, variants: [{ id: variant.id, sku: variant.sku, stockDelta: 0 }] },
      storage,
    );
    expect(existsSync(foreign.file)).toBe(true);
    expect(await MediaAssetModel.exists({ publicId: foreign.publicId })).not.toBeNull();
  });

  it('keeps an existing imported image on edit, but still refuses a new foreign one', async () => {
    const storage = own();
    const foreign = await plantAsset('env-b');
    const made = await createAdminProduct(product('KEEP-1', { images: [{ url: '/placeholders/1.svg', alt: '' }] }), storage);
    // An imported image, written straight to the document (as the import script does).
    await ProductModel.updateOne({ _id: made.id }, { $set: { 'images.0.publicId': foreign.publicId, 'images.0.url': foreign.url } });
    const loaded = await ProductModel.findById(made.id).lean();
    const variant = made.variants[0];
    if (!variant || !loaded) throw new Error('missing');

    // Re-saving the product while keeping that same image is allowed (only price changes here).
    await expect(
      updateAdminProduct(
        made.id,
        {
          ...product('KEEP-1', { price: 150_000, images: [{ url: foreign.url, alt: '', publicId: foreign.publicId }] }),
          revision: loaded.revision,
          variants: [{ id: variant.id, sku: variant.sku, stockDelta: 0 }],
        },
        storage,
      ),
    ).resolves.toBeDefined();

    // But adding a brand-new image from another folder is still refused.
    const another = await plantAsset('env-b');
    const after = await ProductModel.findById(made.id).lean();
    await expect(
      updateAdminProduct(
        made.id,
        {
          ...product('KEEP-1', {
            images: [
              { url: foreign.url, alt: '', publicId: foreign.publicId },
              { url: another.url, alt: '', publicId: another.publicId },
            ],
          }),
          revision: after?.revision ?? 0,
          variants: [{ id: variant.id, sku: variant.sku, stockDelta: 0 }],
        },
        storage,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_MEDIA' });
  });

  it('both adapters ignore a delete outside their folder', async () => {
    const foreign = await plantAsset('env-b');
    await own().delete(foreign.publicId);
    expect(existsSync(foreign.file)).toBe(true);

    const seen: string[] = [];
    const server = createServer((req, res) => {
      seen.push(req.url ?? '');
      res.setHeader('Content-Type', 'application/json').end('{"result":"ok"}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const adapter = createCloudinaryStorage({
        cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'store-production',
        apiBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1_1`,
      });
      await adapter.delete('store-development/abc');
      await adapter.delete('abc');
      await adapter.delete('store-production/../x');
      expect(seen).toEqual([]);
      await adapter.delete('store-production/abc');
      expect(seen).toEqual(['/v1_1/demo/image/destroy']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('still decodes and stores an upload for this environment', async () => {
    const processed = await decodeAndSanitiseImage(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#223344' } }).png().toBuffer());
    const stored = await own().upload(processed);
    expect(own().owns(stored.publicId)).toBe(true);
    expect(createLocalStorage('env-c', dir).owns(stored.publicId)).toBe(false);
  });
});

describe('S08-4: the product price follows the variants, and a contradicting price is refused', () => {
  it('refuses a price or MRP the variants do not give, and applies one they do', async () => {
    const admin = await signIn(testApp({ RATE_LIMIT_MAX: '100000' }, { storage: own() }));
    const created = (await admin.post('/products').send(product('P-1')).expect(201)).body as {
      id: string; revision: number; variants: { id: string; sku: string }[];
    };
    const variant = created.variants[0];
    if (!variant) throw new Error('no variant');
    const save = (price: number, mrp: number, variantPrice: number, variantMrp: number) =>
      admin.put(`/products/${created.id}`).send({
        ...product('P-1'), price, mrp, revision: created.revision,
        variants: [{ id: variant.id, sku: variant.sku, price: variantPrice, mrp: variantMrp, stockDelta: 0 }],
      });

    // The case of the report: price 150000 typed, the variant repeats its loaded 200000.
    expect((await save(150_000, 250_000, 200_000, 250_000).expect(400)).body).toMatchObject({ error: { code: 'PRICE_MISMATCH' } });
    expect((await save(200_000, 240_000, 200_000, 250_000).expect(400)).body).toMatchObject({ error: { code: 'PRICE_MISMATCH' } });
    expect((await ProductModel.findById(created.id).lean())?.price).toBe(200_000);

    const saved = (await save(150_000, 250_000, 150_000, 250_000).expect(200)).body as { price: number; mrp: number };
    expect(saved).toMatchObject({ price: 150_000, mrp: 250_000 });
    expect((await ProductModel.findById(created.id).lean())?.price).toBe(150_000);
  });
});

describe('the largest allowed product can be saved', () => {
  it('accepts 250 variants, 20 images and a full description in over 100 kB, and refuses over 1 MB', async () => {
    const admin = await signIn(testApp({ RATE_LIMIT_MAX: '100000' }, { storage: own() }));
    const long = (text: string, length: number) => text.repeat(Math.ceil(length / text.length)).slice(0, length);
    const url = (n: number) => `https://res.cloudinary.com/demo/image/upload/${n}/${long('a', 480)}`.slice(0, 500);
    const body = {
      name: long('N', 160), sku: long('SKU', 64), brand: long('B', 80), description: long('Line one\n\tline two ', 10_000),
      fabric: long('F', 80), zariType: long('Z', 80), sareeLength: long('L', 40), blouseLength: long('L', 40),
      images: Array.from({ length: 20 }, (_, n) => ({ url: url(n), alt: long('A', 200) })),
      videoUrl: url(99), mrp: 300_000, price: 200_000, status: 'active', flags: ['festive', 'trending'],
      tags: Array.from({ length: 30 }, (_, n) => `${n}${long('t', 38)}`),
      seo: { title: long('T', 120), description: long('D', 320) },
      variants: Array.from({ length: 250 }, (_, n) => ({
        sku: `V${n}${long('X', 50)}`, colour: { name: `C${n}`.padEnd(60, 'c'), hex: '#aabbcc' }, size: `S${n}`.padEnd(40, 's'),
        stock: 5, image: url(1000 + n),
      })),
    };
    expect(JSON.stringify(body).length).toBeGreaterThan(102_400);
    await admin.post('/products').send(body).expect(201);

    await admin.post('/products').send({ ...body, description: 'x'.repeat(1_100_000) }).expect(413);
  });
});
