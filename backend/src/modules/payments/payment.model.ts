import { model, Schema, type Types } from 'mongoose';

/** Why money that arrived buys nothing and must go back. */
export const REASONS = ['unknown-order', 'amount', 'second', 'no-stock', 'account-deleted', 'replaced', 'coupon-used', 'cancelled'] as const;
export type RefundReason = (typeof REASONS)[number];

export const PAYMENT_STATES = ['created', 'authorized', 'captured', 'refunded', 'failed'] as const;

/** One payment at the provider, as last read from the provider. Holds no card or personal data. */
export interface Payment {
  /** The provider's payment id. */
  _id: string;
  order: Types.ObjectId | null;
  gatewayOrder: string | null;
  amount: number;
  currency: string;
  status: (typeof PAYMENT_STATES)[number];
  amountRefunded: number;
  /** When how much of it was seen to have gone back, and whether it had paid for an order. */
  refunds: { amount: number; at: Date; ofSale: boolean }[];
  /** Whether it was decided what this money is for. Happens once. */
  settled: boolean;
  refundDue: RefundReason | null;
  createdAt: Date;
}

const schema = new Schema<Payment>(
  {
    _id: { type: String, required: true },
    order: { type: Schema.Types.ObjectId, default: null, index: true },
    gatewayOrder: { type: String, default: null },
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: PAYMENT_STATES, required: true },
    amountRefunded: { type: Number, required: true, default: 0 },
    refunds: [
      { _id: false, amount: { type: Number, required: true }, at: { type: Date, required: true }, ofSale: { type: Boolean, required: true } },
    ],
    settled: { type: Boolean, required: true, default: false },
    refundDue: { type: String, enum: [...REASONS, null], default: null },
  },
  { timestamps: true },
);
schema.index({ refundDue: 1, createdAt: -1 });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });
schema.index({ gatewayOrder: 1 });
schema.index({ 'refunds.at': 1 });

export const PaymentModel = model('Payment', schema);

/** The refund of one payment: the whole amount, once. */
export interface Refund {
  /** The payment. */
  _id: string;
  order: Types.ObjectId | null;
  amount: number;
  /** "requested": the provider may or may not know it yet. "failed": an administrator must look. */
  status: 'requested' | 'pending' | 'processed' | 'failed';
  /** Part of the key sent to the provider. Grows only after a certain failure. */
  attempt: number;
  gatewayRefund: string | null;
  error: string | null;
  admin: Types.ObjectId | null;
  nextAt: Date;
}

const refundSchema = new Schema<Refund>(
  {
    _id: { type: String, required: true },
    order: { type: Schema.Types.ObjectId, default: null },
    amount: { type: Number, required: true },
    status: { type: String, enum: ['requested', 'pending', 'processed', 'failed'], required: true },
    attempt: { type: Number, required: true, default: 1 },
    gatewayRefund: { type: String, default: null },
    error: { type: String, default: null },
    admin: { type: Schema.Types.ObjectId, default: null },
    nextAt: { type: Date, required: true },
  },
  { timestamps: true },
);
refundSchema.index({ status: 1, nextAt: 1 });

export const RefundModel = model('Refund', refundSchema);

/** One webhook event, kept so that its id is handled once. Holds ids only. */
export interface WebhookEvent {
  _id: string;
  event: string;
  payment: string | null;
  gatewayOrder: string | null;
  done: boolean;
  nextAt: Date;
  attempts: number;
  createdAt: Date;
}

const eventSchema = new Schema<WebhookEvent>(
  {
    _id: { type: String, required: true },
    event: { type: String, required: true },
    payment: { type: String, default: null },
    gatewayOrder: { type: String, default: null },
    done: { type: Boolean, required: true, default: false },
    nextAt: { type: Date, required: true },
    attempts: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
eventSchema.index({ done: 1, nextAt: 1 });
// The provider repeats an event for 24 hours.
eventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600, partialFilterExpression: { done: true } });

export const WebhookEventModel = model('WebhookEvent', eventSchema);
