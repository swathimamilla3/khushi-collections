import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type RequestHandler } from 'express';
import type { Config } from './config/config.js';
import { errorHandler, notFound } from './http/errors.js';
import { type FrontendBuilds, frontendRouter } from './http/frontend.js';
import {
  apiRateLimit,
  compressed,
  pageRateLimit,
  bodySizeLimit,
  requestId,
  requestLogger,
  securityHeaders,
} from './http/middleware.js';
import type { Logger } from './logger.js';
import { adminRoutes } from './modules/admins/admin.routes.js';
import { vendorRoutes } from './modules/stores/vendor.routes.js';
import { cartRoutes, couponRoutes, wishlistRoutes } from './modules/cart/cart.routes.js';
import { walletRoutes } from './modules/wallet/wallet.routes.js';
import { sameOriginOnly } from './modules/auth/guards.js';
import { catalogueRoutes } from './modules/catalogue/catalogue.routes.js';
import { contentRoutes } from './modules/content/content.routes.js';
import { accountRoutes, authRoutes, photoRoutes } from './modules/customers/customer.routes.js';
import { createMailer, type Mailer } from './modules/email/mailer.js';
import { createGeocoder, type Geocoder } from './modules/location/geocoder.js';
import { operationsRoutes } from './modules/operations/operations.routes.js';
import { adminOrderRoutes, checkoutRoutes, mockPaymentRoutes, orderRoutes } from './modules/orders/order.routes.js';
import { createGateway } from './modules/payments/create.js';
import type { PaymentGateway } from './modules/payments/gateway.js';
import { isMock } from './modules/payments/mock.js';
import { webhookRoutes } from './modules/payments/webhook.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { homeRoutes } from './modules/home/home.routes.js';
import { localMediaRoutes, mediaUploadRoutes } from './modules/media/media.routes.js';
import { createStorage, type StorageAdapter } from './modules/media/storage.js';
import { newsletterRoutes } from './modules/newsletter/newsletter.routes.js';
import { createPhoneProof, type PhoneProof } from './modules/phone/phone.js';
import { publicConfigRoutes } from './modules/public-config/public-config.routes.js';
import { reviewRoutes } from './modules/reviews/review.routes.js';
import { pageHandler, seoRoutes } from './modules/seo/seo.routes.js';
import { analyticsScript } from './modules/seo/render.js';
import { settingsRoutes } from './modules/settings/settings.js';
import { supportRoutes } from './modules/support/ticket.routes.js';
import { adminAnalyticsRoutes } from './modules/analytics/analytics.routes.js';
import { adminTrackingRoutes, trackingRedirectRoutes } from './modules/tracking/tracking.routes.js';

/** Saving one product: 250 variants, 20 images and the longest description fit in well under this. */
export const ADMIN_PRODUCT_BODY_BYTES = 1024 * 1024;

const isAdminProductPath = (url: string) => /^\/api\/v1\/admin\/products(\/|$)/.test(url.split('?')[0] ?? '');
const isVendorMediaPath = (url: string) => /^\/api\/v1\/vendor\/media(\/|$)/.test(url.split('?')[0] ?? '');
const isVendorProductPath = (url: string) => /^\/api\/v1\/vendor\/products(\/|$)/.test(url.split('?')[0] ?? '');
const skipGlobalBodyLimit = (url: string) => isAdminProductPath(url) || isVendorMediaPath(url) || isVendorProductPath(url);

function skipFor(skip: (url: string) => boolean, middleware: RequestHandler): RequestHandler {
  return (req, res, next) => (skip(req.originalUrl) ? next() : middleware(req, res, next));
}

export interface AppDependencies {
  config: Config;
  logger: Logger;
  database: { isReady(): Promise<boolean> };
  /** Set when this process also serves the built website and admin panel. */
  frontend?: FrontendBuilds;
  /** Replaced in tests. */
  phoneProof?: PhoneProof;
  mailer?: Mailer;
  gateway?: PaymentGateway;
  geocoder?: Geocoder;
  storage?: StorageAdapter;
}

