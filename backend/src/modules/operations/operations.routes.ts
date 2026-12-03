import { type Response, Router } from 'express';
import type { Config } from '../../config/config.js';
import { audit } from '../audit/audit.js';
import { noStore, requireAdmin, requireRole, signedInAdmin } from '../auth/guards.js';
import type { Mailer } from '../email/mailer.js';
import { SUBSCRIBER_HEAD, subscriberExport, subscriberRows } from '../newsletter/newsletter.service.js';
import { enforce, HOUR } from '../rate-limit/rate-limit.js';
import { auditLog } from './audit-log.js';
import { sendCsv } from './csv.js';
import { dashboard } from './dashboard.js';
import { adminOrders, exportDetails as orderExport, missedBookings, ORDER_HEAD, orderRows } from './orders.js';
import { administrators, blockCustomer, changeAdministrator, createAdministrator, customers } from './people.js';
import { exportDetails as transactionExport, TRANSACTION_HEAD, transactionRows, transactions } from './transactions.js';

/** Staff work on orders and look people up. Money, exports, people's rights and the log are for super-admins. */
export function operationsRoutes(config: Config, mailer: Mailer): Router {
  const router = Router();
  router.use(noStore, requireAdmin(config));
  const superAdmin = requireRole('super-admin');
  const admin = (res: Response) => signedInAdmin(res).admin._id;
  const exportLimit = (res: Response) => enforce({ key: `export:${admin(res).toHexString()}`, max: 30, windowMs: HOUR });

  router.get('/dashboard', async (req, res) => {
    res.json(await dashboard(config, req.query));
  });
  router.get('/orders', async (req, res) => {
    res.json(await adminOrders(req.query));
  });
  router.get('/missed-bookings', async (req, res) => {
    res.json(await missedBookings(req.query));
  });
  router.get('/customers', async (req, res) => {
    res.json(await customers(req.query));
  });

  router.put('/customers/:id/blocked', superAdmin, async (req, res) => {
    await blockCustomer(String(req.params.id), req.body, admin(res));
    res.status(204).end();
  });
  router.get('/transactions', superAdmin, async (req, res) => {
    res.json(await transactions(req.query));
  });
  router.get('/audit-log', superAdmin, async (req, res) => {
    res.json(await auditLog(req.query));
  });
  router.get('/administrators', superAdmin, async (_req, res) => {
    res.json(await administrators());
  });
  router.post('/administrators', superAdmin, async (req, res) => {
    res.status(201).json(await createAdministrator(config, mailer, req.body, admin(res)));
  });
  router.put('/administrators/:id', superAdmin, async (req, res) => {
    res.json(await changeAdministrator(String(req.params.id), req.body, admin(res)));
  });

  // Logged before the first row leaves.
  router.get('/exports/orders', superAdmin, async (req, res) => {
    const details = orderExport(req.query);
    await exportLimit(res);
    await audit(null, admin(res), 'export.orders', null, details);
    await sendCsv(res, 'orders', ORDER_HEAD, orderRows(req.query));
  });
  router.get('/exports/transactions', superAdmin, async (req, res) => {
    const details = transactionExport(req.query);
    await exportLimit(res);
    await audit(null, admin(res), 'export.transactions', null, details);
    await sendCsv(res, 'transactions', TRANSACTION_HEAD, transactionRows(req.query));
  });
  router.get('/exports/newsletter', superAdmin, async (req, res) => {
    const details = subscriberExport(req.query);
    await exportLimit(res);
    await audit(null, admin(res), 'export.newsletter', null, details);
    await sendCsv(res, 'newsletter', SUBSCRIBER_HEAD, subscriberRows(req.query));
  });
  return router;
}
