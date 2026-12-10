import { type Response, Router } from 'express';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { OrderModel } from './order.model.js';
import { noStore, requireAdmin, requireCustomer, requireRole, signedInAdmin, signedInCustomer } from '../auth/guards.js';
import type { Geocoder } from '../location/geocoder.js';
import type { PaymentGateway } from '../payments/gateway.js';
import type { MockGateway } from '../payments/mock.js';
import { clientKey, enforce, HOUR } from '../rate-limit/rate-limit.js';
import { checkoutOptions, placeOrder, quote, retryPayment } from './checkout.service.js';
import { adminOrder, changeStatus, confirmOrder, listOrders, markCodPaid, readOrder, refreshOrder, refundsDue, trackOrder } from './order.service.js';
import { refundPayment } from './refunds.js';

const buyer = (res: Response) => signedInCustomer(res).customer;

export function checkoutRoutes(config: Config, gateway: PaymentGateway, geocoder: Geocoder): Router {
  const router = Router();
  router.use(noStore, requireCustomer(config));
  router.get('/options', async (_req, res) => {
    res.json(await checkoutOptions(config, gateway, geocoder.available));
  });
  router.post('/quote', async (req, res) => {
    res.json(await quote(buyer(res), req.body));
  });
  router.post('/locate', async (req, res) => {
    await enforce({ key: `locate:${buyer(res)._id.toHexString()}`, max: 20, windowMs: HOUR });
    const position = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
    res.json(await geocoder.find(validate(position, req.body)));
  });
  return router;
}

export function orderRoutes(config: Config, gateway: PaymentGateway): Router {
  const router = Router();
  router.use(noStore);
  router.post('/track', async (req, res) => {
    res.json(await trackOrder(req.body, clientKey(req)));
  });

  router.use(requireCustomer(config));
  router.get('/', async (req, res) => {
    res.json(await listOrders(buyer(res)._id, req.query));
  });
  router.post('/', async (req, res) => {
    res.status(201).json(await placeOrder(config, gateway, buyer(res), req.body, clientKey(req)));
  });
  router.get('/:number', async (req, res) => {
    res.json(await readOrder(buyer(res)._id, req.params.number));
  });
  router.post('/:number/pay', async (req, res) => {
    await enforce({ key: `order-pay:${buyer(res)._id.toHexString()}`, max: 30, windowMs: HOUR });
    res.json(await retryPayment(gateway, buyer(res)._id, req.params.number));
  });
  router.post('/:number/confirm', async (req, res) => {
    await enforce({ key: `order-confirm:${buyer(res)._id.toHexString()}`, max: 60, windowMs: HOUR });
    res.json(await confirmOrder(gateway, buyer(res)._id, req.params.number, req.body));
  });
  router.post('/:number/refresh', async (req, res) => {
    await enforce({ key: `order-refresh:${buyer(res)._id.toHexString()}`, max: 60, windowMs: HOUR });
    res.json(await refreshOrder(gateway, buyer(res)._id, req.params.number));
  });
  return router;
}

/** The mock provider's window pays here. Mounted only with the mock, which production refuses. */
export function mockPaymentRoutes(config: Config, gateway: MockGateway): Router {
  const router = Router();
  router.use(noStore, requireCustomer(config));
  router.post('/:orderId', async (req, res) => {
    const owned = await OrderModel.exists({ gatewayOrder: req.params.orderId, customer: buyer(res)._id });
    if (!owned) throw new AppError(404, 'ORDER_NOT_FOUND', 'There is no such order');
    const { outcome } = validate(z.object({ outcome: z.enum(['captured', 'authorized', 'failed']) }), req.body);
    res.json(gateway.pay(req.params.orderId, outcome));
  });
  return router;
}

export function adminOrderRoutes(config: Config, gateway: PaymentGateway): Router {
  const router = Router();
  router.use(noStore, requireAdmin(config));
  const admin = (res: Response) => signedInAdmin(res).admin._id;
  router.get('/orders/:number', async (req, res) => {
    res.json(await adminOrder(req.params.number));
  });
  router.put('/orders/:number/status', async (req, res) => {
    res.json(await changeStatus(req.params.number, req.body, admin(res)));
  });
  router.post('/orders/:number/cod-paid', async (req, res) => {
    res.json(await markCodPaid(req.params.number, req.body, admin(res)));
  });
  router.get('/refunds/due', requireRole('super-admin'), async (_req, res) => {
    res.json({ items: await refundsDue() });
  });
  router.post('/payments/:id/refund', requireRole('super-admin'), async (req, res) => {
    res.json(await refundPayment(gateway, String(req.params.id), admin(res), req.body));
  });
  return router;
}
