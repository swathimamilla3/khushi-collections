import { isIP } from 'node:net';
import { z } from 'zod';

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

const integer = (min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.number().min(min).max(max))
    .default(fallback);

const NAMED_RANGES = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isProxyAddress(entry: string): boolean {
  if (NAMED_RANGES.has(entry)) return true;
  const [address = '', prefix, ...rest] = entry.split('/');
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return /^\d+$/.test(prefix) && Number(prefix) > 0 && Number(prefix) <= (version === 4 ? 32 : 128);
}

/** "false", a number of proxy hops, or a comma-separated list of proxy addresses. */
const trustProxy = z
  .string()
  .default('false')
  .transform((value, ctx): false | number | string[] => {
    if (value === 'false' || value === '0') return false;
    if (/^\d{1,2}$/.test(value)) return Number(value);
    const entries = value.split(',').map((entry) => entry.trim());
    if (entries.every(isProxyAddress)) return entries;
    ctx.addIssue({
      code: 'custom',
      message: 'must be "false", a number of proxy hops, or a comma-separated list of IPs/CIDRs',
    });
    return z.NEVER;
  });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().optional(),
  PORT: integer(0, 65_535, 4000),
  PUBLIC_URL: z
    .url({ protocol: /^https?$/, error: 'must be an http(s) URL' })
    .default('http://localhost:5173'),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\/.+/, 'must start with mongodb:// or mongodb+srv://')
    .optional(),
  STORE_NAME: z.string().max(80).default('Khushi Collections'),
  STORE_CURRENCY: z
    .string()
    .regex(/^[A-Z]{3}$/, 'must be a three-letter ISO 4217 code such as INR')
    .default('INR'),
  TRUST_PROXY: trustProxy,
  RATE_LIMIT_WINDOW_MS: integer(1_000, 86_400_000, 60_000),
  RATE_LIMIT_MAX: integer(1, 1_000_000, 300),
  BODY_LIMIT_BYTES: integer(1_024, 10_485_760, 102_400),
  OTP_PROVIDER: z.enum(['mock', 'twilio', 'firebase', 'none']).optional(),
  TWILIO_SID: z.string().regex(/^AC[a-f0-9]{32}$/i, 'must be a Twilio Account SID').optional(),
  TWILIO_TOKEN: z.string().min(1).max(200).optional(),
  TWILIO_PHONE: z.string().regex(/^\+[1-9][0-9]{6,14}$/, 'must be an E.164 phone number').optional(),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[a-f0-9]{32}$/i, 'must be a Twilio Account SID').optional(),
  TWILIO_AUTH_TOKEN: z.string().min(1).max(200).optional(),
  TWILIO_FROM_NUMBER: z.string().regex(/^\+[1-9][0-9]{6,14}$/, 'must be an E.164 phone number').optional(),
  // A single test phone that always receives a fixed sign-in code and no real SMS — for payment-gateway
  // review of a login-gated checkout. Both must be set together; leave unset to disable.
  TEST_OTP_PHONE: z
    .string()
    .regex(/^(\+91|91|0)?[6-9][0-9]{9}$/, 'must be a 10-digit Indian mobile number')
    .transform((value) => `+91${value.slice(-10)}`)
    .optional(),
  TEST_OTP_CODE: z.string().regex(/^[0-9]{6}$/, 'must be a 6-digit code').optional(),
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z0-9-]{4,40}$/, 'must be a Firebase project id').optional(),
  FIREBASE_API_KEY: z.string().max(200).optional(),
  FIREBASE_AUTH_DOMAIN: z.string().regex(/^[a-z0-9.-]+$/, 'must be a host name').optional(),
  FIREBASE_APP_ID: z.string().max(200).optional(),
  EMAIL_PROVIDER: z.enum(['mock', 'smtp', 'none']).optional(),
  SMTP_URL: z.string().regex(/^smtps?:\/\/.+/, 'must start with smtp:// or smtps://').optional(),
  EMAIL_FROM: z.string().max(200).regex(/^.+@.+$/, 'must be an email address').optional(),
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'none']).optional(),
  RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, 'must be a Razorpay key id').optional(),
  RAZORPAY_KEY_SECRET: z.string().max(200).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().max(200).optional(),
  LOCATION_PROVIDER: z.enum(['mock', 'url', 'google', 'none']).optional(),
  LOCATION_URL: z.url({ protocol: /^https$/, error: 'must be an https URL' }).optional(),
  GOOGLE_MAPS_API_KEY: z.string().min(1).max(200).optional(),
  STORAGE_PROVIDER: z.enum(['mock', 'cloudinary', 'none']).optional(),
  CLOUDINARY_URL: z
    .string()
    .regex(/^cloudinary:\/\/[^:@\s]+:[^@\s]+@[a-zA-Z0-9_-]+$/, 'must be a cloudinary://api_key:api_secret@cloud_name URL')
    .optional(),
  STORAGE_FOLDER: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,60}$/, 'must be letters, digits, dashes or underscores')
    .optional(),
  GA_MEASUREMENT_ID: z.string().regex(/^G-[A-Z0-9]{4,20}$/, 'must be a Google Analytics 4 measurement id like G-XXXXXXXXXX').optional(),
  GOOGLE_SITE_VERIFICATION: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,100}$/, 'must be the content of the google-site-verification meta tag')
    .optional(),
  // GA4 Data API (service account) — lets the admin dashboard read live traffic from Google Analytics.
  GA_PROPERTY_ID: z.string().regex(/^\d{6,15}$/, 'must be the numeric GA4 property id, e.g. 570774468').optional(),
  GA_SA_CLIENT_EMAIL: z.string().email('must be the service-account client_email').optional(),
  GA_SA_PRIVATE_KEY: z.string().min(40, 'must be the service-account private_key PEM').optional(),
  // Easiest path: paste the whole downloaded service-account JSON key file into this one variable.
  GA_SA_JSON: z.string().min(40, 'must be the full service-account JSON key').optional(),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

