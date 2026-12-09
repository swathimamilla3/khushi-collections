import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { ensureIndexes, missingIndexes } from '../src/database/indexes.js';
import { backup, checkRestoreTarget, NOT_IN_BACKUP, restore, verifyBackup } from '../src/launch/backup.js';
import { preflight } from '../src/launch/preflight.js';
import { createFirstAdmin } from '../src/modules/admins/admin.js';
import { ProductModel } from '../src/modules/catalogue/product.model.js';
import { OrderEmailModel, OrderModel } from '../src/modules/orders/order.model.js';
import { seedCatalogue } from '../src/seed/seed.js';
import { useDatabase } from './with-database.js';

useDatabase('launch');
function uriOf(name: string) {
  const uri = new URL(inject('mongoUri'));
  uri.pathname = `/${name}`;
  return uri.href;
}
const root = mkdtempSync(path.join(tmpdir(), 'launch-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const folder = () => path.join(root, `b-${(n += 1)}`);

const builds = { website: path.join(root, 'website'), admin: path.join(root, 'admin'), vendor: path.join(root, 'vendor') };
for (const dir of Object.values(builds)) {
  await mkdir(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), '');
}

/** Connects to another database of the same test server. */
async function other(name: string) {
  const connection = await mongoose.createConnection(uriOf(name)).asPromise();
  await connection.dropDatabase();
  return connection;
}

describe('backup and restore (AC3)', () => {
  const contents = async (connection: mongoose.Connection) => {
    const all: Record<string, unknown> = {};
    for (const { name } of await connection.db!.listCollections().toArray()) {
      if (NOT_IN_BACKUP.includes(name)) continue;
      const documents = await connection.db!.collection(name).find().sort({ _id: 1 }).toArray();
      if (documents.length > 0) all[name] = mongoose.mongo.BSON.EJSON.stringify(documents, { relaxed: false });
    }
    return all;
  };

  it('brings back every document and every index, exactly', async () => {
    await ensureIndexes();
    await seedCatalogue('test');
    const { db } = mongoose.connection;
    await db!.collection('types').insertOne({
      long: mongoose.mongo.Long.fromString('9007199254740993'), double: new mongoose.mongo.Double(3), int: new mongoose.mongo.Int32(3),
      date: new Date(5), binary: new mongoose.mongo.Binary(Buffer.from([1, 2, 3])), decimal: mongoose.mongo.Decimal128.fromString('1.10'),
      nothing: null, nested: { list: [1, 'ü', { a: true }] },
    });
    await db!.collection('sessions').insertOne({ tokenHash: 'secret' });
    const into = folder();
    const manifest = await backup(mongoose.connection, into);
    expect(manifest.collections.find((c) => c.name === 'products')?.documents).toBe(await ProductModel.countDocuments());
    expect(await readdir(into)).not.toContain('sessions.bson.gz');
    await verifyBackup(into);

    const target = await other('launch-restored');
    try {
      await restore(target, into);
      expect(await contents(target)).toEqual(await contents(mongoose.connection));
      const keys = async (c: mongoose.Connection) => (await c.db!.collection('products').indexes()).map((i) => [JSON.stringify(i.key), Boolean(i.unique)]).sort();
      expect(await keys(target)).toEqual(await keys(mongoose.connection));
      await expect(restore(target, into)).rejects.toThrow('not empty');
    } finally {
      await target.dropDatabase();
      await target.close();
    }
  });

  it('is of one moment, also while orders come in', async () => {
    const { db } = mongoose.connection;
    await db!.collection('aa').insertOne({ n: 1 });
    await db!.collection('zz').insertOne({ n: 1 });
    let running = true;
    const writer = (async () => {
      while (running) {
        await mongoose.connection.transaction(async (session) => {
          await db!.collection('aa').insertOne({}, { session });
          await db!.collection('zz').insertOne({}, { session });
        });
      }
    })();
    const manifest = await backup(mongoose.connection, folder());
    running = false;
    await writer;
    const count = (name: string) => manifest.collections.find((c) => c.name === name)?.documents;
    expect(count('aa')).toBe(count('zz'));
  });

  it('notices damage and writes nothing then', async () => {
    await seedCatalogue('test');
    const into = folder();
    await backup(mongoose.connection, into);
    const file = path.join(into, 'products.bson.gz');
    const bytes = readFileSync(file);
    const target = await other('launch-damaged');
    try {
      for (const damaged of [bytes.subarray(0, bytes.length - 20), Buffer.concat([bytes.subarray(0, 40), Buffer.from([1, 2, 3]), bytes.subarray(43)]), Buffer.alloc(0)]) {
        writeFileSync(file, damaged);
        await expect(restore(target, into)).rejects.toThrow('damaged');
      }
      rmSync(file);
      await expect(verifyBackup(into)).rejects.toThrow('products is missing');
      expect(await target.db!.listCollections().toArray()).toEqual([]);
    } finally {
      await target.dropDatabase();
      await target.close();
    }
  });

  it('never replaces a backup', async () => {
    const into = folder();
    await mkdir(into);
    writeFileSync(path.join(into, 'mine'), 'x');
    await expect(backup(mongoose.connection, into)).rejects.toThrow();
    expect(await readdir(into)).toEqual(['mine']);
  });

  it('restores only into the database that was named', () => {
    const uri = 'mongodb+srv://user:hunter2@db.example/new';
    expect(checkRestoreTarget(uri, ['f', '--database=new'])).toEqual({ folder: 'f' });
    for (const args of [['f'], ['f', '--database='], ['f', '--database=old'], ['--database=new']]) {
      expect(() => checkRestoreTarget(uri, args)).toThrow();
      try {
        checkRestoreTarget(uri, args);
      } catch (err) {
        expect(String(err)).not.toContain('hunter2');
      }
    }
    expect(() => checkRestoreTarget('mongodb://localhost/', ['f', '--database=test'])).toThrow('does not name');
  });
});

describe('indexes', () => {
  it('says what is missing', async () => {
    await ensureIndexes();
    expect(await missingIndexes()).toEqual([]);
    await ProductModel.collection.dropIndex('sku_1');
    expect(await missingIndexes()).toEqual(['products']);
    await ensureIndexes();
    expect(await missingIndexes()).toEqual([]);
  });
});

describe('preflight (AC2)', () => {
  const SECRETS = {
    FIREBASE_API_KEY: 'zz-firebase-key', SMTP_URL: 'smtps://zz-user:zz-smtp@mail.zz-host.in', RAZORPAY_KEY_SECRET: 'zz-razorpay',
    RAZORPAY_WEBHOOK_SECRET: 'zz-webhook', CLOUDINARY_URL: 'cloudinary://zz-cloud-key:zz-cloud-secret@zz-cloud',
  };
  const complete = () => ({
    PUBLIC_URL: 'https://shop.zz-store.in', STORE_NAME: 'Test Store', STORE_CURRENCY: 'INR', MONGODB_URI: uriOf('launch'), TRUST_PROXY: '1',
    FIREBASE_PROJECT_ID: 'zz-project', FIREBASE_AUTH_DOMAIN: 'zz.firebaseapp.com', FIREBASE_APP_ID: 'zz-app', EMAIL_FROM: 'a@zz-store.in',
    // Not a live key: only its beginning is looked at.
    RAZORPAY_KEY_ID: ['rzp', 'live', 'zzz'].join('_'), ...SECRETS,
  });
  const answer = (status: number) => vi.fn<typeof fetch>(() => Promise.resolve(new Response('zz-answer', { status })));
  /** It connects by itself, as its own process does. */
  const run = async (env: Record<string, string | undefined>, options: Parameters<typeof preflight>[1] = {}) => {
    await mongoose.disconnect();
    const checks = await preflight(env, { builds, fetch: answer(200), verifySmtp: () => Promise.resolve(true), ...options });
    await mongoose.connect(uriOf('launch'), { autoIndex: false, autoCreate: false });
    return checks;
  };
  const failed = (checks: Awaited<ReturnType<typeof run>>) => checks.filter((c) => c.state === 'fail').map((c) => c.name);

  beforeEach(async () => {
    await ensureIndexes();
    await createFirstAdmin({ ADMIN_NAME: 'O', ADMIN_EMAIL: 'o@example.com', ADMIN_PASSWORD: 'a-long-password-1' });
  });

  it('passes when everything is there, and prints no value', async () => {
    const checks = await run(complete());
    expect(failed(checks)).toEqual([]);
    const text = JSON.stringify(checks);
    expect(text).not.toContain('zz-');
    expect(text).not.toContain('mongodb://');
  });

  it.each([
    [['MONGODB_URI'], 'MONGODB_URI'], [['PUBLIC_URL'], 'PUBLIC_URL'], [['STORE_NAME'], 'STORE_NAME'], [['STORE_CURRENCY'], 'STORE_CURRENCY'],
    [['FIREBASE_API_KEY'], 'FIREBASE_API_KEY'], [['SMTP_URL'], 'SMTP_URL'], [['RAZORPAY_WEBHOOK_SECRET'], 'RAZORPAY_WEBHOOK_SECRET'],
    [['FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_APP_ID'], 'FIREBASE_PROJECT_ID'],
    [['SMTP_URL', 'EMAIL_FROM'], 'SMTP_URL'],
    [['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'], 'RAZORPAY_KEY_ID'],
    [['CLOUDINARY_URL'], 'CLOUDINARY_URL'],
  ])('fails without %j', async (names, said) => {
    const checks = await run({ ...complete(), ...Object.fromEntries(names.map((name) => [name, ''])) });
    const failures = checks.filter((c) => c.state === 'fail');
    expect(failures.length).toBeGreaterThan(0);
    expect(JSON.stringify(failures)).toContain(said);
    expect(JSON.stringify(checks)).not.toContain('zz-');
  });

  it.each(['OTP_PROVIDER', 'EMAIL_PROVIDER', 'PAYMENT_PROVIDER', 'STORAGE_PROVIDER', 'LOCATION_PROVIDER'])('fails with %s=mock', async (name) => {
    const checks = await run({ ...complete(), [name]: 'mock' });
    expect(failed(checks)).toContain('Configuration');
    expect(JSON.stringify(checks)).toContain(`${name}=mock`);
  });

  it.each([['OTP_PROVIDER', 'Customer sign-in'], ['EMAIL_PROVIDER', 'Email'], ['PAYMENT_PROVIDER', 'Payments'], ['STORAGE_PROVIDER', 'Image storage']])(
    'fails with %s=none', async (name, said) => {
      expect(failed(await run({ ...complete(), [name]: 'none' }))).toEqual([said]);
    });

  it.each(['http://shop.zz-store.in', 'https://localhost', 'https://store.example', 'https://shop.example.com', 'https://shop.zz-store.in/store'])('refuses the address %s', async (url) => {
    expect(failed(await run({ ...complete(), PUBLIC_URL: url }))).toEqual(['PUBLIC_URL']);
  });

  it('fails when a service refuses the keys or does not answer', async () => {
    const services = ['Customer sign-in (Firebase)', 'Payments (Razorpay)', 'Image storage (Cloudinary)'];
    for (const status of [400, 401, 403, 500]) expect(failed(await run(complete(), { fetch: answer(status) }))).toEqual(services);
    expect(failed(await run(complete(), { fetch: () => Promise.reject(new Error('zz-key')) }))).toEqual(services);
    const checks = await run(complete(), { verifySmtp: () => Promise.reject(new Error('zz-smtp')) });
    expect(failed(checks)).toEqual(['Email (SMTP)']);
    expect(JSON.stringify(checks)).not.toContain('zz-');
  });

  it('fails with a test key unless it is a trial', async () => {
    const env = { ...complete(), RAZORPAY_KEY_ID: 'rzp_test_zzz' };
    expect(failed(await run(env))).toEqual(['Payments']);
    expect(failed(await run(env, { testPayments: true }))).toEqual([]);
  });

  it('fails without a build, an administrator, an index or a database', async () => {
    expect(failed(await run(complete(), { builds: { ...builds, admin: path.join(root, 'none') } }))).toEqual(['Build']);
    await mongoose.connection.db!.collection('admins').deleteMany({});
    await ProductModel.collection.dropIndex('sku_1');
    expect(failed(await run(complete()))).toEqual(['Indexes', 'Administrator']);
    expect(failed(await run({ ...complete(), MONGODB_URI: 'mongodb://127.0.0.1:9/zz-none' }))).toEqual(['Database']);
  });
});

describe('several servers (AC5)', () => {
  it('send each email once', async () => {
    const orders = Array.from({ length: 60 }, (_, i) => ({
      _id: new mongoose.Types.ObjectId(), number: `N-${i}`, currency: 'INR', lines: [], summary: { total: 100 }, contact: { email: 'a@example.com' },
      tracking: '', paymentStatus: 'paid', gatewayOrder: `g-${i}`,
    }));
    await OrderModel.collection.insertMany(orders);
    await OrderEmailModel.collection.insertMany(
      orders.map(({ _id }) => ({ _id: `${_id.toHexString()}:placed`, order: _id, kind: 'placed', state: 'waiting', attempts: 0, nextAt: new Date(0) })) as never,
    );
    const script = fileURLToPath(new URL('./processes/jobs.ts', import.meta.url));
    const servers = [1, 2, 3].map(() => {
      const child = spawn(process.execPath, ['--import', 'tsx', script], { env: { ...process.env, TEST_JOBS_URI: uriOf('launch') }, stdio: ['pipe', 'pipe', 'inherit'] });
      const output = { text: '' };
      child.stdout.on('data', (chunk: Buffer) => (output.text += chunk.toString()));
      return { child, output };
    });
    // All begin together.
    await expect.poll(() => servers.every((s) => s.output.text.includes('READY')), { timeout: 40_000 }).toBe(true);
    const ends = servers.map(({ child }) => once(child, 'close'));
    for (const { child } of servers) child.stdin.write('go');
    await Promise.all(ends);
    const sent = servers.map((s) => [...s.output.text.matchAll(/SENT .*\((.*)\)/g)].map((m) => m[1]));
    expect(sent.flat().sort()).toEqual(orders.map((o) => o.number).sort());
    // More than one took part.
    expect(sent.filter((s) => s.length > 0).length).toBeGreaterThan(1);
    expect(await OrderEmailModel.countDocuments({ state: 'done' })).toBe(60);
  });
});
