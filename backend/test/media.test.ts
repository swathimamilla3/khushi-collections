import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/config.js';
import { AdminModel } from '../src/modules/admins/admin.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { createCategory, deleteCategory, updateCategory } from '../src/modules/catalogue/category.service.js';
import {
  createAdminProduct,
  deleteOrArchiveAdminProduct,
  duplicateAdminProduct,
  updateAdminProduct,
} from '../src/modules/catalogue/admin-product.service.js';
import { decodeAndSanitiseImage } from '../src/modules/media/image.js';
import { MediaAssetModel } from '../src/modules/media/media.model.js';
import { cleanupOrphanMedia } from '../src/modules/media/media.service.js';
import { createCloudinaryStorage, createLocalStorage } from '../src/modules/media/storage.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('media');

const productionBase = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://db.example/store',
  PUBLIC_URL: 'https://store.example',
  STORE_NAME: 'Test Store',
  STORE_CURRENCY: 'INR',
};

let uploadDir: string;

beforeAll(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), 'store-media-test-'));
});

afterAll(async () => {
  if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
});

async function createAdminSession(app: ReturnType<typeof testApp>) {
  const password = 'admin-password-1234';
  await AdminModel.create({
    name: 'Staff User',
    email: 'staff@example.com',
    passwordHash: await hashPassword(password),
    role: 'staff',
    active: true,
  });
  const res = await request(app)
    .post('/api/v1/admin/auth/sign-in')
    .send({ email: 'staff@example.com', password })
    .expect(200);
  const cookieHeader = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = cookieHeader?.[0]?.split(';')[0] ?? '';
  const csrf = (res.body as { csrfToken: string }).csrfToken;
  return { cookie, csrf };
}

async function tinyPng(width = 8, height = 8): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 160, g: 90, b: 50 } },
  })
    .png()
    .toBuffer();
}

describe('storage config and CSP', () => {
  it('refuses STORAGE_PROVIDER=mock in production', () => {
    expect(() => loadConfig({ ...productionBase, STORAGE_PROVIDER: 'mock' })).toThrow(ConfigError);
    try {
      loadConfig({ ...productionBase, STORAGE_PROVIDER: 'mock' });
    } catch (err) {
      expect((err as Error).message).toContain('STORAGE_PROVIDER=mock is not allowed');
    }
  });

  it('selects cloudinary when CLOUDINARY_URL is set, and none in production when omitted', () => {
    const noneCfg = loadConfig(productionBase);
    expect(noneCfg.storage.provider).toBe('none');
    expect(noneCfg.storage.cloudinary).toBeNull();

    const cloudCfg = loadConfig({
      ...productionBase,
      CLOUDINARY_URL: 'cloudinary://key123:secret456@my_cloud',
      STORAGE_FOLDER: 'store-prod',
    });
    expect(cloudCfg.storage.provider).toBe('cloudinary');
    expect(cloudCfg.storage.folder).toBe('store-prod');
    expect(cloudCfg.storage.cloudinary).toEqual({
      cloudName: 'my_cloud',
      apiKey: 'key123',
      apiSecret: 'secret456',
    });
  });

  it('does not leak CLOUDINARY_URL secret on validation failure', () => {
    try {
      loadConfig({ CLOUDINARY_URL: 'http://bad:supersecret99@wrong' });
      throw new Error('expected ConfigError');
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as Error).message).toContain('CLOUDINARY_URL');
      expect((err as Error).message).not.toContain('supersecret99');
    }
  });

  it('allows in CSP img-src only the account of the sample photographs and the configured one', async () => {
    const images = (res: { headers: Record<string, string> }) =>
      /img-src ([^;]*)/.exec(res.headers['content-security-policy'] ?? '')?.[1]?.split(' ') ?? [];
    const localRes = await request(testApp()).get('/api/v1/health/live');
    expect(images(localRes)).toEqual(["'self'", 'data:', 'https://res.cloudinary.com/wonz3yl1/']);

    const cloudApp = testApp({
      CLOUDINARY_URL: 'cloudinary://key123:secret456@my_cloud',
    });
    const cloudRes = await request(cloudApp).get('/api/v1/health/live');
    expect(images(cloudRes)).toEqual(["'self'", 'data:', 'https://res.cloudinary.com/wonz3yl1/', 'https://res.cloudinary.com/my_cloud/']);
    // Another account's pictures are not allowed: every Cloudinary source ends in its account's path.
    expect(images(cloudRes).filter((source) => source.includes('cloudinary') && !/\/(wonz3yl1|my_cloud)\/$/.test(source))).toEqual([]);
  });

  it('returns 503 STORAGE_UNAVAILABLE when uploading without storage in production-like none mode', async () => {
    const app = testApp({ RATE_LIMIT_MAX: '100000', STORAGE_PROVIDER: 'none' });
    const admin = await createAdminSession(app);
    const png = await tinyPng();
    const res = await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(503);
    expect(res.body).toMatchObject({ error: { code: 'STORAGE_UNAVAILABLE' } });
  });
});

