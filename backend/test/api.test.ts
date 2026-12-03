import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler, validate } from '../src/http/errors.js';
import { requestId, requestLogger } from '../src/http/middleware.js';
import { createLogger } from '../src/logger.js';
import { logger, testApp } from './helpers.js';

function expectError(res: request.Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({
    error: { code, message: expect.any(String) as string, requestId: res.headers['x-request-id'] },
  });
}

function appWith(register: (app: express.Express) => void) {
  const app = express();
  app.use(requestId, requestLogger(logger));
  register(app);
  app.use(errorHandler);
  return app;
}

describe('error format', () => {
  it.each(['/api', '/api/', '/api/nope', '/api/v1/nope', '/api/v2/health/live', '/api/v1/health/x'])(
    'returns 404 for %s',
    async (path) => {
      expectError(await request(testApp()).get(path), 404, 'NOT_FOUND');
    },
  );

  it('returns 400 for malformed JSON', async () => {
    const res = await request(testApp()).post('/api/v1/anything').type('json').send('{"a":');
    expectError(res, 400, 'INVALID_JSON');
  });

  it.each(['application/json', 'text/plain', 'application/x-www-form-urlencoded'])(
    'returns 413 for an oversized %s body',
    async (type) => {
      const res = await request(testApp({ BODY_LIMIT_BYTES: '1024' }))
        .post('/api/v1/anything')
        .type(type)
        .send(JSON.stringify({ a: 'x'.repeat(2_000) }));
      expectError(res, 413, 'PAYLOAD_TOO_LARGE');
    },
  );

  it('returns 413 for an oversized chunked JSON body', async () => {
    const req = request(testApp({ BODY_LIMIT_BYTES: '1024' }))
      .post('/api/v1/anything')
      .type('json');
    req.write(`{"a":"${'x'.repeat(2_000)}"}`);
    expectError(await req, 413, 'PAYLOAD_TOO_LARGE');
  });

  it('returns 400 for an undecodable path', async () => {
    const app = appWith((a) => a.get('/:id', (_req, res) => void res.json({})));
    expectError(await request(app).get('/%E0%A4%A'), 400, 'BAD_REQUEST');
  });

  it('hides the detail of an unexpected async error', async () => {
    const app = appWith((a) =>
      a.get('/', async () => {
        await Promise.reject(new Error('secret detail'));
      }),
    );
    const res = await request(app).get('/');
    expectError(res, 500, 'INTERNAL_ERROR');
    expect(res.text).not.toContain('secret');
  });

  it('reports rejected input as 400 with the failing path', async () => {
    const app = appWith((a) =>
      a.get('/', (req) => {
        validate(z.object({ qty: z.string() }), req.query);
      }),
    );
    const res = await request(app).get('/');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'VALIDATION_FAILED', details: [{ path: 'qty' }] },
    });
  });
});

describe('rate limiting', () => {
  it('returns 429 in the standard format but never throttles health checks', async () => {
    const app = testApp({ RATE_LIMIT_MAX: '2' });
    await request(app).get('/api/v1/config/public').expect(200);
    await request(app).get('/api/v1/config/public').expect(200);
    expectError(await request(app).get('/api/v1/config/public'), 429, 'RATE_LIMITED');
    await request(app).get('/api/v1/health/live').expect(200);
  });

  it('separates clients by forwarded address only when the proxy is trusted', async () => {
    const hit = (app: ReturnType<typeof testApp>, ip: string) =>
      request(app).get('/api/v1/config/public').set('X-Forwarded-For', ip);

    const untrusted = testApp({ RATE_LIMIT_MAX: '1' });
    expect((await hit(untrusted, '1.1.1.1')).status).toBe(200);
    expect((await hit(untrusted, '2.2.2.2')).status).toBe(429);

    const trusted = testApp({ RATE_LIMIT_MAX: '1', TRUST_PROXY: '1' });
    expect((await hit(trusted, '1.1.1.1')).status).toBe(200);
    expect((await hit(trusted, '2.2.2.2')).status).toBe(200);
  });
});

describe('headers and logs', () => {
  it('sends a strict content security policy', async () => {
    const res = await request(testApp()).get('/api/v1/health/live');
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe');
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('upgrades to https only when the public URL is https', async () => {
    const res = await request(testApp({ PUBLIC_URL: 'https://store.example' })).get('/api');
    expect(res.headers['content-security-policy']).toContain('upgrade-insecure-requests');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('does not log query strings or credentials', async () => {
    const lines: string[] = [];
    const captured = createLogger('info', { write: (line) => void lines.push(line) });
    await request(testApp({}, { logger: captured }))
      .get('/api/v1/config/public?token=s3cret')
      .set('Authorization', 'Bearer s3cret')
      .set('Cookie', 'sid=s3cret');
    expect(lines.join('')).toContain('/api/v1/config/public');
    expect(lines.join('')).not.toContain('s3cret');
  });
});

describe('public config', () => {
  it('returns exactly the allowlisted values', async () => {
    const res = await request(
      testApp({ STORE_NAME: 'Renamed', MONGODB_URI: 'mongodb://u:s3cret@db/x' }),
    ).get('/api/v1/config/public');
    expect(res.body).toEqual({
      storeName: 'Renamed',
      currency: 'INR',
      signIn: { provider: 'code', firebase: null },
    });
  });
});
