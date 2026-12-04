import { createTransport } from 'nodemailer';
import { type Config, ConfigError, loadConfig } from '../config/config.js';
import { createDatabase } from '../database/database.js';
import { describeTarget } from '../database/hosts.js';
import { missingIndexes } from '../database/indexes.js';
import { assertBuilt, defaultBuilds, type FrontendBuilds } from '../http/frontend.js';
import { createLogger } from '../logger.js';
import { AdminModel } from '../modules/admins/admin.js';
import { ProductModel } from '../modules/catalogue/product.model.js';
import { AboutPageModel, POLICY_SLUGS, StaticPageModel } from '../modules/content/content.model.js';
import { ShippingMethodModel } from '../modules/shipping/shipping.js';

export interface Check {
  state: 'ok' | 'warn' | 'fail';
  name: string;
  /** Never a value of the environment, nor what a service answered. */
  note: string;
}

export interface PreflightOptions {
  builds?: FrontendBuilds;
  fetch?: typeof fetch;
  verifySmtp?: (url: string) => Promise<unknown>;
  /** For a trial run on a server before the keys are changed. */
  testPayments?: boolean;
}

const TIMEOUT_MS = 10_000;

async function verifyTransport(url: string): Promise<unknown> {
  const transport = createTransport(url);
  try {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    });
    return await Promise.race([transport.verify(), late]).finally(() => clearTimeout(timer));
  } finally {
    transport.close();
  }
}

/** Everything a production start needs, in the order the owner sets it up. */
export async function preflight(env: Record<string, string | undefined>, options: PreflightOptions = {}): Promise<Check[]> {
  const { builds = defaultBuilds, fetch: ask = fetch, verifySmtp = verifyTransport, testPayments = false } = options;
  const checks: Check[] = [];
  const add = (state: Check['state'], name: string, note: string) => void checks.push({ state, name, note });

  try {
    assertBuilt(builds);
    add('ok', 'Build', 'the website and the admin panel are built');
  } catch {
    add('fail', 'Build', 'run "npm run build" first');
  }

  let config: Config;
  try {
    config = loadConfig({ ...env, NODE_ENV: 'production' });
    add('ok', 'Configuration', 'every value is there and readable');
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    for (const problem of err.problems) add('fail', 'Configuration', problem);
    return checks;
  }

  const { protocol, hostname, pathname } = new URL(config.publicUrl);
  if (protocol !== 'https:') add('fail', 'PUBLIC_URL', 'must start with https://');
  else if (/^(localhost|127\.|\[::1\])|(^|\.)(example(\.[a-z]+)?|invalid|test|localhost)$/.test(hostname)) add('fail', 'PUBLIC_URL', 'must be the real address of the store');
  else if (pathname !== '/') add('fail', 'PUBLIC_URL', 'must be an address without a path');
  else add('ok', 'PUBLIC_URL', 'is an https address');
  if (config.trustProxy === false) add('warn', 'TRUST_PROXY', 'is false: behind a reverse proxy, every visitor shares one rate limit. Set the number of proxies');
  else add('ok', 'TRUST_PROXY', 'is set');

  await Promise.all([
    checkDatabase(config, Boolean(env.ADMIN_PASSWORD?.trim()), add),
    checkFirebase(config, ask, add),
    checkEmail(config, verifySmtp, add),
    checkRazorpay(config, ask, testPayments, add),
    checkCloudinary(config, ask, add),
  ]);
  if (config.location.provider === 'none') add('warn', 'Location', 'LOCATION_URL is not set: checkout does not offer "use my location" (optional)');
  return checks;
}

type Add = (state: Check['state'], name: string, note: string) => void;

const missing = (name: string, what: string) => `is not configured: ${name} must be set. Without it ${what}`;

