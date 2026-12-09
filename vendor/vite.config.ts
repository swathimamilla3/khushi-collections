import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Vite serves only below /vendor/; the address without the slash is typed too, and production answers it. */
const slash: Plugin = {
  name: 'vendor-slash',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const [path, query] = (request.url ?? '').split(/(?=\?)/);
      if (path !== '/vendor') return next();
      response.statusCode = 301;
      response.setHeader('Location', `/vendor/${query ?? ''}`);
      response.end();
    });
  },
};

export default defineConfig(({ mode }) => {
  const { PORT } = loadEnv(mode, '..', 'PORT');
  return {
    base: '/vendor/',
    plugins: [slash, react(), tailwindcss()],
    resolve: {
      alias: { '@shared': fileURLToPath(new URL('../website/src/shared', import.meta.url)) },
    },
    build: { assetsInlineLimit: 0 },
    server: {
      port: 5176,
      strictPort: true,
      proxy: { '/api': { target: `http://127.0.0.1:${PORT || '4000'}`, changeOrigin: false } },
    },
    test: { environment: 'jsdom', testTimeout: 20_000, restoreMocks: true, unstubGlobals: true, setupFiles: ['test/setup.ts'] },
  };
});
