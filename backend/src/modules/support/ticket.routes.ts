import { Router } from 'express';
import type { Config } from '../../config/config.js';
import type { Logger } from '../../logger.js';
import { currentCustomer } from '../auth/guards.js';
import type { Mailer } from '../email/mailer.js';
import { clientKey } from '../rate-limit/rate-limit.js';
import { createSupportTicket, listAdminTickets, updateAdminTicket } from './ticket.service.js';

export function supportRoutes(config: Config, mailer: Mailer, logger?: Logger): Router {
  const router = Router();

  router.post('/tickets', async (req, res) => {
    const current = await currentCustomer(config, req, res);
    const result = await createSupportTicket(
      req.body,
      clientKey(req),
      current?.customer._id ?? null,
      mailer,
      config.store.name,
      logger,
    );
    res.status(201).json(result);
  });

  return router;
}

export function adminSupportRoutes(): Router {
  const router = Router();

  router.get('/tickets', async (req, res) => {
    res.json(await listAdminTickets(req.query));
  });

  router.patch('/tickets/:id', async (req, res) => {
    res.json(await updateAdminTicket(String(req.params.id), req.body));
  });

  return router;
}
