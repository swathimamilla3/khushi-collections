import { deleteApp, getApps, initializeApp } from '@firebase/app';
import { inMemoryPersistence, initializeAuth, RecaptchaVerifier, signInWithPhoneNumber } from '@firebase/auth';
import { ApiError, apiRequest, isRecord } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import type { FirebaseKeys, SignInConfig } from '@shared/api/public-config';

export type PhoneEvidence = { code: string } | { idToken: string };

export interface VendorCodeSender {
  send: () => Promise<number>;
  evidence: (code: string) => Promise<PhoneEvidence>;
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'The code is wrong or has expired',
  'auth/code-expired': 'The code is wrong or has expired',
  'auth/too-many-requests': 'Too many requests, please try again later',
  'auth/quota-exceeded': 'OTP service is unavailable at the moment',
  'auth/network-request-failed': 'Could not reach the server',
  'auth/invalid-phone-number': 'Enter a valid 10-digit Indian mobile number',
};

function readable(error: unknown): Error {
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  const message = MESSAGES[code];
  return message ? new ApiError(400, code, message) : new Error('Phone verification failed');
}

async function sendFirebaseCode(keys: FirebaseKeys, phone: string): Promise<(code: string) => Promise<string>> {
  await Promise.all(getApps().map((app) => deleteApp(app)));
  const auth = initializeAuth(initializeApp({ ...keys }), { persistence: inMemoryPersistence });
  const container = document.createElement('div');
  document.body.append(container);
  const verifier = new RecaptchaVerifier(auth, container, { size: 'invisible' });
  try {
    const result = await signInWithPhoneNumber(auth, phone, verifier);
    return async (code) => {
      try {
        const { user } = await result.confirm(code);
        return await user.getIdToken();
      } catch (error) {
        throw readable(error);
      }
    };
  } catch (error) {
    throw readable(error);
  } finally {
    verifier.clear();
    container.remove();
  }
}

const parseResend = (data: unknown) => new Reader(data).number('resendSeconds');

/** Normalizes an Indian 10-digit mobile number to E.164 (+91xxxxxxxxxx), or null if invalid. */
export function normalizeIndianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s-]/g, '');
  if (!/^(\+91|91|0)?[6-9][0-9]{9}$/.test(cleaned)) return null;
  return `+91${cleaned.slice(-10)}`;
}

export function createVendorCodeSender(config: SignInConfig, e164Phone: string): VendorCodeSender | null {
  if (config.provider === 'none') return null;
  if (config.provider === 'code') {
    return {
      send: () => apiRequest('/vendor/auth/send-otp', parseResend, { method: 'POST', body: { phone: e164Phone } }),
      evidence: (code) => Promise.resolve({ code }),
    };
  }
  const { firebase } = config;
  let confirm: ((code: string) => Promise<string>) | null = null;
  return {
    send: async () => {
      confirm = await sendFirebaseCode(firebase, e164Phone);
      return 60;
    },
    evidence: async (code) => {
      if (!confirm) throw new Error('Please request an OTP first');
      return { idToken: await confirm(code) };
    },
  };
}
