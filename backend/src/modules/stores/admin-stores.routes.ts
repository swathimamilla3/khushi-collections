import express, { Router } from 'express';
import { requireRole } from '../auth/guards.js';
import { record } from '../audit/audit.js';
import {
  adminCreateStore,
  adminGetStore,
  listStores,
  setStoreCommission,
  setStoreStatus,
} from './store.service.js';

/** Mounted inside the admin router, so an administrator is already required. */
export function adminStoresRoutes(): Router {
  const router = Router();
  router.use('/stores', express.json({ limit: '1mb' }));

  router.get('/stores', async (req, res) => {
    res.json(await listStores(req.query));
  });

  router.get('/stores/:id', async (req, res) => {
    res.json(await adminGetStore(String(req.params.id)));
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

  return router;
}
