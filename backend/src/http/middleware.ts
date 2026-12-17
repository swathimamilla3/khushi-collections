import { randomUUID } from 'node:crypto';
import compression from 'compression';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Config } from '../config/config.js';
import type { Logger } from '../logger.js';
import { AppError } from './errors.js';
import { SAMPLE_CLOUD } from '../seed/sample-photos.js';

export const requestId: RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};

export function requestLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: (_req, res) => String(res.getHeader('X-Request-Id')),
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      return res.statusCode >= 400 ? 'warn' : 'info';
    },
    serializers: {
      // Headers, bodies and query strings can hold credentials, so none are logged.
      req: (req: { id: string; method: string; url: string }) => ({
        id: req.id,
        method: req.method,
        path: req.url.split('?')[0],
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });
}

export function securityHeaders(config: Config): RequestHandler {
  const https = config.publicUrl.startsWith('https://');
  // Firebase Phone Auth needs reCAPTCHA. Nothing outside is allowed unless it is configured.
  const firebase = config.otp.provider === 'firebase';
  // Razorpay's window is a frame. Its documentation names only the script's address; the others were observed.
  const razorpay = config.payment.provider === 'razorpay';
  const cloud = config.storage.cloudinary?.cloudName;
  // Google Analytics 4, only when a measurement id is configured.
  const ga = Boolean(config.analytics.gaMeasurementId);
  const gaHosts = ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com'];
  const captcha = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'];
  const frames = [
    ...(firebase ? ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'] : []),
    ...(razorpay ? ['https://api.razorpay.com', 'https://checkout.razorpay.com'] : []),
  ];
  return helmet({
    // Banks open in their own window and answer to the payment frame.
    crossOriginOpenerPolicy: { policy: razorpay ? 'same-origin-allow-popups' : 'same-origin' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...(firebase ? captcha : []), ...(razorpay ? ['https://checkout.razorpay.com'] : []), ...(ga ? ['https://www.googletagmanager.com'] : [])],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'"],
        // The sample photographs' account always, also while uploads are stored elsewhere; and the configured one.
        imgSrc: ["'self'", 'data:', ...new Set([SAMPLE_CLOUD, ...(cloud ? [`https://res.cloudinary.com/${encodeURIComponent(cloud)}/`] : [])]), ...(ga ? gaHosts : [])],
        fontSrc: ["'self'"],
        connectSrc: [
          "'self'",
          ...(firebase ? ['https://identitytoolkit.googleapis.com', 'https://www.google.com/recaptcha/'] : []),
          ...(razorpay ? ['https://api.razorpay.com', 'https://lumberjack.razorpay.com'] : []),
          ...(ga ? gaHosts : []),
        ],
        ...(frames.length > 0 ? { frameSrc: frames } : {}),
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(https ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: https,
  });
}

export function apiRateLimit(config: Config): RequestHandler {
  return rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // A forwarded header from an untrusted sender is ignored, not a server fault.
    validate: { xForwardedForHeader: false },
    handler: (_req, _res, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'));
    },
  });
}

/** Pages read the database too. Files do not count. */
export function pageRateLimit(config: Config): RequestHandler {
  return rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    handler: (_req, res) => {
      res.status(429).type('text/plain').send('Too many requests. Please try again later.');
    },
  });
}

/** Answers about one person stay as they are: a compressed length could tell what is in them. */
const PERSONAL = /^\/api\/v1\/(auth|account|admin|vendor|cart|wishlist|checkout|orders)(\/|$)/i;

export function compressed(): RequestHandler {
  return compression({ filter: (req, res) => !PERSONAL.test(req.originalUrl.split('?')[0] ?? '') && compression.filter(req, res) });
}

const MAX_DISCARDED_BYTES = 8 * 1024 * 1024;

/** Rejects oversized bodies of any content type, not only those express.json() parses. */
export function bodySizeLimit(limit: number): RequestHandler {
  return (req, res, next) => {
    if (Number(req.headers['content-length'] ?? 0) <= limit) {
      next();
      return;
    }
    res.setHeader('Connection', 'close');
    const refuse = () => next(new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large'));
    // Closing while the client still sends can reset the connection and lose the answer,
    // so moderately oversized bodies are read and discarded first.
    if (Number(req.headers['content-length']) <= MAX_DISCARDED_BYTES) req.once('end', refuse);
    else refuse();
    req.resume();
  };
}
