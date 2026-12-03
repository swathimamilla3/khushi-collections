import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createRazorpay } from '../src/modules/payments/razorpay.js';
import { testApp } from './helpers.js';

const keys = { keyId: 'rzp_test_Fake1', keySecret: 'fake-secret', webhookSecret: 'fake-webhook' };

interface Seen {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingMessage['headers'];
  body: unknown;
}
let seen: Seen[];
let answer: { status: number; body: string } | 'hang-up';
const reply = (body: object, status = 200) => {
  answer = { status, body: JSON.stringify(body) };
};
const server = createServer((req, res) => {
  let text = '';
  req.on('data', (chunk: Buffer) => (text += chunk.toString()));
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: text ? (JSON.parse(text) as unknown) : undefined });
    if (answer === 'hang-up') req.socket.destroy();
    else res.writeHead(answer.status, { 'Content-Type': 'application/json' }).end(answer.body);
  });
});
let gateway: ReturnType<typeof createRazorpay>;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  gateway = createRazorpay(keys, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});
afterAll(() => void server.close());
beforeEach(() => {
  seen = [];
});

// As in the documentation.
const order = { id: 'order_RB58MiP5SPFYyM', entity: 'order', amount: 5000, amount_due: 5000, amount_paid: 0, attempts: 0, currency: 'INR', receipt: 'AAAA-BBBB-CCCC', status: 'created', notes: [], offer_id: null, created_at: 1756455561 };
const payment = { id: 'pay_DG4ZdRK8ZnXC3k', entity: 'payment', amount: 5000, currency: 'INR', status: 'captured', order_id: order.id, method: 'upi', amount_refunded: 0, refund_status: null, captured: true, email: 'x@example.com', contact: '+919876543210', fee: 1, tax: 0, error_code: null, created_at: 1 };
const refund = { id: 'rfnd_FP8QHiV938haTz', entity: 'refund', amount: 5000, currency: 'INR', payment_id: payment.id, notes: [], receipt: null, acquirer_data: { arn: null }, created_at: 1, batch_id: null, status: 'processed', speed_processed: 'normal', speed_requested: 'normal' };
const error = (description: string, reason?: string) => ({ error: { code: 'BAD_REQUEST_ERROR', description, source: 'business', step: 'payment_initiation', ...(reason ? { reason } : {}), metadata: {}, field: 'amount' } });

