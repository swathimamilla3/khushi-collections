import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import { AppError } from './errors.js';

export interface FrontendBuilds {
  website: string;
  admin: string;
}

// Same depth from src/http and dist/http: the repository root.
const root = fileURLToPath(new URL('../../../', import.meta.url));

export const defaultBuilds: FrontendBuilds = {
  website: path.join(root, 'website', 'dist'),
  admin: path.join(root, 'admin', 'dist'),
};

export function assertBuilt(builds: FrontendBuilds): void {
  for (const [name, dir] of Object.entries({ ...builds })) {
    if (!existsSync(path.join(dir, 'index.html'))) {
      throw new Error(`The ${name} build is missing. Run "npm run build" first.`);
    }
  }
}

function singlePageApp(dir: string): Router {
  const router = Router();
  router.use(
    '/assets',
    express.static(path.join(dir, 'assets'), {
      immutable: true,
      maxAge: '1y',
      index: false,
      redirect: false,
    }),
    (_req, _res, next) => {
      // A missing asset must not be answered with index.html.
      next(new AppError(404, 'NOT_FOUND', 'The requested resource does not exist'));
    },
  );
  router.use(
    express.static(dir, {
      index: false,
      redirect: false,
      setHeaders: (res, file) => {
        res.setHeader('Cache-Control', file.endsWith('.html') ? 'no-store' : 'no-cache');
      },
    }),
  );
  router.get('/{*path}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile('index.html', { root: dir, cacheControl: false });
  });
  return router;
}

export function frontendRouter(builds: FrontendBuilds): Router {
  const router = Router();
  router.use('/admin', singlePageApp(builds.admin));
  router.use(singlePageApp(builds.website));
  return router;
}
