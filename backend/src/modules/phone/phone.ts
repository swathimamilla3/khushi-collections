import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { countHit, HOUR } from '../rate-limit/rate-limit.js';

/** Indian mobile numbers, stored as +91 and ten digits. */
export const phoneNumber = z
  .string()
  .max(20)
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(\+91|91|0)?[6-9][0-9]{9}$/, 'must be a 10-digit Indian mobile number'))
  .transform((value) => `+91${value.slice(-10)}`);

/**
 * How a phone number is proved. With "code" this server makes and checks the codes and the adapter delivers them.
 * With "firebase" the browser completes Firebase Phone Auth and the server verifies the resulting token.
 */
export type PhoneProof =
  | { kind: 'code'; send: (phone: string, code: string) => Promise<void> }
  | { kind: 'firebase'; verify: (idToken: string) => Promise<string> }
  | { kind: 'none' };

export function mockPhoneProof(logger: Logger): PhoneProof {
  return {
    kind: 'code',
    send: (phone, code) => {
      logger.warn({ phone: `******${phone.slice(-4)}`, code }, 'MOCK one-time code (local only)');
      return Promise.resolve();
    },
  };
}

const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_AGE_SECONDS = 900;

const claims = z.object({
  sub: z.string().min(1),
  auth_time: z.number(),
  phone_number: z.string(),
  firebase: z.object({ sign_in_provider: z.literal('phone') }),
});

/** Anything else is a fault while fetching Google's keys, not a bad token. */
const BAD_TOKEN = /^ERR_(JWT_|JWS_|JOSE_ALG_NOT_ALLOWED|JOSE_NOT_SUPPORTED|JWKS_NO_MATCHING_KEY)/;

export function firebasePhoneProof(
  projectId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(JWKS)),
): PhoneProof {
  return {
    kind: 'firebase',
    verify: async (idToken) => {
      const refused = () => new AppError(401, 'PHONE_NOT_VERIFIED', 'The phone number could not be verified');
      const result = await jwtVerify(idToken, keys, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat'],
      }).catch((err: unknown) => {
        if (err instanceof Error && 'code' in err && BAD_TOKEN.test(String(err.code))) throw refused();
        throw new AppError(503, 'SIGN_IN_UNAVAILABLE', 'Sign-in is unavailable at the moment');
      });
      const parsed = claims.safeParse(result.payload);
      if (!parsed.success) throw refused();
      const { sub, auth_time: authTime, phone_number: number } = parsed.data;
      const now = Date.now() / 1000;
      if (authTime < now - MAX_AGE_SECONDS || authTime > now + 60) throw refused();
      const phone = phoneNumber.safeParse(number);
      if (!phone.success || phone.data !== number) {
        throw new AppError(400, 'PHONE_NOT_SUPPORTED', 'Only Indian mobile numbers can be used');
      }
      // Once per sign-in at Firebase, not only once per token: refreshed tokens keep the same auth_time.
      const proof = createHash('sha256').update(`${sub}:${authTime}`).digest('hex');
      if (!(await countHit({ key: `firebase:${proof}`, max: 1, windowMs: HOUR }))) throw refused();
      return phone.data;
    },
  };
}

export function twilioPhoneProof(
  twilio: { accountSid: string; authToken: string; fromNumber: string },
  storeName: string,
  logger: Logger,
): PhoneProof {
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${twilio.accountSid}/Messages.json`;
  const auth = Buffer.from(`${twilio.accountSid}:${twilio.authToken}`).toString('base64');
  return {
    kind: 'code',
    send: async (phone, code) => {
      const body = new URLSearchParams({
        To: phone,
        From: twilio.fromNumber,
        Body: `Your ${storeName} verification code is ${code}. Valid for 10 minutes.`,
      });
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }).catch((err: unknown) => {
        logger.error({ err }, 'Twilio SMS request failed');
        throw new AppError(503, 'SIGN_IN_UNAVAILABLE', 'Sign-in is unavailable at the moment');
      });
      if (!res.ok) {
        logger.error({ status: res.status }, 'Twilio SMS rejected request');
        throw new AppError(503, 'SIGN_IN_UNAVAILABLE', 'Sign-in is unavailable at the moment');
      }
    },
  };
}

export function createPhoneProof(config: Config, logger: Logger): PhoneProof {
  switch (config.otp.provider) {
    case 'mock':
      return mockPhoneProof(logger);
    case 'twilio':
      return twilioPhoneProof(config.otp.twilio, config.store.name, logger);
    case 'firebase':
      return firebasePhoneProof(config.otp.firebase.projectId);
    case 'none':
      return { kind: 'none' };
  }
}
