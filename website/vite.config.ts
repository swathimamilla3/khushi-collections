import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The fonts of the first screen, asked for together with the styles instead of after them. */
const FIRST_FONTS = /(comfortaa-latin-[46]00|poppins-latin-600)-normal-[^/]*\.woff2$/;

const preloadFonts: Plugin = {
  name: 'preload-fonts',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) =>
      Object.keys(bundle ?? {})
        .filter((file) => FIRST_FONTS.test(file))
        .map((file) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: `/${file}` }, injectTo: 'head' })),
  },
};

export default defineConfig(({ mode }) => {
  // Read only to find the API during development; nothing here reaches the bundle.
  const { PORT } = loadEnv(mode, '..', 'PORT');
  return {
    plugins: [react(), tailwindcss(), preloadFonts],
    resolve: { alias: { '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)) } },
    // Never inline assets: the content security policy allows only same-origin files.
    build: { assetsInlineLimit: 0 },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': { target: `http://127.0.0.1:${PORT || '4000'}`, changeOrigin: false },
        // As in production, where one address serves all apps.
        '/admin': { target: 'http://localhost:5174', ws: true },
        '/vendor': { target: 'http://localhost:5176', ws: true },
      },
    },
    test: { environment: 'jsdom', testTimeout: 20_000, restoreMocks: true, unstubGlobals: true, setupFiles: ['test/setup.ts'] },
  };
});
