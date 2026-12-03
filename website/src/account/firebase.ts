import { deleteApp, getApps, initializeApp } from '@firebase/app';
import { inMemoryPersistence, initializeAuth, RecaptchaVerifier, signInWithPhoneNumber } from '@firebase/auth';
import { ApiError, isRecord } from '@shared/api/client';
import type { FirebaseKeys } from '@shared/api/public-config';

const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'The code is wrong or has expired',
  'auth/code-expired': 'The code is wrong or has expired',
  'auth/too-many-requests': 'Too many requests, please try again later',
  'auth/quota-exceeded': 'Sign-in is unavailable at the moment',
  'auth/network-request-failed': 'Could not reach the server',
  'auth/invalid-phone-number': 'Enter a valid mobile number',
};

function readable(error: unknown): Error {
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  const message = MESSAGES[code];
  return message ? new ApiError(400, code, message) : new Error('Phone sign-in failed');
}

/** Sends a code and returns the function that exchanges it for a token the server verifies. */
export async function sendFirebaseCode(keys: FirebaseKeys, phone: string): Promise<(code: string) => Promise<string>> {
  await Promise.all(getApps().map((app) => deleteApp(app)));
  // Nothing is kept in the browser: the session is the server's cookie.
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
