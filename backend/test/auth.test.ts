import type { Express, Router } from 'express';
import { generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import { AdminModel, createFirstAdmin } from '../src/modules/admins/admin.js';
import { adminRoutes } from '../src/modules/admins/admin.routes.js';
import { hashPassword } from '../src/modules/admins/password.js';
import { ResetModel } from '../src/modules/admins/password-reset.js';
import { SessionModel } from '../src/modules/auth/session.js';
import { AddressModel } from '../src/modules/customers/address.js';
import { CustomerModel } from '../src/modules/customers/customer.model.js';
import { onCustomerDeletion } from '../src/modules/customers/customer.service.js';
import { OtpModel } from '../src/modules/customers/otp.js';
import { imageType, PhotoModel } from '../src/modules/customers/photo.js';
import type { Email } from '../src/modules/email/mailer.js';
import { operationsRoutes } from '../src/modules/operations/operations.routes.js';
import { adminOrderRoutes } from '../src/modules/orders/order.routes.js';
import { noGateway } from '../src/modules/payments/gateway.js';
import { firebasePhoneProof, type PhoneProof } from '../src/modules/phone/phone.js';
import { RateModel } from '../src/modules/rate-limit/rate-limit.js';
import { adminCatalogueRoutes } from '../src/modules/catalogue/admin-catalogue.routes.js';
import { adminContentRoutes } from '../src/modules/content/admin-content.routes.js';
import { mediaUploadRoutes } from '../src/modules/media/media.routes.js';
import { createUnavailableStorage } from '../src/modules/media/storage.js';
import { adminNewsletterRoutes } from '../src/modules/newsletter/newsletter.routes.js';
import { adminReviewRoutes } from '../src/modules/reviews/review.routes.js';
import { adminSupportRoutes } from '../src/modules/support/ticket.routes.js';
import { loadConfig } from '../src/config/config.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('auth');

const sent = new Map<string, string>();
const emails: Email[] = [];
const phoneProof: PhoneProof = {
  kind: 'code',
  send: (phone, code) => {
    sent.set(phone, code);
    return Promise.resolve();
  },
};
const mailer = {
  available: true,
  send: (email: Email) => {
    emails.push(email);
    return Promise.resolve();
  },
};
const build = (env: Record<string, string> = {}, overrides = {}) =>
  testApp({ RATE_LIMIT_MAX: '100000', ...env }, { phoneProof, mailer, ...overrides });
const app = build();

beforeEach(() => {
  sent.clear();
  emails.length = 0;
  vi.useRealTimers();
});

/** Moves only the clock: timers of the database driver keep running. */
const later = (ms: number) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ms });

const A = '+919876543210';
const B = '+919876543211';

const askCode = (phone: string, to: Express = app) => request(to).post('/api/v1/auth/otp/request').send({ phone });
const enter = (phone: string, code: string, to: Express = app) =>
  request(to).post('/api/v1/auth/otp/verify').send({ phone, code });
const cookieOf = (res: request.Response) => {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.[0]?.split(';')[0] ?? '';
};
const errorCode = (res: request.Response) => (res.body as { error?: { code?: string } }).error?.code;
const wrongFor = (code: string | undefined) => (code === '111111' ? '222222' : '111111');

interface Client {
  cookie: string;
  csrf: string;
}

function as({ cookie, csrf }: Client, to: Express = app) {
  const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string) =>
    request(to)[method](`/api/v1${path}`).set('Cookie', cookie).set('X-CSRF-Token', csrf);
  return { get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), del: call('delete') };
}

async function signIn(phone: string): Promise<Client> {
  await askCode(phone).expect(202);
  const res = await enter(phone, sent.get(phone) ?? '').expect(200);
  return { cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken };
}

const address = (extra = {}) => ({
  recipient: 'Asha', phone: '98765 43210', address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001', ...extra,
});
interface AddressBody {
  id: string;
  isDefault: boolean;
  city: string;
}
const addresses = async (client: Client) =>
  ((await as(client).get('/account/addresses').expect(200)).body as { items: AddressBody[] }).items;
const add = async (client: Client, extra = {}) =>
  (await as(client).post('/account/addresses').send(address(extra)).expect(201)).body as AddressBody;

