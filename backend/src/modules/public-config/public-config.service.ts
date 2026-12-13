import type { Config } from '../../config/config.js';

export interface PublicConfig {
  storeName: string;
  currency: string;
  signIn: { provider: 'code' | 'firebase' | 'none'; firebase: Config['otp']['firebase'] | null };
  /** Whether the server can fill an address from the customer's position. */
  canLocate: boolean;
}

/** Explicit allowlist: each client-safe value is named here, never spread from config. */
export function getPublicConfig(config: Config): PublicConfig {
  const { provider, firebase } = config.otp;
  return {
    storeName: config.store.name,
    currency: config.store.currency,
    signIn: {
      provider: provider === 'mock' || provider === 'twilio' ? 'code' : provider,
      firebase: provider === 'firebase' ? firebase : null,
    },
    canLocate: config.location.provider !== 'none',
  };
}
