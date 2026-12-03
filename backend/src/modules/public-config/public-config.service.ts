import type { Config } from '../../config/config.js';

export interface PublicConfig {
  storeName: string;
  currency: string;
}

/** Explicit allowlist: each client-safe value is named here, never spread from config. */
export function getPublicConfig(config: Config): PublicConfig {
  return { storeName: config.store.name, currency: config.store.currency };
}
