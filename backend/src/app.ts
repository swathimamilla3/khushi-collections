import express, { type Express } from 'express';
import type { Config } from './config/config.js';
import { errorHandler, notFound } from './http/errors.js';
import { type FrontendBuilds, frontendRouter } from './http/frontend.js';
import {
  apiRateLimit,
  bodySizeLimit,
  requestId,
  requestLogger,
  securityHeaders,
} from './http/middleware.js';
import type { Logger } from './logger.js';
import { catalogueRoutes } from './modules/catalogue/catalogue.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { homeRoutes } from './modules/home/home.routes.js';
import { publicConfigRoutes } from './modules/public-config/public-config.routes.js';
import { settingsRoutes } from './modules/settings/settings.js';

export interface AppDependencies {
  config: Config;
  logger: Logger;
  database: { isReady(): Promise<boolean> };
  /** Set when this process also serves the built website and admin panel. */
  frontend?: FrontendBuilds;
}

export function createApp({ config, logger, database, frontend }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(requestId, requestLogger(logger), securityHeaders(config));

  // Health checks stay outside the rate limit so monitoring is never throttled.
  app.use('/api/v1/health', healthRoutes(database));
  app.use('/api', apiRateLimit(config), bodySizeLimit(config.bodyLimitBytes));
  app.use('/api', express.json({ limit: config.bodyLimitBytes }));
  app.use('/api/v1/config', publicConfigRoutes(config));
  app.use('/api/v1/settings', settingsRoutes());
  app.use('/api/v1/home', homeRoutes());
  app.use('/api/v1', catalogueRoutes());
  app.use('/api', notFound);

  if (frontend) app.use(frontendRouter(frontend));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