const STORE_ASSETS_DIR = path.join(fileURLToPath(new URL('../../', import.meta.url)), 'website', 'public', 'images', 'stores');

export function createApp({
  config,
  logger,
  database,
  frontend,
  phoneProof = createPhoneProof(config, logger),
  mailer = createMailer(config, logger),
  gateway = createGateway(config),
  geocoder = createGeocoder(config),
  storage = createStorage(config, logger),
}: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(requestId, requestLogger(logger), securityHeaders(config));

  app.use(compressed());

  // Health checks stay outside the rate limit so monitoring is never throttled.
  app.use('/api/v1/health', healthRoutes(database));
  app.use('/api/v1/payments/webhook', webhookRoutes(gateway, config.bodyLimitBytes));
  app.use('/api/v1/media/local', localMediaRoutes(storage));
  app.use('/api/v1/stores/assets', express.static(STORE_ASSETS_DIR, { maxAge: '7d' }));
  app.use('/api', apiRateLimit(config), sameOriginOnly(config));
  app.use('/api/v1/account/photo', photoRoutes(config));
  app.use('/api/v1/admin/media', mediaUploadRoutes(config, storage, logger));
  app.use('/api', skipFor(skipGlobalBodyLimit, bodySizeLimit(config.bodyLimitBytes)));
  app.use('/api', skipFor(skipGlobalBodyLimit, express.json({ limit: config.bodyLimitBytes })));
  // A product with 250 variants, 20 images and a long description needs more than the general limit.
  app.use('/api/v1/admin/products', bodySizeLimit(ADMIN_PRODUCT_BODY_BYTES));
  app.use('/api/v1/admin/products', express.json({ limit: ADMIN_PRODUCT_BODY_BYTES }));
  app.use('/api/v1/config', publicConfigRoutes(config));
  app.use('/api/v1/settings', settingsRoutes());
  app.use('/api/v1/auth', authRoutes(config, phoneProof));
  app.use('/api/v1/account', accountRoutes(config, phoneProof));
  app.use('/api/v1/cart', cartRoutes(config));
  app.use('/api/v1/wishlist', wishlistRoutes(config));
  app.use('/api/v1/wallet', walletRoutes(config));
  app.use('/api/v1/coupons', couponRoutes());
  app.use('/api/v1/checkout', checkoutRoutes(config, gateway, geocoder));
  app.use('/api/v1/orders', orderRoutes(config, gateway));
  if (isMock(gateway)) app.use('/api/v1/mock-payments', mockPaymentRoutes(config, gateway));
  app.use('/api/v1/admin', adminRoutes(config, mailer, storage, logger), operationsRoutes(config, mailer), adminOrderRoutes(config, gateway), adminTrackingRoutes(config), adminAnalyticsRoutes(config));
  app.use('/api/v1/vendor', vendorRoutes(config, storage, logger, phoneProof));
  app.use('/api/v1/home', homeRoutes());
  app.use('/api/v1/content', contentRoutes());
  app.use('/api/v1/newsletter', newsletterRoutes(config, mailer, logger));
  app.use('/api/v1/support', supportRoutes(config, mailer, logger));
  app.use('/api/v1', reviewRoutes(config));
  app.use('/api/v1', catalogueRoutes());
  app.use('/api', notFound);

  if (config.analytics.gaMeasurementId) {
    const script = analyticsScript(config.analytics.gaMeasurementId);
    app.get('/analytics.js', (_req, res) => {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('application/javascript').send(script);
    });
  }
  const pages = pageRateLimit(config);
  app.use(trackingRedirectRoutes(config, pages));
  app.use(seoRoutes(config, pages));
  if (frontend) {
    app.use(frontendRouter(frontend, (template) => [pages, pageHandler(config, template, () => database.isReady())]));
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
