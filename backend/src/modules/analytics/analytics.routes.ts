import { Router } from 'express';
import type { Config } from '../../config/config.js';
import { noStore, requireAdmin } from '../auth/guards.js';
import { getGa4Report, isGa4Configured } from './ga4.service.js';

const DAY_MS = 24 * 3_600_000;
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Admin-only GA4 traffic endpoint mounted under /api/v1/admin. */
export function adminAnalyticsRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore, requireAdmin(config));
  router.get('/analytics', async (req, res) => {
    if (!isGa4Configured(config)) {
      res.json({ configured: false });
      return;
    }
    const q = req.query as Record<string, unknown>;
    const to = isDate(q.to) ? q.to : ymd(new Date());
    const from = isDate(q.from) ? q.from : ymd(new Date(Date.now() - 27 * DAY_MS));
    try {
      res.json(await getGa4Report(config, { from, to }));
    } catch (err) {
      // Never break the dashboard on a Google outage or misconfigured key.
      res.json({
        configured: true,
        error: err instanceof Error ? err.message : 'Analytics is temporarily unavailable.',
        totals: { activeUsers: 0, newUsers: 0, sessions: 0, pageViews: 0 },
        days: [],
        topPages: [],
        sources: [],
      });
    }
  });
  return router;
}