/** An adapter whose keys are all set is used by default. Without keys, development uses its local mock. */
function chooseProvider<T extends string>(
  name: string,
  asked: T | 'mock' | 'none' | undefined,
  real: T,
  keys: Record<string, string | undefined>,
  isProduction: boolean,
  problems: string[],
): T | 'mock' | 'none' {
  const missing = Object.keys(keys).filter((key) => !keys[key]);
  const switchedOff = asked === 'mock' || asked === 'none';
  if (asked === 'mock' && isProduction) problems.push(`${name}=mock is not allowed in production`);
  if (!switchedOff && missing.length > 0 && (asked === real || missing.length < Object.keys(keys).length)) {
    for (const key of missing) problems.push(`${key} is required for ${name}=${real}`);
  }
  if (asked) return asked;
  if (missing.length === 0) return real;
  return isProduction ? 'none' : 'mock';
}

/**
 * The reverse-geocoder used to fill an address from a position. 'google' (Google Geocoding API,
 * key stays on the server) is preferred when GOOGLE_MAPS_API_KEY is set, else a Nominatim-like
 * LOCATION_URL, else off (a local mock in development).
 */
function chooseLocation(
  asked: 'mock' | 'url' | 'google' | 'none' | undefined,
  googleKey: string | undefined,
  locationUrl: string | undefined,
  isProduction: boolean,
  problems: string[],
): 'mock' | 'url' | 'google' | 'none' {
  if (asked === 'mock' && isProduction) problems.push('LOCATION_PROVIDER=mock is not allowed in production');
  if (asked === 'google' && !googleKey) problems.push('GOOGLE_MAPS_API_KEY is required for LOCATION_PROVIDER=google');
  if (asked === 'url' && !locationUrl) problems.push('LOCATION_URL is required for LOCATION_PROVIDER=url');
  if (asked) return asked;
  if (googleKey) return 'google';
  if (locationUrl) return 'url';
  return isProduction ? 'none' : 'mock';
}

const REQUIRED_IN_PRODUCTION = ['MONGODB_URI', 'PUBLIC_URL', 'STORE_NAME', 'STORE_CURRENCY'];

export type Config = ReturnType<typeof loadConfig>;

