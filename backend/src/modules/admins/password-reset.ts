import { model, Schema, type Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { audit } from '../audit/audit.js';
import { endAllSessions, hashToken, randomToken } from '../auth/session.js';
import type { Mailer } from '../email/mailer.js';
import { clearLimit, countHit, HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { AdminModel } from './admin.js';
import { hashPassword } from './password.js';

interface Reset {
  /** The administrator: there is one link at a time, and a new one replaces it. */
  _id: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
}

const schema = new Schema<Reset>({
  _id: { type: Schema.Types.ObjectId, required: true },
  tokenHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ResetModel = model('PasswordReset', schema);

export const signInKey = (email: string) => `admin-sign-in:${email}`;

/** Runs after the response was sent, so neither its content nor its time tells whether the email exists. */
export async function sendReset(mailer: Mailer, publicUrl: string, email: string): Promise<void> {
  if (!(await countHit({ key: `admin-reset:${email}`, max: 3, windowMs: HOUR }))) return;
  const admin = await AdminModel.findOne({ email, active: true }).lean();
  if (!admin) return;
  const token = randomToken();
  await ResetModel.replaceOne(
    { _id: admin._id },
    { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * MINUTE) },
    { upsert: true },
  );
  // After "#", so the token reaches neither server logs nor other sites.
  const link = new URL('/admin/reset-password', publicUrl);
  link.hash = `token=${token}`;
  await mailer.send({
    to: admin.email,
    subject: 'Reset your admin password',
    text: `Open this link within 30 minutes to choose a new password:\n\n${link.href}\n\nIf you did not ask for it, ignore this email.`,
  });
}

export async function confirmReset(token: string, password: string): Promise<void> {
  // Removed first: however many requests arrive, one of them gets it.
  const reset = await ResetModel.findOneAndDelete({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  const admin = reset ? await AdminModel.findOne({ _id: reset._id, active: true }).lean() : null;
  if (!admin) throw new AppError(400, 'RESET_INVALID', 'This link is invalid or has expired');
  await AdminModel.updateOne({ _id: admin._id }, { passwordHash: await hashPassword(password) });
  await audit(null, admin._id, 'admin.password-reset', admin._id.toHexString());
  await endAllSessions('admin', admin._id);
  await clearLimit(signInKey(admin.email));
}
