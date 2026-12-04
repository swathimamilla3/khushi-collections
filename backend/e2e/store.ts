import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { createApp } from '../src/app.js';
import { type Config, loadConfig } from '../src/config/config.js';
import { createDatabase, type Database } from '../src/database/database.js';
import { describeTarget } from '../src/database/hosts.js';
import { ensureIndexes } from '../src/database/indexes.js';
import { assertBuilt, defaultBuilds } from '../src/http/frontend.js';
import { createLogger } from '../src/logger.js';
import { createFirstAdmin } from '../src/modules/admins/admin.js';
import type { Email } from '../src/modules/email/mailer.js';
import { runJobs } from '../src/modules/orders/jobs.js';
import { createMockGateway } from '../src/modules/payments/mock.js';
import type { PaymentGateway } from '../src/modules/payments/gateway.js';
import { seedCatalogue } from '../src/seed/seed.js';

export const ADMIN = { email: 'owner@example.com', password: 'a-long-password-1' };
export const SIZES = { desktop: { width: 1440, height: 900 }, mobile: { width: 360, height: 780 } } as const;
export type Size = keyof typeof SIZES;

/**
 * The store as production serves it: built pages, the real content security policy and the real payment
 * code of the website. Only what is outside is replaced: the message with the code, email, and Razorpay,
 * whose script is answered with a window that pays at once.
 */
export function useStore(name: string) {
  const logger = createLogger('silent');
  const mock = createMockGateway();
  // To the browser it is Razorpay.
  const gateway: PaymentGateway = { ...mock, kind: 'razorpay', keyId: 'rzp_test_e2e' };
  const codes = new Map<string, string>();
  const mails: Email[] = [];
  const mailer = { available: true, send: (email: Email) => Promise.resolve(void mails.push(email)) };
  let server: Server;
  let database: Database;
  let browser: Browser;
  let config: Config;
  const state = { url: '' };
  const problems: string[] = [];
  const contexts: BrowserContext[] = [];

  beforeAll(async () => {
    assertBuilt(defaultBuilds);
    const uri = new URL(inject('mongoUri'));
    uri.pathname = `/${name}`;
    if (!describeTarget(uri.href).local) throw new Error('Tests need a local database');
    server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    state.url = `http://localhost:${(server.address() as AddressInfo).port}`;
    config = loadConfig({
      NODE_ENV: 'test', PUBLIC_URL: state.url, STORE_NAME: 'Journey Store', RATE_LIMIT_MAX: '100000',
      RAZORPAY_KEY_ID: 'rzp_test_e2e', RAZORPAY_KEY_SECRET: 'not-a-secret', RAZORPAY_WEBHOOK_SECRET: 'not-a-secret',
    });
    database = createDatabase(uri.href, logger);
    server.on('request', createApp({
      config, logger, database, gateway, mailer, frontend: defaultBuilds,
      phoneProof: { kind: 'code', send: (phone, code) => Promise.resolve(void codes.set(phone, code)) },
    }));
    await database.connect();
    await database.connection.dropDatabase();
    await ensureIndexes();
    await seedCatalogue('test');
    await createFirstAdmin({ ADMIN_NAME: 'Owner', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
    // Chrome or Edge as it is installed, or the one Playwright installs.
    const asked = process.env.E2E_BROWSER || 'chrome';
    browser = await chromium.launch({ args: ['--remote-debugging-port=0'], ...(asked === 'bundled' ? {} : { channel: asked }) });
  });
  afterAll(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
    await database?.close();
  });

  // Pages that nobody looks at any more must not slow down the next ones.
  afterEach(async ({ task }) => {
    if (task.result?.state === 'fail') {
      const dir = path.join(tmpdir(), 'e2e');
      await mkdir(dir, { recursive: true });
      const pages = contexts.flatMap((context) => context.pages());
      for (const [n, page] of pages.entries()) {
        // The test has failed already, also when its page cannot be pictured.
        await page.screenshot({ path: path.join(dir, `${task.name.replaceAll(/\W+/g, '-')}-${task.id}-${n}.png`), fullPage: true }).catch(() => undefined);
      }
    }
    await Promise.all(contexts.splice(0).map((context) => context.close()));
  });

  /** A new visitor. */
  async function visitor(size: Size): Promise<Page> {
    const context = await browser.newContext({ viewport: SIZES[size], hasTouch: size === 'mobile', baseURL: state.url });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`${page.url()}: ${message.text()}`);
    });
    // The sample photographs are in Cloudinary; the journeys never use the network.
    await context.route('https://res.cloudinary.com/**', (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="100%" height="100%" fill="#e9dfd0"/></svg>',
      }));
    await context.route('https://checkout.razorpay.com/v1/checkout.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'window.Razorpay = class { constructor(o) { this.o = o; } open() { window.payInWindow(this.o.order_id, this.o.amount).then((a) => a ? this.o.handler(a) : this.o.modal.ondismiss()); } };',
      }));
    await context.exposeFunction('payInWindow', (orderId: string) => {
      const next = window.shift() ?? 'pay';
      if (next === 'close') return null;
      const { paymentId, signature } = mock.pay(orderId);
      return { razorpay_payment_id: paymentId, razorpay_signature: signature, razorpay_order_id: orderId };
    });
    return page;
  }
  /** What the payment window does next time. It pays when nothing else is said. */
  const window: ('pay' | 'close')[] = [];

  return {
    state, codes, mails, window, mock, visitor,
    jobs: () => runJobs({ config, gateway, mailer, logger }),
    /** Errors in the pages since the last call. */
    problems: () => problems.splice(0),
    /** No page may be wider than the screen. */
    async fits(page: Page) {
      const extra = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
      if (Number(extra) > 0) throw new Error(`${page.url()} is ${String(extra)} px wider than the screen`);
    },
  };
}
