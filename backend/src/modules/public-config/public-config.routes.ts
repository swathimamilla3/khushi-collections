import { Router } from 'express';
import type { Config } from '../../config/config.js';
import { getPublicConfig } from './public-config.service.js';

export function publicConfigRoutes(config: Config): Router {
  const router = Router();
  router.get('/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json(getPublicConfig(config));
  });
  return router;
}
