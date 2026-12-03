import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Read only to find the API during development; nothing here reaches the bundle.
  const { PORT } = loadEnv(mode, '..', 'PORT');
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)) } },
    // Never inline assets: the content security policy allows only same-origin files.
    build: { assetsInlineLimit: 0 },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': { target: `http://127.0.0.1:${PORT || '4000'}`, changeOrigin: false },
        // As in production, where one address serves both apps.
        '/admin': { target: 'http://localhost:5174', ws: true },
      },
    },
    test: { environment: 'jsdom', restoreMocks: true, unstubGlobals: true, setupFiles: ['test/setup.ts'] },
  };
});