/** Passed by "npm run dev:local". A flag works on every shell, unlike blanking a variable. */
export const MEMORY_DATABASE_FLAG = '--memory-db';

export function loadConfig(
  source: Record<string, string | undefined>,
  args: readonly string[] = [],
) {
  // An empty or blank value counts as unset, so a copied .env.example behaves sensibly.
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    const trimmed = value?.trim();
    if (trimmed) env[key] = trimmed;
  }

  const problems: string[] = [];
  if (args.includes(MEMORY_DATABASE_FLAG)) {
    if (env.NODE_ENV === 'production') {
      problems.push(`${MEMORY_DATABASE_FLAG} (npm run dev:local) is not allowed in production`);
    }
    delete env.MONGODB_URI;
  }
  if (env.NODE_ENV === 'production') {
    for (const name of REQUIRED_IN_PRODUCTION) {
      if (!env[name]) problems.push(`${name} is required in production`);
    }
  }
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Only names and rules are reported: the values may be secrets.
    for (const issue of parsed.error.issues) {
      problems.push(`${issue.path.join('.')}: ${issue.message}`);
    }
  }
  if (!parsed.success || problems.length > 0) throw new ConfigError(problems);

  const v = parsed.data;
  const isProduction = v.NODE_ENV === 'production';
  const twilioSid = v.TWILIO_SID ?? v.TWILIO_ACCOUNT_SID;
  const twilioToken = v.TWILIO_TOKEN ?? v.TWILIO_AUTH_TOKEN;
  const twilioPhone = v.TWILIO_PHONE ?? v.TWILIO_FROM_NUMBER;
  const twilioKeys = {
    TWILIO_SID: twilioSid,
    TWILIO_TOKEN: twilioToken,
    TWILIO_PHONE: twilioPhone,
  };
  const firebaseKeys = {
    FIREBASE_PROJECT_ID: v.FIREBASE_PROJECT_ID,
    FIREBASE_API_KEY: v.FIREBASE_API_KEY,
    FIREBASE_AUTH_DOMAIN: v.FIREBASE_AUTH_DOMAIN,
    FIREBASE_APP_ID: v.FIREBASE_APP_ID,
  };
  const emailKeys = { SMTP_URL: v.SMTP_URL, EMAIL_FROM: v.EMAIL_FROM };
  const storageKeys = { CLOUDINARY_URL: v.CLOUDINARY_URL };
  const hasAnyTwilio = Object.values(twilioKeys).some(Boolean);
  const otpProvider =
    v.OTP_PROVIDER === 'twilio' || (!v.OTP_PROVIDER && hasAnyTwilio)
      ? chooseProvider('OTP_PROVIDER', v.OTP_PROVIDER, 'twilio', twilioKeys, isProduction, problems)
      : chooseProvider('OTP_PROVIDER', v.OTP_PROVIDER, 'firebase', firebaseKeys, isProduction, problems);
  const emailProvider = chooseProvider('EMAIL_PROVIDER', v.EMAIL_PROVIDER, 'smtp', emailKeys, isProduction, problems);
  const paymentKeys = {
    RAZORPAY_KEY_ID: v.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: v.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: v.RAZORPAY_WEBHOOK_SECRET,
  };
  const paymentProvider = chooseProvider('PAYMENT_PROVIDER', v.PAYMENT_PROVIDER, 'razorpay', paymentKeys, isProduction, problems);
  if (!isProduction && v.RAZORPAY_KEY_ID && !v.RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
    problems.push('RAZORPAY_KEY_ID: a live key is allowed in production only');
  }
  if (paymentProvider === 'razorpay' && v.STORE_CURRENCY !== 'INR') problems.push('STORE_CURRENCY must be INR with Razorpay');
  const locationProvider = chooseLocation(v.LOCATION_PROVIDER, v.GOOGLE_MAPS_API_KEY, v.LOCATION_URL, isProduction, problems);
  const storageProvider = chooseProvider('STORAGE_PROVIDER', v.STORAGE_PROVIDER, 'cloudinary', storageKeys, isProduction, problems);
  if (problems.length > 0) throw new ConfigError(problems);
  const cloudinary = v.CLOUDINARY_URL ? parseCloudinaryUrl(v.CLOUDINARY_URL) : null;
  return {
    env: v.NODE_ENV,
    isProduction,
    host: v.HOST ?? (isProduction ? '0.0.0.0' : '127.0.0.1'),
    port: v.PORT,
    publicUrl: v.PUBLIC_URL,
    mongodbUri: v.MONGODB_URI,
    store: { name: v.STORE_NAME, currency: v.STORE_CURRENCY },
    trustProxy: v.TRUST_PROXY,
    rateLimit: { windowMs: v.RATE_LIMIT_WINDOW_MS, max: v.RATE_LIMIT_MAX },
    bodyLimitBytes: v.BODY_LIMIT_BYTES,
    otp: {
      provider: otpProvider,
      twilio: {
        accountSid: twilioSid ?? '',
        authToken: twilioToken ?? '',
        fromNumber: twilioPhone ?? '',
      },
      firebase: {
        projectId: v.FIREBASE_PROJECT_ID ?? '',
        apiKey: v.FIREBASE_API_KEY ?? '',
        authDomain: v.FIREBASE_AUTH_DOMAIN ?? '',
        appId: v.FIREBASE_APP_ID ?? '',
      },
      // Enabled only when both are set; one test number signs in with a fixed code and gets no SMS.
      test: v.TEST_OTP_PHONE && v.TEST_OTP_CODE ? { phone: v.TEST_OTP_PHONE, code: v.TEST_OTP_CODE } : null,
    },
    email: { provider: emailProvider, smtpUrl: v.SMTP_URL ?? '', from: v.EMAIL_FROM ?? '' },
    payment: {
      provider: paymentProvider,
      razorpay: {
        keyId: v.RAZORPAY_KEY_ID ?? '',
        keySecret: v.RAZORPAY_KEY_SECRET ?? '',
        webhookSecret: v.RAZORPAY_WEBHOOK_SECRET ?? '',
      },
    },
    location: { provider: locationProvider, url: v.LOCATION_URL ?? '', apiKey: v.GOOGLE_MAPS_API_KEY ?? '' },
    storage: {
      provider: storageProvider,
      folder: v.STORAGE_FOLDER ?? `store-${v.NODE_ENV}`,
      cloudinary,
    },
    analytics: {
      gaMeasurementId: v.GA_MEASUREMENT_ID ?? '',
      siteVerification: v.GOOGLE_SITE_VERIFICATION ?? '',
      ga4: readGa4(v),
    },
    secureCookies: isProduction || v.PUBLIC_URL.startsWith('https://'),
    logLevel: v.LOG_LEVEL,
  };
}