describe('the Razorpay adapter', () => {
  it('creates an order with capture settings', async () => {
    reply(order);
    expect(await gateway.createOrder({ amount: 5000, currency: 'INR', receipt: 'AAAA-BBBB-CCCC' })).toMatchObject({ id: order.id, amount: 5000, currency: 'INR' });
    expect(seen[0]).toMatchObject({
      method: 'POST', url: '/v1/orders',
      headers: { authorization: `Basic ${Buffer.from('rzp_test_Fake1:fake-secret').toString('base64')}`, 'content-type': 'application/json' },
      body: {
        amount: 5000, currency: 'INR', receipt: 'AAAA-BBBB-CCCC',
        payment: { capture: 'automatic', capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: 'normal' } },
      },
    });
  });

  it('finds an order by its exact receipt', async () => {
    reply({ entity: 'collection', count: 2, items: [{ ...order, id: 'order_other', receipt: 'AAAA-BBBB-CCCC-2' }, order] });
    expect(await gateway.findOrder('AAAA-BBBB-CCCC')).toMatchObject({ id: order.id });
    expect(seen[0]?.url).toBe('/v1/orders?receipt=AAAA-BBBB-CCCC&count=100');
    expect(await gateway.findOrder('AAAA')).toBeNull();
  });

  it('reads payments', async () => {
    reply({ entity: 'collection', count: 1, items: [payment] });
    const read = { id: payment.id, orderId: order.id, amount: 5000, currency: 'INR', status: 'captured', amountRefunded: 0 };
    expect(await gateway.fetchPayments(order.id)).toEqual([read]);
    expect(seen[0]?.url).toBe(`/v1/orders/${order.id}/payments`);
    reply({ ...payment, order_id: null, amount_refunded: null });
    expect(await gateway.fetchPayment(payment.id)).toEqual({ ...read, orderId: null });
    expect(seen[1]?.url).toBe(`/v1/payments/${payment.id}`);
  });

  it('captures', async () => {
    reply(payment);
    await gateway.capture(payment.id, 5000, 'INR');
    expect(seen[0]).toMatchObject({ method: 'POST', url: `/v1/payments/${payment.id}/capture`, body: { amount: 5000, currency: 'INR' } });
  });

  it('refunds with an idempotency key', async () => {
    reply(refund);
    expect(await gateway.refund({ paymentId: payment.id, amount: 5000, key: `refund-${payment.id}-1` })).toEqual({ id: refund.id, paymentId: payment.id, amount: 5000, status: 'processed' });
    expect(seen[0]).toMatchObject({
      method: 'POST', url: `/v1/payments/${payment.id}/refund`, headers: { 'x-refund-idempotency': `refund-${payment.id}-1` },
      body: { amount: 5000, speed: 'normal', receipt: `refund-${payment.id}-1` },
    });
    reply({ entity: 'collection', count: 1, items: [refund] });
    expect(await gateway.fetchRefunds(payment.id)).toHaveLength(1);
    expect(seen[1]?.url).toBe(`/v1/payments/${payment.id}/refunds?count=100`);
  });

  it.each([
    [400, error('The amount must be at least INR 1.00', 'input_validation_failed'), 'refused', 'input_validation_failed'],
    [400, error('Payment is not in authorized state.'), 'refused', 'BAD_REQUEST_ERROR'],
    [400, error('Duplicate request. This request has already been processed.'), 'duplicate', 'BAD_REQUEST_ERROR'],
    [400, error('Duplicate receipt found for this refund request.'), 'duplicate', 'BAD_REQUEST_ERROR'],
    [400, error('Request failed because another order operation is in progress.'), 'uncertain', 'BAD_REQUEST_ERROR'],
    [401, error('Authentication failed'), 'refused', 'BAD_REQUEST_ERROR'],
    [409, error('Different request with the same idempotency key'), 'uncertain', 'BAD_REQUEST_ERROR'],
    [429, error('Too many'), 'uncertain', 'BAD_REQUEST_ERROR'],
    [500, {}, 'uncertain', 'HTTP_500'],
    [404, {}, 'refused', 'HTTP_404'],
    [200, { id: order.id }, 'uncertain', 'UNEXPECTED_ANSWER'],
    [200, { ...order, amount: 50.5 }, 'uncertain', 'UNEXPECTED_ANSWER'],
  ])('understands %s %j', async (status, body, kind, code) => {
    reply(body, status);
    await expect(gateway.createOrder({ amount: 1, currency: 'INR', receipt: 'x' })).rejects.toMatchObject({ kind, code });
  });

  it('knows that a lost answer is uncertain, and tells no secrets', async () => {
    answer = 'hang-up';
    const problem: unknown = await gateway.fetchPayment(payment.id).catch((e: unknown) => e);
    expect(problem).toMatchObject({ kind: 'uncertain', code: 'NO_ANSWER' });
    expect(JSON.stringify(problem) + String((problem as Error).stack)).not.toContain('fake-secret');
    answer = { status: 200, body: '<html>' };
    await expect(gateway.fetchPayment(payment.id)).rejects.toMatchObject({ kind: 'uncertain' });
  });

  it('checks signatures as documented', () => {
    const hmac = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');
    const good = hmac('fake-secret', `${order.id}|${payment.id}`);
    expect(gateway.isCheckoutSignature(order.id, payment.id, good)).toBe(true);
    expect(gateway.isCheckoutSignature(order.id, 'pay_other', good)).toBe(false);
    expect(gateway.isCheckoutSignature(order.id, payment.id, hmac('fake-webhook', `${order.id}|${payment.id}`))).toBe(false);
    for (const bad of ['', 'é', good.toUpperCase(), `${good}0`]) expect(gateway.isCheckoutSignature(order.id, payment.id, bad)).toBe(false);
    const raw = Buffer.from('{"event":"payment.captured"}');
    expect(gateway.isWebhookSignature(raw, hmac('fake-webhook', raw.toString()))).toBe(true);
    expect(gateway.isWebhookSignature(raw, hmac('fake-secret', raw.toString()))).toBe(false);
  });
});

describe('payment configuration', () => {
  const env = (extra: Record<string, string>) => () => loadConfig(extra);
  const production = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://127.0.0.1/x', PUBLIC_URL: 'https://store.example', STORE_NAME: 'S', STORE_CURRENCY: 'INR' };
  const set = (keyId: string) => ({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: 'fake', RAZORPAY_WEBHOOK_SECRET: 'fake' });

  it('uses the mock in development, nothing in production, Razorpay with its keys', () => {
    expect(loadConfig({}).payment.provider).toBe('mock');
    expect(loadConfig(production).payment.provider).toBe('none');
    expect(loadConfig(set('rzp_test_Fake1')).payment.provider).toBe('razorpay');
    expect(loadConfig({ ...production, ...set('rzp_live_Fake1') }).payment.provider).toBe('razorpay');
  });

  it('refuses a mock in production and a live key elsewhere', () => {
    expect(env({ ...production, PAYMENT_PROVIDER: 'mock' })).toThrow('PAYMENT_PROVIDER=mock is not allowed in production');
    expect(env(set('rzp_live_Fake1'))).toThrow('a live key is allowed in production only');
    expect(env({ ...set('rzp_live_Fake1'), PAYMENT_PROVIDER: 'mock' })).toThrow('a live key is allowed in production only');
    expect(env(set('something'))).toThrow('must be a Razorpay key id');
    expect(env({ RAZORPAY_KEY_ID: 'rzp_test_Fake1' })).toThrow('RAZORPAY_WEBHOOK_SECRET is required');
    expect(env({ ...set('rzp_test_Fake1'), STORE_CURRENCY: 'USD' })).toThrow('INR');
  });

  it('opens the security policy for Razorpay only when it is used', async () => {
    const headers = async (extra: Record<string, string>) => (await request(testApp(extra)).get('/api/v1/health')).headers;
    const off = await headers({});
    expect(off['content-security-policy']).not.toContain('razorpay');
    expect(off['cross-origin-opener-policy']).toBe('same-origin');
    const on = await headers(set('rzp_test_Fake1'));
    expect(on['content-security-policy']).toContain("script-src 'self' https://checkout.razorpay.com;");
    expect(on['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
  });
});
