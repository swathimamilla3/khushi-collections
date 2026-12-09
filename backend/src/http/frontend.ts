import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type RequestHandler, Router } from 'express';
import { AppError } from './errors.js';

export interface FrontendBuilds {
  website: string;
  admin: string;
  vendor: string;
}

// Same depth from src/http and dist/http: the repository root.
const root = fileURLToPath(new URL('../../../', import.meta.url));

export const defaultBuilds: FrontendBuilds = {
  website: path.join(root, 'website', 'dist'),
  admin: path.join(root, 'admin', 'dist'),
  vendor: path.join(root, 'vendor', 'dist'),
};

export function assertBuilt(builds: FrontendBuilds): void {
  for (const [name, dir] of Object.entries({ ...builds })) {
    if (!existsSync(path.join(dir, 'index.html'))) {
      throw new Error(`The ${name} build is missing. Run "npm run build" first.`);
    }
  }
}

function singlePageApp(dir: string, page: RequestHandler[]): Router {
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
  // Only with its metadata.
  router.get('/index.html', page);
  router.use(
    express.static(dir, {
      index: false,
      redirect: false,
      setHeaders: (res) => {
        // Pictures and icons keep their name when they change.
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    }),
  );
  router.get('/{*path}', page);
  return router;
}

const indexOf = (dir: string) => readFileSync(path.join(dir, 'index.html'), 'utf8');

export function frontendRouter(builds: FrontendBuilds, websitePage: (template: string) => RequestHandler[]): Router {
  const router = Router();
  const adminIndex = indexOf(builds.admin);
  const adminPage: RequestHandler = (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('html').send(adminIndex);
  };
  router.use('/admin', singlePageApp(builds.admin, [adminPage]));
  const vendorIndex = indexOf(builds.vendor);
  const vendorPage: RequestHandler = (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('html').send(vendorIndex);
  };
  router.use('/vendor', singlePageApp(builds.vendor, [vendorPage]));
  router.use(singlePageApp(builds.website, websitePage(indexOf(builds.website))));
  return router;
}
