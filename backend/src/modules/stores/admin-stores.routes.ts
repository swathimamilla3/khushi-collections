import express, { Router } from 'express';
import { Types } from 'mongoose';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { requireRole } from '../auth/guards.js';
import { createSession, setSessionCookie } from '../auth/session.js';
import { record } from '../audit/audit.js';
import {
  adminCreateStore,
  adminGetStore,
  adminSetStoreBanner,
  adminSetStorePassword,
  listStores,
  setStoreCommission,
  setStoreStatus,
  storeById,
  storeStats,
  storeView,
} from './store.service.js';

/** Mounted inside the admin router, so an administrator is already required. */
export function adminStoresRoutes(config: Config): Router {
  const router = Router();
  router.use('/stores', express.json({ limit: '1mb' }));

  router.get('/stores', async (req, res) => {
    res.json(await listStores(req.query));
  });

  router.get('/stores/:id', async (req, res) => {
    res.json(await adminGetStore(String(req.params.id)));
  });

  router.get('/stores/:id/stats', async (req, res) => {
    res.json(await storeStats(String(req.params.id)));
  });

  // Creating and approving stores are super-admin actions.
  router.post('/stores', requireRole('super-admin'), async (req, res) => {
    const store = await adminCreateStore(req.body);
    await record(res, 'store.create', store.id);
    res.status(201).json(store);
  });

  router.put('/stores/:id/status', requireRole('super-admin'), async (req, res) => {
    const store = await setStoreStatus(String(req.params.id), req.body);
    await record(res, 'store.status', store.id, { status: store.status });
    res.json(store);
  });

  router.put('/stores/:id/commission', requireRole('super-admin'), async (req, res) => {
    const store = await setStoreCommission(String(req.params.id), req.body);
    await record(res, 'store.commission', store.id, { commissionBps: store.commissionBps });
    res.json(store);
  });

  router.put('/stores/:id/banner', requireRole('super-admin'), async (req, res) => {
    const store = await adminSetStoreBanner(String(req.params.id), req.body);
    await record(res, 'store.banner', store.id);
    res.json(store);
  });

  router.put('/stores/:id/password', requireRole('super-admin'), async (req, res) => {
    const store = await adminSetStorePassword(String(req.params.id), req.body);
    await record(res, 'store.password', store.id);
    res.json(store);
  });

  // Start a vendor session for this store, so the admin lands in the vendor dashboard
  // as the store. The vendor cookie is scoped to /api/v1/vendor, so the admin session is untouched.
  router.post('/stores/:id/login', requireRole('super-admin'), async (req, res) => {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
    const store = await storeById(id);
    if (!store) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
    if (store.status === 'suspended') throw new AppError(403, 'STORE_SUSPENDED', 'This store has been suspended');
    const { token, session } = await createSession('vendor', store._id);
    setSessionCookie(config, 'vendor', res, token, session);
    await record(res, 'store.login', store._id.toHexString());
    res.json({ store: storeView(store), csrfToken: session.csrfToken });
  });

  return router;
}
