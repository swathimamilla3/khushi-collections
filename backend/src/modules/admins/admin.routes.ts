import { Router } from 'express';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { audit } from '../audit/audit.js';
import { currentAdmin, noStore, requireAdmin, signedInAdmin } from '../auth/guards.js';
import { clearSessionCookie, createSession, endSession, setSessionCookie } from '../auth/session.js';
import type { Logger } from '../../logger.js';
import { adminCatalogueRoutes } from '../catalogue/admin-catalogue.routes.js';
import { adminContentRoutes } from '../content/admin-content.routes.js';
import type { Mailer } from '../email/mailer.js';
import { createUnavailableStorage, type StorageAdapter } from '../media/storage.js';
import { adminNewsletterRoutes } from '../newsletter/newsletter.routes.js';
import { clearLimit, clientKey, countHit, enforce, HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { adminReviewRoutes } from '../reviews/review.routes.js';
import { adminStoreRoutes } from '../settings/admin-store.routes.js';
import { adminStoresRoutes } from '../stores/admin-stores.routes.js';
import { adminSupportRoutes } from '../support/ticket.routes.js';
import { type Admin, adminEmail, AdminModel, adminPassword } from './admin.js';
import { hashPassword, verifyPassword } from './password.js';
import { confirmReset, sendReset, signInKey } from './password-reset.js';

const publicAdmin = ({ name, email, role }: Admin) => ({ name, email, role });

/** Checked when the email is unknown, so that takes as long as a wrong password. */
let decoy: Promise<string> | undefined;

async function checkPassword(email: string, password: string): Promise<Admin> {
  // Counted before the check and for unknown emails too, so the lock tells nothing and cannot be outrun.
  const key = signInKey(email);
  if (!(await countHit({ key, max: 5, windowMs: 15 * MINUTE }))) {
    throw new AppError(429, 'LOCKED', 'Too many attempts. Please try again in 15 minutes');
  }
  const admin = await AdminModel.findOne({ email }).select('+passwordHash').lean();
  decoy ??= hashPassword('decoy');
  const right = await verifyPassword(password, admin?.passwordHash ?? (await decoy));
  if (!admin?.active || !right) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is wrong');
  }
  await clearLimit(key);
  return admin;
}

export function adminRoutes(
  config: Config,
  mailer: Mailer,
  storage: StorageAdapter = createUnavailableStorage(),
  logger?: Logger,
): Router {
  const router = Router();
  router.use(noStore);

  router.get('/auth/session', async (req, res) => {
    const current = await currentAdmin(config, req, res);
    res.json({
      admin: current ? publicAdmin(current.admin) : null,
      csrfToken: current?.session.csrfToken ?? null,
    });
  });

  router.post('/auth/sign-in', async (req, res) => {
    await enforce({ key: `admin-sign-in-ip:${clientKey(req)}`, max: 30, windowMs: 15 * MINUTE });
    const data = validate(z.object({ email: adminEmail, password: z.string().min(1).max(200) }), req.body);
    const admin = await checkPassword(data.email, data.password);
    const before = await currentAdmin(config, req, res);
    if (before) await endSession(before.session._id);
    await audit(null, admin._id, 'admin.sign-in', admin._id.toHexString());
    const { token, session } = await createSession('admin', admin._id);
    setSessionCookie(config, 'admin', res, token, session);
    res.json({ admin: publicAdmin(admin), csrfToken: session.csrfToken });
  });

  router.post('/auth/password-reset/request', async (req, res) => {
    await enforce({ key: `admin-reset-ip:${clientKey(req)}`, max: 10, windowMs: HOUR });
    const { email } = validate(z.object({ email: adminEmail }), req.body);
    if (!mailer.available) throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Email is not set up, so no link can be sent');
    res.status(202).json({});
    sendReset(mailer, config.publicUrl, email).catch((err: unknown) => {
      // Mail errors can quote the message, which holds the link.
      req.log.error({ error: err instanceof Error ? err.name : 'unknown' }, 'password reset email failed');
    });
  });

  router.post('/auth/password-reset/confirm', async (req, res) => {
    await enforce({ key: `admin-reset-confirm-ip:${clientKey(req)}`, max: 10, windowMs: HOUR });
    const token = z.string().regex(/^[\w-]{43}$/);
    const data = validate(z.object({ token, password: adminPassword }), req.body);
    await confirmReset(data.token, data.password);
    res.status(204).end();
  });

  // Everything below needs an administrator, also paths that do not exist.
  router.use(requireAdmin(config));

  router.post('/auth/sign-out', async (_req, res) => {
    await endSession(signedInAdmin(res).session._id);
    clearSessionCookie(config, 'admin', res);
    res.status(204).end();
  });

  router.use(adminCatalogueRoutes(storage, logger));
  router.use(adminStoreRoutes(config, storage, logger));
  router.use(adminStoresRoutes(config));
  router.use('/reviews', adminReviewRoutes());
  router.use('/support', adminSupportRoutes());
  router.use('/content', adminContentRoutes(storage, logger));
  router.use('/newsletter', adminNewsletterRoutes());
  return router;
}