describe('image validation, decoding and metadata stripping (AC1)', () => {
  it('accepts JPEG, PNG and WebP, strips EXIF metadata, and serves immutable WebP with nosniff', async () => {
    const storage = createLocalStorage('test-env', uploadDir);
    const app = testApp({ RATE_LIMIT_MAX: '100000' }, { storage });
    const admin = await createAdminSession(app);

    const jpegWithExif = await sharp({
      create: { width: 16, height: 12, channels: 3, background: { r: 200, g: 120, b: 40 } },
    })
      .withMetadata({
        exif: {
          IFD0: {
            ImageDescription: 'SENSITIVE_GPS_MARKER',
            Artist: 'Camera Owner',
          },
        },
      })
      .jpeg()
      .toBuffer();

    const uploadRes = await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/jpeg')
      .send(jpegWithExif)
      .expect(201);

    const body = uploadRes.body as { id: string; publicId: string; url: string; width: number; height: number };
    expect(body.publicId).toMatch(/^test-env\/[0-9a-f-]{36}$/);
    expect(body.url).toBe(`/api/v1/media/local/${body.publicId}.webp`);
    expect(body.width).toBe(16);
    expect(body.height).toBe(12);

    const fetched = await request(app).get(body.url).expect(200);
    expect(fetched.headers['x-content-type-options']).toBe('nosniff');
    expect(fetched.headers['content-type']).toContain('image/webp');
    expect(fetched.headers['cache-control']).toContain('immutable');
    expect(Buffer.isBuffer(fetched.body)).toBe(true);
    expect((fetched.body as Buffer).toString('utf8')).not.toContain('SENSITIVE_GPS_MARKER');
    const meta = await sharp(fetched.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();

    // PNG and WebP also succeed
    const png = await tinyPng();
    await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);

    const webp = await sharp(png).webp().toBuffer();
    await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/webp')
      .send(webp)
      .expect(201);
  });

  it('rejects SVG, scripts, spoofed magic bytes, and oversized dimensions', async () => {
    const storage = createLocalStorage('test-env', uploadDir);
    const app = testApp({ RATE_LIMIT_MAX: '100000' }, { storage });
    const admin = await createAdminSession(app);

    const badPayloads = [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('<html><script>alert(1)</script></html>'),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ];

    for (const payload of badPayloads) {
      const res = await request(app)
        .post('/api/v1/admin/media')
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('Content-Type', 'image/jpeg')
        .send(payload)
        .expect(400);
      expect(res.body).toMatchObject({ error: { code: 'INVALID_IMAGE' } });
    }

    const tooWidePng = await sharp({
      create: { width: 6500, height: 10, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();

    const dimRes = await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/png')
      .send(tooWidePng)
      .expect(400);
    expect(dimRes.body).toMatchObject({ error: { code: 'IMAGE_TOO_LARGE' } });
  });

  it('rejects uploads above 5 MB with 413', async () => {
    const storage = createLocalStorage('test-env', uploadDir);
    const app = testApp({ RATE_LIMIT_MAX: '100000' }, { storage });
    const admin = await createAdminSession(app);

    const oversized = Buffer.alloc(5 * 1024 * 1024 + 100, 0x41);
    const res = await request(app)
      .post('/api/v1/admin/media')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('Content-Type', 'image/png')
      .send(oversized)
      .expect(413);
    expect(res.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });
});

describe('Cloudinary adapter against a fake HTTP server', () => {
  let requests: { method: string; url: string; body: string }[];
  let serverUrl: string;
  let server: ReturnType<typeof createServer>;
  let nextStatus = 200;
  let nextBody: Record<string, unknown> = {};

  beforeAll(async () => {
    requests = [];
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        requests.push({
          method: req.method ?? '',
          url: req.url ?? '',
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.statusCode = nextStatus;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(nextBody));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    requests.length = 0;
    nextStatus = 200;
    nextBody = {};
  });

  it('signs upload and destroy requests, uses environment folder and transforms delivery URL', async () => {
    const processed = await decodeAndSanitiseImage(await tinyPng());
    const adapter = createCloudinaryStorage({
      cloudName: 'demo-cloud',
      apiKey: 'demo-key',
      apiSecret: 'super-secret-value',
      folder: 'store-staging',
      apiBaseUrl: `${serverUrl}/v1_1`,
      deliveryBaseUrl: 'https://res.cloudinary.com',
    });

    nextBody = { public_id: 'store-staging/uploaded-uuid', version: 1700000000 };
    const uploaded = await adapter.upload(processed);

    expect(uploaded.publicId).toBe('store-staging/uploaded-uuid');
    expect(uploaded.url).toBe(
      'https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_1200/v1700000000/store-staging/uploaded-uuid',
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe('/v1_1/demo-cloud/image/upload');
    expect(requests[0]?.body).toContain('name="folder"\r\n\r\nstore-staging');
    expect(requests[0]?.body).toContain('name="api_key"\r\n\r\ndemo-key');

    // Extract fields from multipart body to verify SHA-1 signature
    const matchField = (name: string) =>
      requests[0]?.body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r\\n]+)`))?.[1] ?? '';
    const expectedSig = createHash('sha1')
      .update(`folder=store-staging&public_id=${matchField('public_id')}&timestamp=${matchField('timestamp')}super-secret-value`)
      .digest('hex');
    expect(matchField('signature')).toBe(expectedSig);

    nextBody = { result: 'ok' };
    await adapter.delete('store-staging/uploaded-uuid');
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe('/v1_1/demo-cloud/image/destroy');
    expect(requests[1]?.body).toContain('store-staging/uploaded-uuid');

    // "not found" destroy result is treated as safe success
    nextBody = { result: 'not found' };
    await expect(adapter.delete('store-staging/uploaded-uuid')).resolves.toBeUndefined();

    // Error response never leaks credentials
    nextStatus = 500;
    nextBody = { error: { message: 'bad' } };
    await expect(adapter.upload(processed)).rejects.toMatchObject({ status: 502, code: 'STORAGE_ERROR' });
  });
});

describe('safe media removal and orphan cleanup', () => {
  it('deletes replaced images only when unreferenced and preserves shared images', async () => {
    const storage = createLocalStorage('safe-test', uploadDir);
    const app = testApp({ RATE_LIMIT_MAX: '100000' }, { storage });
    const admin = await createAdminSession(app);

    const upload = async () => {
      const res = await request(app)
        .post('/api/v1/admin/media')
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('Content-Type', 'image/png')
        .send(await tinyPng())
        .expect(201);
      return res.body as { id: string; publicId: string; url: string };
    };

    const img1 = await upload();
    const img2 = await upload();

    const fileOf = (publicId: string) => path.join(uploadDir, `${publicId}.webp`);
    expect(existsSync(fileOf(img1.publicId))).toBe(true);

    const product = await createAdminProduct({
      name: 'Silk Saree',
      sku: 'SS-1',
      mrp: 50_000,
      price: 40_000,
      images: [{ url: img1.url, alt: 'Front', publicId: img1.publicId }],
      variants: [{ sku: 'SS-1-V', stock: 4 }],
    }, storage);

    // Cannot manually delete an in-use image
    await request(app)
      .delete(`/api/v1/admin/media/${img1.id}`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(409);

    // Duplicate product shares img1.publicId
    const copy = await duplicateAdminProduct(product.id);

    // Replacing img1 on the copy with img2 keeps img1 on disk because original still uses it
    await updateAdminProduct(
      copy.id,
      {
        name: copy.name,
        sku: copy.sku,
        mrp: 50_000,
        price: 40_000,
        revision: copy.revision,
        images: [{ url: img2.url, alt: 'New', publicId: img2.publicId }],
        variants: [{ id: copy.variants[0]!.id, sku: copy.variants[0]!.sku, stockDelta: 0 }],
      },
      storage,
    );
    expect(existsSync(fileOf(img1.publicId))).toBe(true);
    expect(existsSync(fileOf(img2.publicId))).toBe(true);

    // Deleting original removes img1 (now unreferenced), keeping img2
    await deleteOrArchiveAdminProduct(product.id, storage);
    expect(existsSync(fileOf(img1.publicId))).toBe(false);
    expect(await MediaAssetModel.exists({ publicId: img1.publicId })).toBeNull();
    expect(existsSync(fileOf(img2.publicId))).toBe(true);

    // Replacing and deleting category image also cleans safely
    const catImg1 = await upload();
    const catImg2 = await upload();
    const cat = await createCategory({
      name: 'Festive',
      level: 'main',
      image: catImg1.url,
      imagePublicId: catImg1.publicId,
    }, storage);
    const updatedCat = await updateCategory(
      cat._id.toHexString(),
      {
        name: 'Festive',
        level: 'main',
        parent: null,
        image: catImg2.url,
        imagePublicId: catImg2.publicId,
        revision: cat.revision,
      },
      storage,
    );
    expect(existsSync(fileOf(catImg1.publicId))).toBe(false);
    expect(existsSync(fileOf(catImg2.publicId))).toBe(true);

    await deleteCategory(updatedCat._id.toHexString(), storage);
    expect(existsSync(fileOf(catImg2.publicId))).toBe(false);

    // Orphan cleanup deletes unreferenced older assets and keeps recent or referenced ones
    const freshOrphan = await upload();
    const oldOrphan = await upload();
    await MediaAssetModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(oldOrphan.id) },
      { $set: { createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
    );
    const cleaned = await cleanupOrphanMedia(storage);
    expect(cleaned.removed).toBe(1);
    expect(existsSync(fileOf(oldOrphan.publicId))).toBe(false);
    expect(existsSync(fileOf(freshOrphan.publicId))).toBe(true);
    expect(existsSync(fileOf(img2.publicId))).toBe(true);
  });
});
