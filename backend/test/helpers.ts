import { type AppDependencies, createApp } from '../src/app.js';
import { loadConfig } from '../src/config/config.js';
import { createLogger } from '../src/logger.js';

export const logger = createLogger('silent');

export function testApp(
  env: Record<string, string> = {},
  overrides: Partial<AppDependencies> = {},
) {
  return createApp({
    config: loadConfig({ NODE_ENV: 'test', ...env }),
    logger,
    database: { isReady: () => Promise.resolve(true) },
    ...overrides,
  });
}