function parseCloudinaryUrl(raw: string) {
  const parsed = new URL(raw);
  return {
    cloudName: parsed.hostname,
    apiKey: decodeURIComponent(parsed.username),
    apiSecret: decodeURIComponent(parsed.password),
  };
}

/**
 * The GA4 service-account credentials. Two ways to supply them:
 *   - GA_SA_JSON: the whole downloaded JSON key file (easiest), or
 *   - GA_SA_CLIENT_EMAIL + GA_SA_PRIVATE_KEY separately.
 * The JSON form wins when present. Render stores PEMs with literal "\n", which we restore.
 */
function readGa4(v: { GA_PROPERTY_ID?: string; GA_SA_CLIENT_EMAIL?: string; GA_SA_PRIVATE_KEY?: string; GA_SA_JSON?: string }) {
  let clientEmail = v.GA_SA_CLIENT_EMAIL ?? '';
  let privateKey = v.GA_SA_PRIVATE_KEY ?? '';
  if (v.GA_SA_JSON) {
    try {
      const j = JSON.parse(v.GA_SA_JSON) as { client_email?: unknown; private_key?: unknown };
      if (typeof j.client_email === 'string') clientEmail = j.client_email;
      if (typeof j.private_key === 'string') privateKey = j.private_key;
    } catch {
      // Ignore malformed JSON — GA4 simply stays unconfigured.
    }
  }
  return { propertyId: v.GA_PROPERTY_ID ?? '', clientEmail, privateKey: privateKey.replace(/\\n/g, '\n') };
}
