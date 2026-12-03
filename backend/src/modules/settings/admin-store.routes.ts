import { type Response, Router } from 'express';
import type { Config } from '../../config/config.js';
import type { Logger } from '../../logger.js';
import { requireRole, signedInAdmin } from '../auth/guards.js';
import { addCoupon, changeCoupon, coupons, deleteCoupon, getCoupon } from '../coupons/admin-coupons.js';
import { removeUnreferencedMedia, verifyMediaRefs } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
import { WebhookEventModel } from '../payments/payment.model.js';
import { addShippingMethod, changeShippingMethod, deleteShippingMethod, orderShippingMethods, shippingMethods } from '../shipping/shipping.js';
import { adminSettings, changeSettings, type SettingsPart } from './settings.js';

/** What the store charges and shows about itself is for super-admins. */
export function adminStoreRoutes(config: Config, storage: StorageAdapter, logger?: Logger): Router {
  const router = Router();
  const superAdmin = requireRole('super-admin');
  const admin = (res: Response) => signedInAdmin(res).admin._id;

  router.use(['/settings', '/shipping-methods', '/coupons', '/payment-status'], superAdmin);

  router.get('/settings', async (_req, res) => {
    // The name and the currency come from the server's environment, and cannot be changed here.
    res.json({ ...(await adminSettings()), store: config.store });
  });
  const parts: SettingsPart[] = ['general', 'fees', 'tax', 'cities'];
  for (const part of parts) {
    router.put(`/settings/${part}`, async (req, res) => {
      const replaced = await changeSettings(part, req.body, admin(res), (pictures) => verifyMediaRefs(storage, pictures));
      await removeUnreferencedMedia(storage, replaced, logger);
      res.json({ ...(await adminSettings()), store: config.store });
    });
  }

  router.get('/shipping-methods', async (_req, res) => {
    res.json(await shippingMethods());
  });
  router.post('/shipping-methods', async (req, res) => {
    res.status(201).json(await addShippingMethod(req.body, admin(res)));
  });
  router.put('/shipping-methods/order', async (req, res) => {
    res.json(await orderShippingMethods(req.body, admin(res)));
  });
  router.put('/shipping-methods/:id', async (req, res) => {
    res.json(await changeShippingMethod(req.params.id, req.body, admin(res)));
  });
  router.delete('/shipping-methods/:id', async (req, res) => {
    await deleteShippingMethod(req.params.id, req.query, admin(res));
    res.status(204).end();
  });

  router.get('/coupons', async (req, res) => {
    res.json(await coupons(req.query));
  });
  router.post('/coupons', async (req, res) => {
    res.status(201).json(await addCoupon(req.body, admin(res)));
  });
  router.get('/coupons/:id', async (req, res) => {
    res.json(await getCoupon(req.params.id));
  });
  router.put('/coupons/:id', async (req, res) => {
    res.json(await changeCoupon(req.params.id, req.body, admin(res)));
  });
  router.delete('/coupons/:id', async (req, res) => {
    await deleteCoupon(req.params.id, req.query, admin(res));
    res.status(204).end();
  });

  // Status and environment only: no key, not even part of one.
  router.get('/payment-status', async (_req, res) => {
    const { provider, razorpay } = config.payment;
    const last = await WebhookEventModel.findOne({ done: true }, 'createdAt').sort({ createdAt: -1 }).lean();
    res.json({
      provider,
      environment: provider === 'razorpay' ? (razorpay.keyId.startsWith('rzp_live_') ? 'live' : 'test') : provider,
      currency: config.store.currency,
      lastNotice: last?.createdAt.toISOString() ?? null,
    });
  });
  return router;
}
