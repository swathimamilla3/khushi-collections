import { apiRequest } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import type { SignInConfig } from '@shared/api/public-config';

/** What the server accepts as proof that the customer holds the phone. */
export type PhoneEvidence = { code: string } | { idToken: string };

export interface CodeSender {
  /** Answers after how many seconds another code can be asked for. */
  send: () => Promise<number>;
  evidence: (code: string) => Promise<PhoneEvidence>;
}

const parseResend = (data: unknown) => new Reader(data).number('resendSeconds');

/** Null when no provider is set up. */
export function createCodeSender(
  config: SignInConfig,
  phone: string,
  request: { path: string; body?: unknown },
): CodeSender | null {
  if (config.provider === 'none') return null;
  if (config.provider === 'code') {
    return {
      send: () => apiRequest(request.path, parseResend, { method: 'POST', body: request.body }),
      evidence: (code) => Promise.resolve({ code }),
    };
  }
  const { firebase } = config;
  let confirm: ((code: string) => Promise<string>) | null = null;
  return {
    send: async () => {
      // Loaded only when a code is asked for: it is large and nobody else needs it.
      const { sendFirebaseCode } = await import('./firebase');
      confirm = await sendFirebaseCode(firebase, phone);
      return 30;
    },
    evidence: async (code) => {
      if (!confirm) throw new Error('No code was sent');
      return { idToken: await confirm(code) };
    },
  };
}
