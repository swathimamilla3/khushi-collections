import { randomBytes } from 'node:crypto';
import {
  GatewayError, type GatewayOrder, type GatewayPayment, type GatewayRefund, isSignature, type PaymentGateway, sign,
} from './gateway.js';

const newId = (prefix: string) => `${prefix}_mock${randomBytes(8).toString('hex')}`;

export interface MockGateway extends PaymentGateway {
  kind: 'mock';
  /** What the provider's window does when somebody pays. */
  pay: (gatewayOrderId: string, outcome?: GatewayPayment['status']) => { paymentId: string; signature: string };
  /** For tests: the provider's side, and how often it was asked to do something. */
  orders: Map<string, GatewayOrder & { receipt: string }>;
  payments: Map<string, GatewayPayment>;
  refunds: Map<string, GatewayRefund & { key: string }>;
  signWebhook: (raw: string) => string;
}

export const isMock = (gateway: PaymentGateway): gateway is MockGateway => gateway.kind === 'mock';

/** A provider in memory, for development and tests. Production refuses it. */
export function createMockGateway(): MockGateway {
  const secret = randomBytes(16).toString('hex');
  const webhookSecret = randomBytes(16).toString('hex');
  const orders: MockGateway['orders'] = new Map();
  const payments: MockGateway['payments'] = new Map();
  const refunds: MockGateway['refunds'] = new Map();
  const paymentOf = (id: string) => {
    const found = payments.get(id);
    if (!found) throw new GatewayError('refused', 'UNKNOWN_PAYMENT');
    return found;
  };
  // Each call answers later, as a real one does.
  const later = async <T>(work: () => T): Promise<T> => {
    await Promise.resolve();
    return work();
  };

  return {
    kind: 'mock',
    keyId: 'mock',
    orders, payments, refunds,
    createOrder: ({ amount, currency, receipt }) =>
      later(() => {
        if ([...orders.values()].some((o) => o.receipt === receipt)) throw new GatewayError('duplicate', 'RECEIPT');
        const created = { id: newId('order'), amount, currency, receipt };
        orders.set(created.id, created);
        return created;
      }),
    findOrder: (receipt) => later(() => [...orders.values()].find((o) => o.receipt === receipt) ?? null),
    fetchPayments: (orderId) => later(() => [...payments.values()].filter((p) => p.orderId === orderId).map((p) => ({ ...p }))),
    fetchPayment: (id) => later(() => ({ ...paymentOf(id) })),
    capture: (id, amount, currency) =>
      later(() => {
        const found = paymentOf(id);
        if (found.status !== 'authorized' || found.amount !== amount || found.currency !== currency) {
          throw new GatewayError('refused', 'NOT_AUTHORIZED');
        }
        found.status = 'captured';
        return { ...found };
      }),
    refund: ({ paymentId, amount, key }) =>
      later(() => {
        const before = [...refunds.values()].find((r) => r.key === key);
        if (before) return { ...before };
        const found = paymentOf(paymentId);
        if (found.status !== 'captured' || found.amountRefunded + amount > found.amount) throw new GatewayError('refused', 'NOT_REFUNDABLE');
        const created = { id: newId('rfnd'), paymentId, amount, status: 'processed' as const, key };
        refunds.set(created.id, created);
        found.amountRefunded += amount;
        if (found.amountRefunded === found.amount) found.status = 'refunded';
        return { ...created };
      }),
    fetchRefunds: (id) => later(() => [...refunds.values()].filter((r) => r.paymentId === id).map((r) => ({ ...r }))),
    isCheckoutSignature: (orderId, paymentId, signature) => isSignature(secret, `${orderId}|${paymentId}`, signature),
    isWebhookSignature: (raw, signature) => isSignature(webhookSecret, raw, signature),
    pay: (orderId, outcome = 'captured') => {
      const found = orders.get(orderId);
      if (!found) throw new GatewayError('refused', 'UNKNOWN_ORDER');
      const created: GatewayPayment = {
        id: newId('pay'), orderId, amount: found.amount, currency: found.currency, status: outcome, amountRefunded: 0,
      };
      payments.set(created.id, created);
      return { paymentId: created.id, signature: sign(secret, `${orderId}|${created.id}`) };
    },
    signWebhook: (raw) => sign(webhookSecret, raw),
  };
}
