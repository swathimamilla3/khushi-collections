import { type RequestHandler, Router } from 'express';
import type { Config } from '../../config/config.js';
import { noStore, requireAdmin } from '../auth/guards.js';
import { getAdminTrackingReport, resolveAndTrackRedirect } from './tracking.service.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Public redirect route mounted BEFORE the SPA catch-all.
 * Never errors on unknown codes — always 302s to "/" as fallback.
 */
export function trackingRedirectRoutes(config: Config, pages: RequestHandler): Router {
  const router = Router();
  router.get('/r/:code', pages, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const code = String(req.params.code ?? '');
      const ua = req.get('user-agent');
      const resolved = await resolveAndTrackRedirect(code, ua);
      if (!resolved) {
        res.redirect(302, '/');
        return;
      }
      // Readable by the SPA (httpOnly: false) so checkout can tie back conversions.
      res.cookie('kc_ref', resolved.code, {
        httpOnly: false,
        sameSite: 'lax',
        secure: config.secureCookies,
        path: '/',
        maxAge: THIRTY_DAYS_MS,
      });
      res.redirect(302, resolved.redirectUrl);
    } catch {
      res.redirect(302, '/');
    }
  });
  return router;
}

/** Admin-only tracking stats endpoint mounted under /api/v1/admin. */
export function adminTrackingRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore, requireAdmin(config));
  router.get('/tracking', async (req, res) => {
    res.json(await getAdminTrackingReport(req.query as Record<string, unknown>, config.store.currency));
  });
  return router;
}