describe('one-time codes (AC1)', () => {
  it('signs in once with a code, stored only as a hash', async () => {
    await askCode(A).expect(202);
    const code = sent.get(A) ?? '';
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(await OtpModel.find().lean())).not.toContain(code);
    const res = await enter(A, code).expect(200);
    expect(res.body).toMatchObject({ customer: { phone: A, name: '' } });
    expect(errorCode(await enter(A, code).expect(400))).toBe('OTP_INVALID');
  });

  it('accepts one of many simultaneous uses', async () => {
    await askCode(A);
    const code = sent.get(A) ?? '';
    const results = await Promise.all([1, 2, 3, 4].map(() => enter(A, code)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('expires', async () => {
    await askCode(A);
    later(10 * 60_000 + 1000);
    expect(errorCode(await enter(A, sent.get(A) ?? ''))).toBe('OTP_INVALID');
  });

  it('allows five attempts, also when they are simultaneous', async () => {
    await askCode(A);
    const code = sent.get(A) ?? '';
    await Promise.all([1, 2, 3, 4, 5].map(() => enter(A, wrongFor(code)).expect(400)));
    expect(errorCode(await enter(A, code))).toBe('OTP_INVALID');
  });

  it('replaces the code when resent, not before 60 seconds', async () => {
    await askCode(A);
    const first = sent.get(A) ?? '';
    expect(errorCode(await askCode(A).expect(429))).toBe('OTP_TOO_SOON');
    later(61_000);
    await askCode(A).expect(202);
    if (sent.get(A) !== first) await enter(A, first).expect(400);
    await enter(A, sent.get(A) ?? '').expect(200);
  });

  it('limits codes per phone', async () => {
    for (let n = 0; n < 5; n++) {
      await askCode(A).expect(202);
      later(61_000);
    }
    expect(errorCode(await askCode(A).expect(429))).toBe('RATE_LIMITED');
    await askCode(B).expect(202);
    later(61 * 60_000);
    await askCode(A).expect(202);
  });

  it('limits codes per address, whatever X-Forwarded-For says', async () => {
    const ask = (n: number) =>
      request(app)
        .post('/api/v1/auth/otp/request')
        .set('X-Forwarded-For', `10.0.0.${n}`)
        .send({ phone: `98000000${String(n).padStart(2, '0')}` });
    for (let n = 0; n < 20; n++) await ask(n).expect(202);
    await ask(21).expect(429);
  });

  it('counts per forwarded address behind a trusted proxy only', async () => {
    const trusting = build({ TRUST_PROXY: '1' });
    const ask = (n: number, ip: string) =>
      request(trusting)
        .post('/api/v1/auth/otp/request')
        .set('X-Forwarded-For', ip)
        .send({ phone: `98000000${String(n).padStart(2, '0')}` });
    for (let n = 0; n < 20; n++) await ask(n, '10.0.0.1');
    await ask(21, '10.0.0.1').expect(429);
    // The client can add addresses on the left; the proxy's own entry is the last.
    await ask(22, '10.0.0.9, 10.0.0.1').expect(429);
    await ask(23, '10.0.0.2').expect(202);
  });

  it('limits attempts per phone over several codes', async () => {
    for (let n = 0; n < 5; n++) {
      await askCode(A).expect(202);
      for (let i = 0; i < 5; i++) await enter(A, wrongFor(sent.get(A))).expect(400);
      later(61_000);
    }
    expect((await enter(A, '000000')).status).toBe(429);
  });

  it('stores no phone number or address in the counters', async () => {
    await askCode(A);
    expect(JSON.stringify(await RateModel.find().lean())).not.toMatch(/98765|127\.0|::/);
  });

  it.each(['', '12345', '1234567890', '+14155550100', '98765432101', { $ne: '' }, null, 'abcdefghij'])(
    'rejects the number %j',
    async (phone) => {
      await request(app).post('/api/v1/auth/otp/request').send({ phone }).expect(400);
    },
  );

  it.each(['+919876543210', '919876543210', '09876543210', '98765 43210', '98765-43210'])('reads %s', async (phone) => {
    await askCode(phone).expect(202);
    expect([...sent.keys()]).toEqual([A]);
  });

  it.each(['12345', 'abcdef', { $gt: '' }, 123456])('rejects the code %j', async (code) => {
    await request(app).post('/api/v1/auth/otp/verify').send({ phone: A, code }).expect(400);
  });

  it('keeps codes and tokens out of the request log', async () => {
    const lines: string[] = [];
    const logged = build({}, { logger: createLogger('trace', { write: (line: string) => void lines.push(line) }) });
    await askCode(A, logged);
    const code = sent.get(A) ?? '';
    const res = await enter(A, code, logged).expect(200);
    const all = lines.join('');
    expect(all).toContain('/otp/verify');
    expect(all).not.toContain(code);
    expect(all).not.toContain(cookieOf(res).split('=')[1]);
  });
});

describe('without a provider', () => {
  it('says that sign-in is unavailable', async () => {
    const off = build({ OTP_PROVIDER: 'none' }, { phoneProof: undefined });
    const config = await request(off).get('/api/v1/config/public');
    expect(config.body).toMatchObject({ signIn: { provider: 'none' } });
    expect(errorCode(await askCode(A, off).expect(503))).toBe('SIGN_IN_UNAVAILABLE');
    await enter(A, '123456', off).expect(503);
    await request(off).post('/api/v1/auth/firebase').send({ idToken: 'x' }).expect(503);
  });
});

describe('Firebase tokens', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const proof = firebasePhoneProof('my-project', () => Promise.resolve(publicKey));
  const firebaseApp = build({}, { phoneProof: proof });
  const now = () => Math.floor(Date.now() / 1000);

  let subject = 0;
  const token = (claims: Record<string, unknown> = {}, key = privateKey) => {
    subject += 1;
    return new SignJWT({
      iss: 'https://securetoken.google.com/my-project', aud: 'my-project', sub: `u${subject}`, iat: now(), exp: now() + 3600,
      auth_time: now(), phone_number: A, firebase: { sign_in_provider: 'phone' }, ...claims,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .sign(key);
  };
  const use = (idToken: unknown) => request(firebaseApp).post('/api/v1/auth/firebase').send({ idToken });

  it('signs in once per Firebase sign-in', async () => {
    const jwt = await token({ sub: 'same', auth_time: now() });
    expect((await use(jwt).expect(200)).body).toMatchObject({ customer: { phone: A } });
    expect(errorCode(await use(jwt).expect(401))).toBe('PHONE_NOT_VERIFIED');
  });

  it.each([
    ['another project', { aud: 'other' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['an expired token', { exp: 1000 }],
    ['an old sign-in', { auth_time: 1000 }],
    ['a future sign-in', { auth_time: 9_999_999_999 }],
    ['another provider', { firebase: { sign_in_provider: 'password' } }],
    ['no phone', { phone_number: undefined }],
  ])('refuses %s', async (_name, claims) => {
    await use(await token(claims)).expect(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('refuses a foreign signature, an unsigned token and nonsense', async () => {
    await use(await token({}, other.privateKey)).expect(401);
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const claims = { aud: 'my-project', iss: 'https://securetoken.google.com/my-project', phone_number: A, exp: now() + 99, iat: now() };
    await use(`${part({ alg: 'none' })}.${part(claims)}.`).expect(401);
    await use('nonsense').expect(401);
    await use({ a: 1 }).expect(400);
  });

  it('refuses numbers outside India', async () => {
    expect(errorCode(await use(await token({ phone_number: '+14155550100' })).expect(400))).toBe('PHONE_NOT_SUPPORTED');
  });

  it('says unavailable when the keys cannot be fetched', async () => {
    const broken = firebasePhoneProof('my-project', () => Promise.reject(new Error('offline')));
    const res = await request(build({}, { phoneProof: broken })).post('/api/v1/auth/firebase').send({ idToken: await token() });
    expect(res.status).toBe(503);
  });

  it('deletes the account only with the same number', async () => {
    const res = await use(await token());
    const me = as({ cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken }, firebaseApp);
    await me.del('/account').send({ idToken: await token({ phone_number: B }) }).expect(403);
    expect(await CustomerModel.countDocuments()).toBe(1);
    await me.del('/account').send({ idToken: await token() }).expect(204);
    expect(await CustomerModel.countDocuments()).toBe(0);
  });

  it('opens the content security policy only when it is used', async () => {
    const env = { FIREBASE_PROJECT_ID: 'my-project', FIREBASE_API_KEY: 'k', FIREBASE_AUTH_DOMAIN: 'x.example', FIREBASE_APP_ID: 'a' };
    const csp = async (to: Express) => String((await request(to).get('/api/v1/health/live')).headers['content-security-policy']);
    expect(await csp(build())).not.toContain('google');
    expect(await csp(build(env))).toContain('https://www.google.com/recaptcha/');
    expect(await csp(build(env))).not.toContain('unsafe');
  });
});

describe('sessions', () => {
  it('sets a protected cookie and stores a hash', async () => {
    const live = build({ PUBLIC_URL: 'https://store.example' });
    await askCode(A, live);
    const res = await enter(A, sent.get(A) ?? '', live).expect(200);
    const header = String(res.headers['set-cookie']);
    expect(header).toMatch(/^__Host-session=[\w-]{43}; Path=\/; Expires=.*HttpOnly; Secure; SameSite=Lax/);
    const token = cookieOf(res).split('=')[1] ?? '';
    expect(JSON.stringify(await SessionModel.find().lean())).not.toContain(token);
    expect(JSON.stringify(res.body)).not.toContain(token);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rotates, accepts requests on their way, then treats the old token as stolen', async () => {
    const client = await signIn(A);
    later(16 * 60_000);
    const res = await as(client).get('/auth/session').expect(200);
    const rotated = { ...client, cookie: cookieOf(res) };
    expect(rotated.cookie).not.toBe(client.cookie);
    await as(client).get('/account/addresses').expect(200);
    await as(rotated).get('/account/addresses').expect(200);
    later(61_000);
    await as(client).get('/account/addresses').expect(401);
    // Reuse ends the session for both holders.
    await as(rotated).get('/account/addresses').expect(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('rotates once for simultaneous requests and refuses none of them', async () => {
    const client = await signIn(A);
    later(16 * 60_000);
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => as(client).get('/account/addresses')));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(results.filter((r) => cookieOf(r) !== '')).toHaveLength(1);
  });

  it('ends when unused for 30 days', async () => {
    const client = await signIn(A);
    later(31 * 24 * 3_600_000);
    await as(client).get('/account/addresses').expect(401);
  });

  it('signs out here or everywhere', async () => {
    const one = await signIn(A);
    later(61_000);
    const two = await signIn(A);
    await as(one).post('/auth/sign-out').expect(204);
    await as(one).get('/account/addresses').expect(401);
    await as(two).get('/account/addresses').expect(200);
    later(61_000);
    const three = await signIn(A);
    await as(three).post('/auth/sign-out-everywhere').expect(204);
    await as(two).get('/account/addresses').expect(401);
  });

  it('gets a new session at sign-in, whatever cookie came along', async () => {
    const before = await signIn(A);
    later(61_000);
    await askCode(A);
    const res = await enter(A, sent.get(A) ?? '').set('Cookie', before.cookie).expect(200);
    expect(cookieOf(res)).not.toBe(before.cookie);
    await as(before).get('/account/addresses').expect(401);
  });

  it.each(['session=', 'session=x', `session=${'a'.repeat(43)}`, 'session[$ne]=x'])('treats %s as signed out', async (cookie) => {
    expect((await request(app).get('/api/v1/auth/session').set('Cookie', cookie)).body).toEqual({ customer: null, csrfToken: null });
  });
});

describe('CSRF', () => {
  it('refuses changes without the right token', async () => {
    const client = await signIn(A);
    const other = await signIn(B);
    for (const csrf of ['', 'wrong', other.csrf]) {
      expect(errorCode(await as({ ...client, csrf }).post('/account/addresses').send(address()).expect(403))).toBe('CSRF_REFUSED');
      await as({ ...client, csrf }).put('/account/profile').send({ name: 'x' }).expect(403);
      await as({ ...client, csrf }).post('/auth/sign-out').expect(403);
    }
    expect(await AddressModel.countDocuments()).toBe(0);
  });

  it('refuses requests from other sites, also sign-in', async () => {
    const client = await signIn(A);
    for (const [name, value] of [['Origin', 'https://evil.example'], ['Origin', 'null'], ['Sec-Fetch-Site', 'cross-site']] as const) {
      await as(client).post('/account/addresses').set(name, value).send(address()).expect(403);
      expect(errorCode(await askCode(B).set(name, value).expect(403))).toBe('CROSS_SITE_REQUEST');
    }
    await askCode(B).set('Origin', 'http://localhost:5173').expect(202);
  });
});

describe('customers and their data (AC2)', () => {
  it('cannot read or change each other\'s addresses', async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const ofA = await add(a, { city: 'A-town' });
    const ofB = await add(b, { city: 'B-town' });
    for (const [me, theirs] of [[a, ofB], [b, ofA]] as const) {
      expect((await addresses(me)).map((x) => x.id)).not.toContain(theirs.id);
      await as(me).put(`/account/addresses/${theirs.id}`).send(address({ city: 'Taken' })).expect(404);
      await as(me).del(`/account/addresses/${theirs.id}`).expect(404);
      await as(me).post('/account/addresses').send(address({ customer: 'x', _id: theirs.id })).expect(201);
    }
    expect((await AddressModel.find().lean()).map((x) => x.city).sort()).toEqual(['A-town', 'B-town', 'Hyderabad', 'Hyderabad']);
    expect((await addresses(a)).find((x) => x.isDefault)?.id).toBe(ofA.id);
  });

  it('needs a session for everything', async () => {
    for (const [method, path] of [
      ['get', '/account/addresses'], ['post', '/account/addresses'], ['put', '/account/profile'], ['get', '/account/photo'],
      ['put', '/account/photo'], ['delete', '/account'], ['post', '/account/deletion/otp'], ['get', '/account/nothing'],
    ] as const) {
      await request(app)[method](`/api/v1${path}`).expect(401);
    }
  });

  it('edits the profile but never the phone or the block', async () => {
    const me = await signIn(A);
    const input = { name: ' Asha ', email: 'Asha@Example.com', age: 30, gender: 'female', phone: B, blocked: true, _id: 'x' };
    const res = await as(me).put('/account/profile').send(input).expect(200);
    expect(res.body).toEqual({
      customer: { phone: A, name: 'Asha', email: 'asha@example.com', age: 30, gender: 'female', hasPhoto: false },
    });
    expect(await CustomerModel.findOne({ phone: A }).lean()).toMatchObject({ blocked: false });
  });

  it.each([
    {}, { name: ' ' }, { name: 'a\0' }, { name: { $ne: 1 } }, { name: 'x', email: 'nope' }, { name: 'x', age: 3 },
    { name: 'x', age: 30.5 }, { name: 'x', age: '30' }, { name: 'x', gender: 'y' },
  ])('rejects the profile %j', async (input) => {
    await as(await signIn(A)).put('/account/profile').send(input).expect(400);
  });

  it('creates one customer for simultaneous first sign-ins', async () => {
    await Promise.all([1, 2, 3].map(() => CustomerModel.findOneAndUpdate({ phone: A }, { $setOnInsert: { phone: A } }, { upsert: true }).catch(() => null)));
    await signIn(A);
    expect(await CustomerModel.countDocuments()).toBe(1);
  });
});

describe('addresses', () => {
  it('always has one default', async () => {
    const me = await signIn(A);
    const first = await add(me);
    const second = await add(me);
    expect([first.isDefault, second.isDefault]).toEqual([true, false]);
    await as(me).put(`/account/addresses/${second.id}`).send(address({ isDefault: true })).expect(200);
    await as(me).put(`/account/addresses/${second.id}`).send(address({ isDefault: false })).expect(200);
    expect((await addresses(me)).map((x) => [x.id, x.isDefault])).toEqual([[second.id, true], [first.id, false]]);
    await as(me).del(`/account/addresses/${second.id}`).expect(204);
    expect((await addresses(me)).map((x) => x.isDefault)).toEqual([true]);
    await as(me).del(`/account/addresses/${first.id}`).expect(204);
    expect(await addresses(me)).toEqual([]);
  });

  it('keeps one default under concurrency', async () => {
    const me = await signIn(A);
    await Promise.all([1, 2, 3, 4].map(() => add(me, { isDefault: true })));
    const list = await addresses(me);
    expect(list).toHaveLength(4);
    expect(list.filter((x) => x.isDefault)).toHaveLength(1);
  });

  it('keeps at most 20', async () => {
    const me = await signIn(A);
    for (let n = 0; n < 20; n++) await add(me);
    expect(errorCode(await as(me).post('/account/addresses').send(address()).expect(409))).toBe('TOO_MANY_ADDRESSES');
  });

  it.each([
    { recipient: '' }, { phone: '123' }, { address: ' ' }, { city: 'a\0' }, { state: 'Nowhere' }, { pin: '012345' },
    { pin: '12345' }, { label: 'x'.repeat(31) }, { isDefault: 'yes' },
  ])('rejects %j', async (extra) => {
    await as(await signIn(A)).post('/account/addresses').send(address(extra)).expect(400);
  });

  it.each(['x', '0'.repeat(24), '%00'])('answers 404 for the id %s', async (id) => {
    await as(await signIn(A)).del(`/account/addresses/${id}`).expect(404);
  });
});

describe('photo', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
  const put = (me: Client, body: Buffer, type = 'image/jpeg') => as(me).put('/account/photo').type(type).send(body);

  it('is stored privately, and replaced or removed', async () => {
    const me = await signIn(A);
    const other = await signIn(B);
    await put(me, jpeg).expect(204);
    const res = await as(me).get('/account/photo').expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(res.body as Buffer, jpeg)).toBe(0);
    await as(other).get('/account/photo').expect(404);
    await as(me).del('/account/photo').expect(204);
    await as(me).get('/account/photo').expect(404);
  });

  it.each([
    ['a script', Buffer.from('<script>alert(1)</script>          ')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['a GIF', Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(50)])],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s named as a picture', async (_name, body) => {
    await put(await signIn(A), body).expect(400);
    expect(await PhotoModel.countDocuments()).toBe(0);
  });

  it('refuses other types and large files', async () => {
    const me = await signIn(A);
    await put(me, jpeg, 'text/html').expect(400);
    await put(me, Buffer.concat([jpeg, Buffer.alloc(400 * 1024)])).expect(204);
    await put(me, Buffer.concat([jpeg, Buffer.alloc(513 * 1024)])).expect(413);
  });

  it('needs the CSRF token', async () => {
    await put({ ...(await signIn(A)), csrf: '' }, jpeg).expect(403);
  });

  it('knows the three formats', () => {
    const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc(30)]);
    expect(imageType(pad(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))).toBe('image/png');
    expect(imageType(pad(Buffer.from('RIFF....WEBPVP8 ')))).toBe('image/webp');
    expect(imageType(pad(Buffer.from('RIFF....WAVE')))).toBeNull();
  });
});

describe('account deletion', () => {
  it('needs a fresh code, then removes everything personal', async () => {
    const me = await signIn(A);
    const other = await signIn(B);
    await add(me);
    await add(other);
    await as(me).put('/account/photo').type('image/png').send(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)])).expect(204);
    const step = vi.fn(() => Promise.resolve());
    const undo = onCustomerDeletion(step);
    await as(me).del('/account').send({ code: '000000' }).expect(400);
    await as(me).post('/account/deletion/otp').expect(202);
    await as(me).del('/account').send({ code: sent.get(A) }).expect(204);
    undo();
    expect(step).toHaveBeenCalledOnce();
    await as(me).get('/account/addresses').expect(401);
    expect(await CustomerModel.find({}, 'phone').lean()).toMatchObject([{ phone: B }]);
    expect(await AddressModel.countDocuments()).toBe(1);
    expect(await PhotoModel.countDocuments()).toBe(0);
    expect(await SessionModel.countDocuments()).toBe(1);
  });

  it('does not accept a sign-in code', async () => {
    const me = await signIn(A);
    later(61_000);
    await askCode(A).expect(202);
    await as(me).del('/account').send({ code: sent.get(A) }).expect(400);
  });

  it('changes nothing when a step fails', async () => {
    const me = await signIn(A);
    await add(me);
    const undo = onCustomerDeletion(() => Promise.reject(new Error('orders are busy')));
    await as(me).post('/account/deletion/otp').expect(202);
    await as(me).del('/account').send({ code: sent.get(A) }).expect(500);
    undo();
    expect(await addresses(me)).toHaveLength(1);
  });
});

const PASSWORD = 'correct horse battery';
const adminSignIn = (email = 'owner@example.com', password = PASSWORD, to: Express = app) =>
  request(to).post('/api/v1/admin/auth/sign-in').send({ email, password });
const owner = () => createFirstAdmin({ ADMIN_NAME: 'Owner', ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: PASSWORD });
async function admin(email?: string): Promise<Client> {
  const res = await adminSignIn(email).expect(200);
  return { cookie: cookieOf(res), csrf: (res.body as { csrfToken: string }).csrfToken };
}
const staff = async () =>
  AdminModel.create({ name: 'Staff', email: 'staff@example.com', role: 'staff', passwordHash: await hashPassword(PASSWORD) });

/** Every route of the admin API, read from the router itself. */
function adminEndpoints() {
  const config = loadConfig({ NODE_ENV: 'test' });
  const storage = createUnavailableStorage();
  const routers: [string, Router][] = [
    ['', adminRoutes(config, mailer)], ['', operationsRoutes(config, mailer)], ['', adminOrderRoutes(config, noGateway)],
    ['', adminCatalogueRoutes(storage)], ['/content', adminContentRoutes(storage)], ['/reviews', adminReviewRoutes()],
    ['/support', adminSupportRoutes()], ['/newsletter', adminNewsletterRoutes()], ['/media', mediaUploadRoutes(config, storage)],
  ];
  return routers.flatMap(([prefix, router]) =>
    router.stack.flatMap((layer) => {
      const { route } = layer as unknown as { route?: { path: string; methods: Record<string, boolean> } };
      return route ? Object.keys(route.methods).map((method) => [method, `${prefix}${route.path}`] as const) : [];
    }),
  );
}

const PUBLIC_ADMIN = ['/auth/session', '/auth/sign-in', '/auth/password-reset/request', '/auth/password-reset/confirm'];

describe('customers on the admin API (AC3)', () => {
  it('are refused on every endpoint', async () => {
    await owner();
    const me = await signIn(A);
    const token = me.cookie.split('=')[1] ?? '';
    const endpoints = adminEndpoints().filter(([, path]) => !PUBLIC_ADMIN.includes(path));
    expect(endpoints.length).toBeGreaterThanOrEqual(55);
    // Also with the customer's token under the name of the admin cookie.
    for (const cookie of [me.cookie, `admin-session=${token}`, `${me.cookie}; admin-session=${token}`]) {
      for (const [method, path] of [...endpoints, ['get', '/'], ['get', '/orders'], ['post', '/products']] as const) {
        const url = `/admin${path.replace(/:\w+/g, '0'.repeat(24))}`;
        const res = await as({ ...me, cookie })[method === 'delete' ? 'del' : (method as 'get')](url);
        expect([url, res.status, errorCode(res)]).toEqual([url, 401, 'SIGNED_OUT']);
      }
      const session = await as({ ...me, cookie }).get('/admin/auth/session');
      expect(session.body).toEqual({ admin: null, csrfToken: null });
    }
  });

  it('and administrators are not customers', async () => {
    await owner();
    const me = await admin();
    await as({ ...me, cookie: `session=${me.cookie.split('=')[1]}` }).get('/account/addresses').expect(401);
  });
});

describe('admin sign-in', () => {
  beforeEach(owner);

  it('works with email and password', async () => {
    const live = build({ PUBLIC_URL: 'https://store.example' });
    const res = await adminSignIn('OWNER@example.com', PASSWORD, live).expect(200);
    expect(res.body).toMatchObject({ admin: { name: 'Owner', email: 'owner@example.com', role: 'super-admin' } });
    expect(String(res.headers['set-cookie'])).toMatch(/^__Secure-admin-session=.*Path=\/api\/v1\/admin; .*HttpOnly; Secure; SameSite=Strict/);
    expect(res.text).not.toMatch(/passwordHash|scrypt/);
  });

  it('answers alike for a wrong password, unknown email and inactive admin', async () => {
    const strip = (res: request.Response) => ({ status: res.status, code: errorCode(res) });
    const wrong = strip(await adminSignIn('owner@example.com', 'wrong'));
    expect(wrong).toEqual({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(strip(await adminSignIn('nobody@example.com', 'wrong'))).toEqual(wrong);
    await AdminModel.updateOne({}, { active: false });
    expect(strip(await adminSignIn())).toEqual(wrong);
  });

  it.each(['owner@example.com', 'nobody@example.com'])('locks %s after five attempts for 15 minutes', async (email) => {
    for (let n = 0; n < 5; n++) await adminSignIn(email, 'wrong').expect(401);
    expect(errorCode(await adminSignIn(email).expect(429))).toBe('LOCKED');
    later(16 * 60_000);
    await adminSignIn(email).expect(email === 'owner@example.com' ? 200 : 401);
  });

  it('cannot outrun the lock with simultaneous attempts', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => adminSignIn('owner@example.com', 'wrong')));
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
  });

  it('counts only failures in a row', async () => {
    for (let n = 0; n < 4; n++) await adminSignIn('owner@example.com', 'wrong');
    await adminSignIn().expect(200);
    await adminSignIn('owner@example.com', 'wrong').expect(401);
  });

  it('limits attempts per address over many emails', async () => {
    for (let n = 0; n < 30; n++) await adminSignIn('not an email').set('X-Forwarded-For', `10.1.1.${n}`).expect(400);
    expect(errorCode(await adminSignIn().expect(429))).toBe('RATE_LIMITED');
  });

  it('signs out, with CSRF protection', async () => {
    const me = await admin();
    await as({ ...me, csrf: 'x' }).post('/admin/auth/sign-out').expect(403);
    await as(me).post('/admin/auth/sign-out').expect(204);
    expect((await as(me).get('/admin/auth/session')).body).toMatchObject({ admin: null });
  });

  it('ends after 12 hours even when used', async () => {
    let me = await admin();
    for (let n = 0; n < 11; n++) {
      later(3_600_000);
      const res = await as(me).get('/admin/auth/session').expect(200);
      expect(res.body).toMatchObject({ admin: { name: 'Owner' } });
      me = { ...me, cookie: cookieOf(res) || me.cookie };
    }
    later(3_700_000);
    expect((await as(me).get('/admin/auth/session')).body).toMatchObject({ admin: null });
  });

  it('loses access at once when deactivated', async () => {
    const me = await admin();
    await AdminModel.updateOne({}, { active: false });
    await as(me).post('/admin/auth/sign-out').expect(401);
  });
});

