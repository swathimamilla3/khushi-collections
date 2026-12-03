import { Router } from 'express';
import type { Config } from '../../config/config.js';
import type { Logger } from '../../logger.js';
import type { Mailer } from '../email/mailer.js';
import { clientKey } from '../rate-limit/rate-limit.js';
import {
  confirmNewsletter,
  listAdminSubscribers,
  streamSubscribersCsv,
  subscribeNewsletter,
  unsubscribeNewsletter,
} from './newsletter.service.js';

export function newsletterRoutes(config: Config, mailer: Mailer, logger?: Logger): Router {
  const router = Router();

  router.post('/subscribe', async (req, res) => {
    const result = await subscribeNewsletter(req.body, clientKey(req), mailer, config, logger);
    res.status(202).json(result);
  });

  router.post('/confirm', async (req, res) => {
    res.json(await confirmNewsletter(req.body));
  });

  router.post('/unsubscribe', async (req, res) => {
    res.json(await unsubscribeNewsletter(req.body));
  });

  return router;
}

export function adminNewsletterRoutes(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json(await listAdminSubscribers(req.query));
  });

  router.get('/export', async (req, res) => {
    await streamSubscribersCsv(req.query, res);
  });

  return router;
}
