import { Router } from 'express';
import type { Config } from '../../config/config.js';
import { noStore, requireCustomer, signedInCustomer } from '../auth/guards.js';
import { catchGift, getWallet } from './wallet.service.js';

export function walletRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore);
  router.use(requireCustomer(config));

  router.get('/', async (_req, res) => {
    res.json(await getWallet(signedInCustomer(res).customer._id));
  });

  // The server decides the random reward and enforces the daily limit.
  router.post('/catch', async (_req, res) => {
    res.json(await catchGift(signedInCustomer(res).customer._id));
  });

  return router;
}