describe('blocking (AC5)', () => {
  beforeEach(owner);
  const block = async (me: Client, id: string, blocked = true) =>
    as(me).put(`/admin/customers/${id}/blocked`).send({ blocked });

  it('ends access in mid-session and prevents signing in', async () => {
    const customer = await signIn(A);
    await as(customer).get('/account/addresses').expect(200);
    const id = String((await CustomerModel.findOne({ phone: A }))?._id);
    expect((await block(await admin(), id)).status).toBe(204);
    await as(customer).get('/account/addresses').expect(401);
    await as(customer).post('/account/addresses').send(address()).expect(401);
    later(61_000);
    await askCode(A).expect(202);
    expect(errorCode(await enter(A, sent.get(A) ?? '').expect(403))).toBe('ACCOUNT_BLOCKED');
    expect(await SessionModel.countDocuments({ kind: 'customer' })).toBe(0);
    await block(await admin(), id, false);
    later(61_000);
    await signIn(A);
  });

  it('works on every request, not only through ended sessions', async () => {
    const customer = await signIn(A);
    await CustomerModel.updateOne({ phone: A }, { blocked: true });
    await as(customer).get('/account/addresses').expect(401);
  });

  it('is for super-admins', async () => {
    await staff();
    const id = String((await CustomerModel.create({ phone: A }))._id);
    expect(errorCode(await block(await admin('staff@example.com'), id))).toBe('FORBIDDEN');
    expect((await block(await admin(), 'x')).status).toBe(404);
  });
});

