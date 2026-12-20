import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { model, Schema } from 'mongoose';
import { AppError } from '../../http/errors.js';
import type { PhoneProof } from '../phone/phone.js';
import { countHit, enforce, HOUR, MINUTE } from '../rate-limit/rate-limit.js';

export type Purpose = 'sign-in' | 'delete-account' | 'vendor-register';

interface Otp {
  _id: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
}

const schema = new Schema<Otp>({
  _id: { type: String, required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, required: true, default: 0 },
  expiresAt: { type: Date, required: true },
});
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpModel = model('Otp', schema);

const LIFETIME = 10 * MINUTE;
export const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;

const idOf = (purpose: Purpose, phone: string) =>
  `${purpose}:${createHash('sha256').update(phone).digest('hex')}`;
const hashCode = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');

type CodeProof = Extract<PhoneProof, { kind: 'code' }>;

/** One test phone that always gets a fixed code and no SMS, for payment-gateway review. */
export interface TestOtp {
  phone: string;
  code: string;
}

/** A new code replaces the one before it. */
export async function sendOtp(
  proof: CodeProof,
  purpose: Purpose,
  phone: string,
  client: string,
  test: TestOtp | null = null,
): Promise<void> {
  await enforce({ key: `otp-send-ip:${client}`, max: 20, windowMs: HOUR });
  if (!(await countHit({ key: `otp-wait:${purpose}:${phone}`, max: 1, windowMs: RESEND_SECONDS * 1000 }))) {
    throw new AppError(429, 'OTP_TOO_SOON', `Please wait ${RESEND_SECONDS} seconds before asking for another code`);
  }
  await enforce({ key: `otp-send:${phone}`, max: 5, windowMs: HOUR });
  const id = idOf(purpose, phone);
  // The one configured test number signs in with its fixed code; no real SMS is sent.
  const isTest = test !== null && purpose === 'sign-in' && phone === test.phone;
  const code = isTest ? test.code : String(randomInt(1_000_000)).padStart(6, '0');
  await OtpModel.replaceOne(
    { _id: id },
    { codeHash: hashCode(id, code), attempts: 0, expiresAt: new Date(Date.now() + LIFETIME) },
    { upsert: true },
  );
  if (!isTest) await proof.send(phone, code);
}

/** Every try is counted before the code is compared, and a right code can be used once. */
export async function checkOtp(purpose: Purpose, phone: string, code: string, client: string): Promise<void> {
  await enforce(
    { key: `otp-check-ip:${client}`, max: 60, windowMs: HOUR },
    { key: `otp-check:${phone}`, max: 25, windowMs: HOUR },
  );
  const id = idOf(purpose, phone);
  const otp = await OtpModel.findOneAndUpdate(
    { _id: id, attempts: { $lt: MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean();
  const wrong = () => new AppError(400, 'OTP_INVALID', 'The code is wrong or has expired');
  if (!otp) throw wrong();
  if (!timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(hashCode(id, code)))) throw wrong();
  const used = await OtpModel.deleteOne({ _id: id, codeHash: otp.codeHash });
  if (used.deletedCount !== 1) throw wrong();
}

export async function forgetOtps(phone: string): Promise<void> {
  await OtpModel.deleteMany({ _id: { $in: [idOf('sign-in', phone), idOf('delete-account', phone)] } });
}
