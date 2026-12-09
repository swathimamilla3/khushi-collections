import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { type ClientSession, model, Schema, type Types } from 'mongoose';
import type { Config } from '../../config/config.js';
import { HOUR, MINUTE } from '../rate-limit/rate-limit.js';

export type SessionKind = 'customer' | 'admin' | 'vendor';

export interface Session {
  _id: Types.ObjectId;
  kind: SessionKind;
  subject: Types.ObjectId;
  tokenHash: string;
  previousHash: string | null;
  rotatedAt: Date;
  csrfToken: string;
  /** The latest end, however active the session is. */
  endsAt: Date;
  expiresAt: Date;
}

const schema = new Schema<Session>(
  {
    kind: { type: String, enum: ['customer', 'admin', 'vendor'], required: true },
    subject: { type: Schema.Types.ObjectId, required: true },
    tokenHash: { type: String, required: true },
    previousHash: { type: String, default: null },
    rotatedAt: { type: Date, required: true },
    csrfToken: { type: String, required: true },
    endsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ previousHash: 1 });
schema.index({ kind: 1, subject: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = model('Session', schema);

const DAY = 24 * HOUR;
const LIFETIME = {
  customer: { idle: 30 * DAY, total: 90 * DAY },
  admin: { idle: 2 * HOUR, total: 12 * HOUR },
  vendor: { idle: 4 * HOUR, total: 24 * HOUR },
};
export const ROTATE_AFTER = 15 * MINUTE;
/** Requests that were already on their way may still carry the token before the last rotation. */
export const ROTATION_GRACE = 30_000;

export const randomToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const earlier = (a: number, b: number) => new Date(Math.min(a, b));

export async function createSession(kind: SessionKind, subject: Types.ObjectId): Promise<{ token: string; session: Session }> {
  const token = randomToken();
  const now = Date.now();
  const { idle, total } = LIFETIME[kind];
  const created = await SessionModel.create({
    kind,
    subject,
    tokenHash: hashToken(token),
    rotatedAt: new Date(now),
    csrfToken: randomToken(),
    endsAt: new Date(now + total),
    expiresAt: earlier(now + idle, now + total),
  });
  return { token, session: created.toObject() };
}

/** `newToken` is set when the token was replaced and must be sent to the browser. */
export async function findSession(
  kind: SessionKind,
  token: string,
): Promise<{ session: Session; newToken?: string } | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const hash = hashToken(token);
  const now = Date.now();
  const alive = { kind, expiresAt: { $gt: new Date(now) } };

  const session = await SessionModel.findOne({ ...alive, tokenHash: hash }).lean();
  if (session) {
    if (now - session.rotatedAt.getTime() < ROTATE_AFTER) return { session };
    const newToken = randomToken();
    const rotated = await SessionModel.findOneAndUpdate(
      { _id: session._id, tokenHash: hash },
      {
        tokenHash: hashToken(newToken),
        previousHash: hash,
        rotatedAt: new Date(now),
        expiresAt: earlier(now + LIFETIME[kind].idle, session.endsAt.getTime()),
      },
      { returnDocument: 'after' },
    ).lean();
    if (rotated) return { session: rotated, newToken };
  }

  const replaced = await SessionModel.findOne({ ...alive, previousHash: hash }).lean();
  if (!replaced) return null;
  if (now - replaced.rotatedAt.getTime() <= ROTATION_GRACE) return { session: replaced };
  // An old token used again may have been stolen: nobody keeps this session.
  await SessionModel.deleteOne({ _id: replaced._id });
  return null;
}

export async function endSession(id: Types.ObjectId): Promise<void> {
  await SessionModel.deleteOne({ _id: id });
}

export async function endAllSessions(kind: SessionKind, subject: Types.ObjectId, session?: ClientSession): Promise<void> {
  await SessionModel.deleteMany({ kind, subject }, session ? { session } : {});
}

function cookie(config: Config, kind: SessionKind) {
  const secure = config.secureCookies;
  const prefix = secure ? '__Secure-' : '';
  if (kind === 'admin') {
    return {
      name: `${prefix}admin-session`,
      options: { httpOnly: true, secure, sameSite: 'strict' as const, path: '/api/v1/admin' },
    };
  }
  if (kind === 'vendor') {
    return {
      name: `${prefix}vendor-session`,
      options: { httpOnly: true, secure, sameSite: 'strict' as const, path: '/api/v1/vendor' },
    };
  }
  return {
    name: `${secure ? '__Host-' : ''}session`,
    options: { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' },
  };
}

export function readSessionCookie(config: Config, kind: SessionKind, req: Request): string | null {
  const { name } = cookie(config, kind);
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

export function setSessionCookie(config: Config, kind: SessionKind, res: Response, token: string, session: Session): void {
  const { name, options } = cookie(config, kind);
  res.cookie(name, token, { ...options, expires: session.endsAt });
}

export function clearSessionCookie(config: Config, kind: SessionKind, res: Response): void {
  const { name, options } = cookie(config, kind);
  res.clearCookie(name, options);
}
