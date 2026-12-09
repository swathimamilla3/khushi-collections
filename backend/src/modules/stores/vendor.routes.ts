import express, { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { bodySizeLimit } from '../../http/middleware.js';
import type { Logger } from '../../logger.js';
import { adminEmail } from '../admins/admin.js';
import { hashPassword, verifyPassword } from '../admins/password.js';
import {
  currentVendor,
  noStore,
  requireApprovedStore,
  requireVendor,
  signedInVendor,
} from '../auth/guards.js';
import { clearSessionCookie, createSession, endSession, setSessionCookie } from '../auth/session.js';
import { listAdminCategories } from '../catalogue/category.service.js';
import {
  vendorArchiveProduct,
  vendorCreateProduct,
  vendorGetProduct,
  vendorListProducts,
  vendorUpdateProduct,
} from '../catalogue/vendor-product.service.js';
import { MAX_UPLOAD_BYTES } from '../media/image.js';
import { uploadAdminMedia } from '../media/media.service.js';
import { createUnavailableStorage, type StorageAdapter } from '../media/storage.js';
import { clearLimit, clientKey, countHit, enforce, HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { registerStore, storeForLogin, storeView, updateStoreProfile } from './store.service.js';

/** Checked for unknown emails too, so a wrong email takes as long as a wrong password. */
let decoy: Promise<string> | undefined;

async function checkStorePassword(email: string, password: string) {
  const key = `vendor-sign-in:${email}`;
  if (!(await countHit({ key, max: 5, windowMs: 15 * MINUTE }))) {
    throw new AppError(429, 'LOCKED', 'Too many attempts. Please try again in 15 minutes');
  }
  const store = await storeForLogin(email);
  decoy ??= hashPassword('decoy');
  const right = await verifyPassword(password, store?.passwordHash ?? (await decoy));
  if (!store || !right) throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is wrong');
  if (store.status === 'suspended') throw new AppError(403, 'STORE_SUSPENDED', 'This store has been suspended');
  await clearLimit(key);
  return store;
}

export function vendorRoutes(
  config: Config,
  storage: StorageAdapter = createUnavailableStorage(),
  logger?: Logger,
): Router {
  const router = Router();
  router.use(noStore);
  router.use(express.json({ limit: '1mb' }));

  router.get('/auth/session', async (req, res) => {
    const current = await currentVendor(config, req, res);
    res.json({
      store: current ? storeView(current.store) : null,
      csrfToken: current?.session.csrfToken ?? null,
    });
  });

  router.post('/auth/register', async (req, res) => {
    await enforce({ key: `vendor-register-ip:${clientKey(req)}`, max: 10, windowMs: HOUR });
    const store = await registerStore(req.body);
    // Sign the new vendor in so they land on their (pending) dashboard.
    const { token, session } = await createSession('vendor', new Types.ObjectId(store.id));
    setSessionCookie(config, 'vendor', res, token, session);
    res.status(201).json({ store, csrfToken: session.csrfToken });
  });

  router.post('/auth/sign-in', async (req, res) => {
    await enforce({ key: `vendor-sign-in-ip:${clientKey(req)}`, max: 30, windowMs: 15 * MINUTE });
    const data = validate(z.object({ email: adminEmail, password: z.string().min(1).max(200) }), req.body);
    const store = await checkStorePassword(data.email, data.password);
    const before = await currentVendor(config, req, res);
    if (before) await endSession(before.session._id);
    const { token, session } = await createSession('vendor', store._id);
    setSessionCookie(config, 'vendor', res, token, session);
    res.json({ store: storeView(store), csrfToken: session.csrfToken });
  });

  // Everything below needs a signed-in store (pending stores may still see their dashboard).
  router.use(requireVendor(config));

  router.post('/auth/sign-out', async (_req, res) => {
    await endSession(signedInVendor(res).session._id);
    clearSessionCookie(config, 'vendor', res);
    res.status(204).end();
  });

  router.get('/store', (_req, res) => {
    res.json(storeView(signedInVendor(res).store));
  });

  router.put('/store', async (req, res) => {
    const updated = await updateStoreProfile(signedInVendor(res).store._id, req.body);
    res.json(updated);
  });

  // Read-only category list for the product editor. Categories are global, set by the admin.
  router.get('/categories', async (req, res) => {
    res.json(await listAdminCategories(req.query));
  });

  // Image uploads for the vendor's own products.
  router.post(
    '/media',
    requireApprovedStore,
    bodySizeLimit(MAX_UPLOAD_BYTES),
    express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }),
    async (req, res) => {
      const result = await uploadAdminMedia(storage, signedInVendor(res).store._id, req.body);
      res.status(201).json(result);
    },
  );

  // Product management: only an approved store may manage its catalogue.
  const products = Router();
  products.use(requireApprovedStore);
  products.use(express.json({ limit: '2mb' }));

  products.get('/', async (req, res) => {
    res.json(await vendorListProducts(signedInVendor(res).store._id, req.query));
  });

  products.post('/', async (req, res) => {
    const product = await vendorCreateProduct(signedInVendor(res).store._id, req.body, storage);
    res.status(201).json(product);
  });

  products.get('/:id', async (req, res) => {
    res.json(await vendorGetProduct(signedInVendor(res).store._id, String(req.params.id)));
  });

  products.put('/:id', async (req, res) => {
    const product = await vendorUpdateProduct(
      signedInVendor(res).store._id,
      String(req.params.id),
      req.body,
      storage,
      logger,
    );
    res.json(product);
  });

  products.post('/:id/archive', async (req, res) => {
    const product = await vendorArchiveProduct(signedInVendor(res).store._id, String(req.params.id), req.body);
    res.json(product);
  });

  router.use('/products', products);

  return router;
}
