import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Read only to find the API during development; nothing here reaches the bundle.
  const { PORT } = loadEnv(mode, '..', 'PORT');
  return {
    base: '/admin/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@shared': fileURLToPath(new URL('../website/src/shared', import.meta.url)) },
    },
    // Never inline assets: the content security policy allows only same-origin files.
    build: { assetsInlineLimit: 0 },
    server: {
      port: 5174,
      strictPort: true,
      // The API compares the host with the origin, so it must see the browser's.
      proxy: { '/api': { target: `http://127.0.0.1:${PORT || '4000'}`, changeOrigin: false } },
    },
    test: { environment: 'jsdom', testTimeout: 20_000, restoreMocks: true, unstubGlobals: true, setupFiles: ['test/setup.ts'] },
  };
});
