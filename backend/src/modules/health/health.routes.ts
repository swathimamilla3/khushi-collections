import { Router } from 'express';
import { AppError } from '../../http/errors.js';

export function healthRoutes(database: { isReady(): Promise<boolean> }): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.get('/ready', async (_req, res) => {
    if (!(await database.isReady())) {
      throw new AppError(503, 'NOT_READY', 'The database is not available');
    }
    res.json({ status: 'ok' });
  });
  return router;
}