/** The status of an answer, or null when there was none. */
async function statusOf(ask: typeof fetch, url: string, headers: Record<string, string> = {}): Promise<number | null> {
  try {
    const response = await ask(url, { headers, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
    await response.body?.cancel();
    return response.status;
  } catch {
    return null;
  }
}

function report(add: Add, name: string, status: number | null) {
  if (status === null) add('fail', name, 'could not be reached from here');
  else if (status === 200) add('ok', name, 'answers and accepts the keys');
  else if ([400, 401, 403, 404].includes(status)) add('fail', name, `refuses the keys (HTTP ${status})`);
  else add('fail', name, `answers with HTTP ${status}`);
}

const basic = (user: string, password: string) => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` });

async function checkFirebase(config: Config, ask: typeof fetch, add: Add) {
  if (config.otp.provider === 'twilio') {
    const { accountSid, authToken } = config.otp.twilio;
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}.json`;
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
    report(add, 'Customer sign-in (Twilio)', await statusOf(ask, url, { Authorization: `Basic ${auth}` }));
    return;
  }
  if (config.otp.provider !== 'firebase') {
    add(
      'fail',
      'Customer sign-in',
      missing('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER (or FIREBASE_*)', 'nobody can sign in or order'),
    );
    return;
  }
  const url = `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(config.otp.firebase.apiKey)}`;
  report(add, 'Customer sign-in (Firebase)', await statusOf(ask, url, { Referer: config.publicUrl }));
}

async function checkEmail(config: Config, verify: (url: string) => Promise<unknown>, add: Add) {
  if (config.email.provider !== 'smtp') {
    add('fail', 'Email', missing('SMTP_URL and EMAIL_FROM', 'no order mail or password reset is sent'));
    return;
  }
  try {
    await verify(config.email.smtpUrl);
    add('ok', 'Email (SMTP)', 'the server accepts the sign-in');
  } catch {
    add('fail', 'Email (SMTP)', 'the server could not be reached or refuses the sign-in');
  }
}

async function checkRazorpay(config: Config, ask: typeof fetch, testPayments: boolean, add: Add) {
  if (config.payment.provider !== 'razorpay') {
    add('fail', 'Payments', missing('RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET', 'nobody can pay'));
    return;
  }
  const { keyId, keySecret } = config.payment.razorpay;
  if (keyId.startsWith('rzp_test_')) {
    add(testPayments ? 'warn' : 'fail', 'Payments', 'RAZORPAY_KEY_ID is a test key: no real money moves. For a trial, use --test-payments');
  }
  report(add, 'Payments (Razorpay)', await statusOf(ask, 'https://api.razorpay.com/v1/orders?count=1', basic(keyId, keySecret)));
}

async function checkCloudinary(config: Config, ask: typeof fetch, add: Add) {
  const { provider, cloudinary } = config.storage;
  if (provider !== 'cloudinary' || !cloudinary) {
    add('fail', 'Image storage', missing('CLOUDINARY_URL', 'no picture can be uploaded'));
    return;
  }
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudinary.cloudName)}/ping`;
  report(add, 'Image storage (Cloudinary)', await statusOf(ask, url, basic(cloudinary.apiKey, cloudinary.apiSecret)));
}

async function checkDatabase(config: Config, passwordLeft: boolean, add: Add) {
  const uri = config.mongodbUri ?? '';
  const target = describeTarget(uri);
  if (!target.name) add('fail', 'Database', 'MONGODB_URI does not name a database: write it after the host, as in /store');
  const database = createDatabase(uri, createLogger('silent'));
  try {
    await database.connectOnce();
    const db = database.connection.db;
    if (!db) throw new Error('not connected');
    const hello = await db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      add('fail', 'Database', 'is not a replica set, which transactions need');
      return;
    }
    add('ok', 'Database', 'is reached and is a replica set');
    const indexes = await missingIndexes();
    if (indexes.length > 0) add('fail', 'Indexes', `missing in ${indexes.join(', ')}: run "npm run create-indexes"`);
    else add('ok', 'Indexes', 'are all there');
    if (await AdminModel.exists({ role: 'super-admin', active: true })) add('ok', 'Administrator', 'there is an active super-admin');
    else add('fail', 'Administrator', 'there is none: run "npm run create-admin"');
    if (passwordLeft) add('warn', 'ADMIN_PASSWORD', 'is still set: remove it after "npm run create-admin"');
    if (!(await ShippingMethodModel.exists({ active: true }))) add('warn', 'Shipping', 'there is no active shipping method: nobody can check out');
    if (!(await ProductModel.exists({ status: 'active' }))) add('warn', 'Products', 'no product is active');
    const finished = await StaticPageModel.countDocuments({ _id: { $in: [...POLICY_SLUGS] }, isPlaceholder: false });
    const about = await AboutPageModel.exists({ _id: 'about', isPlaceholder: false });
    if (finished < POLICY_SLUGS.length || !about) add('warn', 'Pages', 'the About page or a policy is still a sample text');
  } catch {
    add('fail', 'Database', 'could not be reached, or refuses the sign-in of MONGODB_URI');
  } finally {
    await database.close();
  }
}
