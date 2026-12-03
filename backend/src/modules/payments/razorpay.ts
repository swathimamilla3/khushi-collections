import { z } from 'zod';
import { GatewayError, isSignature, type PaymentGateway } from './gateway.js';

/** Fields and paths: razorpay.com/docs/api (orders, payments, refunds) and razorpay.com/docs/webhooks, read 2026-12-03. */
export const RAZORPAY_API = 'https://api.razorpay.com';
const TIMEOUT_MS = 10_000;

const id = z.string().regex(/^[A-Za-z]+_[A-Za-z0-9]+$/);
const amount = z.number().int().min(0);

const order = z.object({ id, amount, currency: z.string(), receipt: z.string().nullish() });
const payment = z
  .object({
    id, amount,
    currency: z.string(),
    status: z.enum(['created', 'authorized', 'captured', 'refunded', 'failed']),
    order_id: id.nullish(),
    amount_refunded: amount.nullish(),
  })
  .transform((p) => ({
    id: p.id, orderId: p.order_id ?? null, amount: p.amount, currency: p.currency, status: p.status,
    amountRefunded: p.amount_refunded ?? 0,
  }));
const refund = z
  .object({ id, amount, payment_id: id, status: z.enum(['pending', 'processed', 'failed']) })
  .transform((r) => ({ id: r.id, paymentId: r.payment_id, amount: r.amount, status: r.status }));
const collection = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });
const failure = z.object({ error: z.object({ code: z.string().max(80), description: z.string().nullish(), reason: z.string().nullish() }) });

export interface RazorpayKeys {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export function createRazorpay({ keyId, keySecret, webhookSecret }: RazorpayKeys, api = RAZORPAY_API): PaymentGateway {
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

  async function call<T extends z.ZodType>(
    schema: T,
    method: 'GET' | 'POST',
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ): Promise<z.output<T>> {
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(`${api}/v1${path}`, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Authorization: authorization, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      data = await response.json();
    } catch {
      // The cause can hold the request, so it is dropped.
      throw new GatewayError('uncertain', 'NO_ANSWER');
    }
    if (response.ok) {
      const parsed = schema.safeParse(data);
      if (!parsed.success) throw new GatewayError('uncertain', 'UNEXPECTED_ANSWER');
      return parsed.data;
    }
    const parsed = failure.safeParse(data);
    const error = parsed.success ? parsed.data.error : null;
    const code = error ? (error.reason ?? error.code).slice(0, 80) : `HTTP_${response.status}`;
    // 409: a request with this key is still running. 429 and server faults: try again later.
    if (response.status === 409 || response.status === 429 || response.status >= 500) throw new GatewayError('uncertain', code);
    const said = error?.description ?? '';
    if (/operation is in progress/i.test(said)) throw new GatewayError('uncertain', code);
    throw new GatewayError(/duplicate|already been processed/i.test(said) ? 'duplicate' : 'refused', code);
  }

  return {
    kind: 'razorpay',
    keyId,
    createOrder: ({ amount: total, currency, receipt }) =>
      call(order, 'POST', '/orders', {
        amount: total,
        currency,
        receipt,
        // Captured at once when paid in time. Later ones are captured by us, or given back after five days.
        payment: {
          capture: 'automatic',
          capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: 'normal' },
        },
      }),
    findOrder: async (receipt) => {
      const { items } = await call(collection(order), 'GET', `/orders?${new URLSearchParams({ receipt, count: '100' }).toString()}`);
      // The documentation says "contain", so it is compared here.
      return items.find((o) => o.receipt === receipt) ?? null;
    },
    fetchPayments: async (orderId) => (await call(collection(payment), 'GET', `/orders/${encodeURIComponent(orderId)}/payments`)).items,
    fetchPayment: (paymentId) => call(payment, 'GET', `/payments/${encodeURIComponent(paymentId)}`),
    capture: (paymentId, total, currency) =>
      call(payment, 'POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: total, currency }),
    refund: ({ paymentId, amount: total, key }) =>
      call(refund, 'POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: total, speed: 'normal', receipt: key }, {
        'X-Refund-Idempotency': key,
      }),
    fetchRefunds: async (paymentId) =>
      (await call(collection(refund), 'GET', `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`)).items,
    isCheckoutSignature: (orderId, paymentId, signature) => isSignature(keySecret, `${orderId}|${paymentId}`, signature),
    isWebhookSignature: (raw, signature) => isSignature(webhookSecret, raw, signature),
  };
}
