import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['test/local-only.ts'],
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