describe('password reset', () => {
  beforeEach(owner);
  const ask = (email: string, to: Express = app) => request(to).post('/api/v1/admin/auth/password-reset/request').send({ email });
  const confirm = (token: string, password = 'a brand new password') =>
    request(app).post('/api/v1/admin/auth/password-reset/confirm').send({ token, password });
  const link = async (count = 1) => {
    await vi.waitFor(() => expect(emails).toHaveLength(count));
    return /#token=([\w-]{43})/.exec(emails.at(-1)?.text ?? '')?.[1] ?? '';
  };

  it('changes the password once, ends sessions and lifts the lock', async () => {
    const me = await admin();
    for (let n = 0; n < 6; n++) await adminSignIn('owner@example.com', 'wrong');
    await ask('owner@example.com').expect(202);
    const token = await link();
    expect(emails[0]?.text).toContain('/admin/reset-password#token=');
    expect(JSON.stringify(await ResetModel.find().lean())).not.toContain(token);
    const results = await Promise.all([confirm(token), confirm(token), confirm(token)]);
    expect(results.map((r) => r.status).sort()).toEqual([204, 400, 400]);
    expect((await as(me).get('/admin/auth/session')).body).toMatchObject({ admin: null });
    await adminSignIn().expect(401);
    await adminSignIn('owner@example.com', 'a brand new password').expect(200);
  });

  it('does not reveal whether the email exists', async () => {
    const known = await ask('owner@example.com').expect(202);
    const unknown = await ask('nobody@example.com').expect(202);
    expect(unknown.body).toEqual(known.body);
    await link();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(emails.map((e) => e.to)).toEqual(['owner@example.com']);
  });

  it('expires, and only the newest link works', async () => {
    await ask('owner@example.com');
    const first = await link();
    await ask('owner@example.com');
    const second = await link(2);
    await confirm(first).expect(400);
    later(31 * 60_000);
    await confirm(second).expect(400);
  });

  it('sends at most three an hour, silently', async () => {
    for (let n = 0; n < 5; n++) await ask('owner@example.com').expect(202);
    await link(3);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(emails).toHaveLength(3);
  });

  it('needs a real password and token', async () => {
    await ask('owner@example.com');
    const token = await link();
    await confirm(token, 'short').expect(400);
    await confirm('x').expect(400);
    await confirm('a'.repeat(43)).expect(400);
    await confirm(token).expect(204);
  });

  it('is refused for an inactive administrator', async () => {
    await ask('owner@example.com');
    const token = await link();
    await AdminModel.updateOne({}, { active: false });
    await confirm(token).expect(400);
  });

  it('says so for every email when email is not set up, and hides mail failures', async () => {
    const off = build({}, { mailer: { available: false, send: () => Promise.reject(new Error('off')) } });
    expect(errorCode(await ask('owner@example.com', off).expect(503))).toBe('EMAIL_UNAVAILABLE');
    expect(errorCode(await ask('nobody@example.com', off).expect(503))).toBe('EMAIL_UNAVAILABLE');
    const lines: string[] = [];
    const broken = build({}, {
      logger: createLogger('trace', { write: (line: string) => void lines.push(line) }),
      mailer: { available: true, send: (email: Email) => Promise.reject(new Error(email.text)) },
    });
    await ask('owner@example.com', broken).expect(202);
    await vi.waitFor(() => expect(lines.join('')).toContain('password reset email failed'));
    expect(lines.join('')).not.toContain('token=');
  });
});
