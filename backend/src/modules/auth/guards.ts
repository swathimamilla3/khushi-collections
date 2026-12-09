import { timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { type Admin, AdminModel } from '../admins/admin.js';
import { type Customer, CustomerModel } from '../customers/customer.model.js';
import { type Store, StoreModel } from '../stores/store.model.js';
import {
  clearSessionCookie, endSession, findSession, readSessionCookie, type Session, type SessionKind, setSessionCookie,
} from './session.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Browsers say where a request comes from; one from another site may not change anything. */
export function sameOriginOnly(config: Config): RequestHandler {
  const own = new URL(config.publicUrl).origin;
  return (req, _res, next) => {
    if (SAFE.has(req.method)) {
      next();
      return;
    }
    const { origin } = req.headers;
    const host = req.get('host');
    const known =
      origin === undefined ||
      origin === own ||
      (URL.canParse(origin) && host !== undefined && new URL(origin).host === host);
    if (!known || req.headers['sec-fetch-site'] === 'cross-site') {
      next(new AppError(403, 'CROSS_SITE_REQUEST', 'This request came from another site'));
      return;
    }
    next();
  };
}

export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

function checkCsrf(req: Request, session: Session): void {
  if (SAFE.has(req.method)) return;
  const sent = Buffer.from(req.get('x-csrf-token') ?? '');
  const expected = Buffer.from(session.csrfToken);
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
    throw new AppError(403, 'CSRF_REFUSED', 'Please reload the page and try again');
  }
}

async function currentSession(config: Config, kind: SessionKind, req: Request, res: Response): Promise<Session | null> {
  const token = readSessionCookie(config, kind, req);
  if (!token) return null;
  const found = await findSession(kind, token);
  if (!found) {
    clearSessionCookie(config, kind, res);
    return null;
  }
  if (found.newToken) setSessionCookie(config, kind, res, found.newToken, found.session);
  return found.session;
}

/** The customer is read on every request, so blocking takes effect at once. */
export async function currentCustomer(config: Config, req: Request, res: Response) {
  const session = await currentSession(config, 'customer', req, res);
  if (!session) return null;
  const customer = await CustomerModel.findById(session.subject).lean();
  if (customer && !customer.blocked) return { session, customer };
  await endSession(session._id);
  clearSessionCookie(config, 'customer', res);
  return null;
}

export async function currentAdmin(config: Config, req: Request, res: Response) {
  const session = await currentSession(config, 'admin', req, res);
  if (!session) return null;
  const admin = await AdminModel.findById(session.subject).lean();
  if (admin?.active) return { session, admin };
  await endSession(session._id);
  clearSessionCookie(config, 'admin', res);
  return null;
}

/** A suspended or deleted store loses its session at once; a pending one may still sign in to see its status. */
export async function currentVendor(config: Config, req: Request, res: Response) {
  const session = await currentSession(config, 'vendor', req, res);
  if (!session) return null;
  const store = await StoreModel.findById(session.subject).lean();
  if (store && store.status !== 'suspended') return { session, store };
  await endSession(session._id);
  clearSessionCookie(config, 'vendor', res);
  return null;
}

const signedOut = () => new AppError(401, 'SIGNED_OUT', 'Please sign in');

export function requireCustomer(config: Config): RequestHandler {
  return async (req, res, next) => {
    const current = await currentCustomer(config, req, res);
    if (!current) throw signedOut();
    checkCsrf(req, current.session);
    res.locals.customer = current;
    next();
  };
}

export function requireAdmin(config: Config): RequestHandler {
  return async (req, res, next) => {
    const current = await currentAdmin(config, req, res);
    if (!current) throw signedOut();
    checkCsrf(req, current.session);
    res.locals.admin = current;
    next();
  };
}

/** After requireAdmin. */
export const requireRole =
  (...roles: Admin['role'][]): RequestHandler =>
  (_req, res, next) => {
    if (!roles.includes(signedInAdmin(res).admin.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You are not allowed to do this');
    }
    next();
  };

export function requireVendor(config: Config): RequestHandler {
  return async (req, res, next) => {
    const current = await currentVendor(config, req, res);
    if (!current) throw signedOut();
    checkCsrf(req, current.session);
    res.locals.store = current;
    next();
  };
}

/** After requireVendor: actions that only an approved store may take (manage products, fulfil orders). */
export const requireApprovedStore: RequestHandler = (_req, res, next) => {
  if (signedInVendor(res).store.status !== 'approved') {
    throw new AppError(403, 'STORE_NOT_APPROVED', 'Your store is awaiting approval');
  }
  next();
};

export const signedInCustomer = (res: Response) => res.locals.customer as { session: Session; customer: Customer };
export const signedInAdmin = (res: Response) => res.locals.admin as { session: Session; admin: Admin };
export const signedInVendor = (res: Response) => res.locals.store as { session: Session; store: Store };
