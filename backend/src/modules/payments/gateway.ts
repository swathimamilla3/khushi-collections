import { createHmac, timingSafeEqual } from 'node:crypto';

export interface GatewayOrder {
  id: string;
  amount: number;
  currency: string;
}

export interface GatewayPayment {
  id: string;
  /** The gateway's order. */
  orderId: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  amountRefunded: number;
}

export interface GatewayRefund {
  id: string;
  paymentId: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
}

export interface RefundRequest {
  paymentId: string;
  amount: number;
  /** The same key and body never refund twice. */
  key: string;
}

/**
 * "refused": the gateway answered and nothing happened. "duplicate": it already has what was asked for.
 * "uncertain": no usable answer, so it may or may not have happened.
 */
export class GatewayError extends Error {
  constructor(
    readonly kind: 'refused' | 'duplicate' | 'uncertain',
    /** A short code for logs and administrators, never a message that could hold personal data. */
    readonly code: string,
  ) {
    super(`Payment gateway: ${kind} (${code})`);
    this.name = 'GatewayError';
  }
}

/** Everything the store needs from a payment provider. Amounts are whole paise. */
export interface PaymentGateway {
  kind: 'mock' | 'razorpay' | 'none';
  /** The only value of the provider that may reach a browser. */
  keyId: string;
  /** The receipt is our order number. */
  createOrder: (order: { amount: number; currency: string; receipt: string }) => Promise<GatewayOrder>;
  findOrder: (receipt: string) => Promise<GatewayOrder | null>;
  fetchPayments: (gatewayOrderId: string) => Promise<GatewayPayment[]>;
  fetchPayment: (paymentId: string) => Promise<GatewayPayment>;
  capture: (paymentId: string, amount: number, currency: string) => Promise<GatewayPayment>;
  refund: (request: RefundRequest) => Promise<GatewayRefund>;
  fetchRefunds: (paymentId: string) => Promise<GatewayRefund[]>;
  /** The signature a browser brings back. The order is ours, never the browser's. */
  isCheckoutSignature: (gatewayOrderId: string, paymentId: string, signature: string) => boolean;
  isWebhookSignature: (rawBody: Buffer, signature: string) => boolean;
}

export const sign = (secret: string, message: string | Buffer) => createHmac('sha256', secret).update(message).digest('hex');

/** In constant time. */
export function isSignature(secret: string, message: string | Buffer, signature: string): boolean {
  const expected = Buffer.from(sign(secret, message));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const unavailable = () => Promise.reject(new GatewayError('refused', 'NOT_CONFIGURED'));

export const noGateway: PaymentGateway = {
  kind: 'none',
  keyId: '',
  createOrder: unavailable,
  findOrder: unavailable,
  fetchPayments: unavailable,
  fetchPayment: unavailable,
  capture: unavailable,
  refund: unavailable,
  fetchRefunds: unavailable,
  isCheckoutSignature: () => false,
  isWebhookSignature: () => false,
};
