import { model, Schema, type Types } from 'mongoose';
import type { AddOn } from '../catalogue/product.model.js';

export const STATUSES = ['new', 'packed', 'shipped', 'out-for-delivery', 'delivered', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refund-pending', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Everything as it was when ordered. Later product edits do not reach it. */
export interface OrderLine {
  product: Types.ObjectId;
  variant: Types.ObjectId;
  store?: Types.ObjectId | null;
  commissionBps?: number;
  name: string;
  slug: string;
  sku: string;
  colour: string;
  size: string;
  image: string | null;
  price: number;
  mrp: number;
  addOns: { id: AddOn; label: string; fee: number }[];
  quantity: number;
  lineTotal: number;
}

export interface OrderSummary {
  mrpTotal: number;
  savings: number;
  addOnTotal: number;
  subtotal: number;
  discount: number;
  /** A breakdown of the automatic discounts (Year End Sale, member, coupon) that make up `discount`. */
  discountLines?: { key: string; label: string; amount: number }[];
  /** Khushi Wallet coins spent on this order, in paise. */
  walletApplied?: number;
  tax: { label: string; rate: number; amount: number } | null;
  shipping: number;
  total: number;
}

export interface OrderAddress {
  recipient: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
}

export interface VendorFulfilment {
  store: Types.ObjectId;
  status: Status;
  tracking: string;
  updatedAt: Date;
}

export interface Order {
  _id: Types.ObjectId;
  /** Random, so one number tells nothing about another. Also the receipt at the payment provider. */
  number: string;
  /** Null after the account was deleted. */
  customer: Types.ObjectId | null;
  /** Made by the browser for one checkout. */
  key: string;
  /** Identifies exactly what the customer agreed to. */
  quote: string;
  lines: OrderLine[];
  quantity: number;
  summary: OrderSummary;
  currency: string;
  coupon: string | null;
  fulfilment: { type: 'delivery' | 'rapido'; name: string; time: string };
  address: OrderAddress;
  contact: { name: string; phone: string; email: string };
  /** Null until it is paid: before that it is only an attempt. */
  status: Status | null;
  paymentMethod: 'online' | 'cod';
  paymentStatus: PaymentStatus;
  stock: 'reserved' | 'sold' | 'released';
  /** Why a reservation ended without payment. */
  closed: 'expired' | 'replaced' | 'account-deleted' | null;
  replacedBy: Types.ObjectId | null;
  expiresAt: Date;
  placedAt: Date | null;
  tracking: string;
  /** Optional first-party tracking link code that attributed this order. */
  trackingRef?: string | null;
  vendorFulfilments?: VendorFulfilment[];
  /** The provider's order, and the payment that belongs to this order. */
  gatewayOrder: string | null;
  charge: string | null;
  /** A payment for it failed before it was paid. */
  payFailed: boolean;
  /** Counts what administrators changed, so that two do not overwrite each other. */
  revision: number;
  /** Only one process at a time asks the provider for an order. */
  startLease: Date;
  starts: number;
  nextCheckAt: Date | null;
  history: { at: Date; status: Status | null; payment: PaymentStatus; by: Types.ObjectId | null }[];
  createdAt: Date;
}

const string = { type: String, default: '' };
const number = { type: Number, required: true };
const id = Schema.Types.ObjectId;

const schema = new Schema<Order>(
  {
    number: { type: String, required: true },
    customer: { type: id, default: null },
    key: { type: String, required: true },
    quote: { type: String, required: true },
    lines: [
      {
        _id: false,
        product: { type: id, required: true },
        variant: { type: id, required: true },
        store: { type: id, default: null },
        commissionBps: { type: Number, default: 0 },
        name: string, slug: string, sku: string, colour: string, size: string,
        image: { type: String, default: null },
        price: number, mrp: number,
        addOns: [new Schema({ id: String, label: String, fee: Number }, { _id: false, id: false })],
        quantity: number, lineTotal: number,
      },
    ],
    quantity: number,
    summary: {
      mrpTotal: number, savings: number, addOnTotal: number, subtotal: number, discount: number,
      discountLines: { type: [new Schema({ key: String, label: String, amount: Number }, { _id: false })], default: undefined },
      walletApplied: { type: Number, default: 0 },
      tax: { type: new Schema({ label: string, rate: number, amount: number }, { _id: false }), default: null },
      shipping: number, total: number,
    },
    currency: { type: String, required: true },
    coupon: { type: String, default: null },
    fulfilment: { type: { type: String, enum: ['delivery', 'rapido'], required: true }, name: string, time: string },
    address: { recipient: string, phone: string, address: string, city: string, state: string, pin: string },
    contact: { name: string, phone: string, email: string },
    status: { type: String, enum: [...STATUSES, null], default: null },
    paymentMethod: { type: String, enum: ['online', 'cod'], default: 'online' },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true },
    stock: { type: String, enum: ['reserved', 'sold', 'released'], required: true },
    closed: { type: String, enum: ['expired', 'replaced', 'account-deleted', null], default: null },
    replacedBy: { type: id, default: null },
    expiresAt: { type: Date, required: true },
    placedAt: { type: Date, default: null },
    tracking: string,
    trackingRef: { type: String, default: null },
    vendorFulfilments: [
      {
        _id: false,
        store: { type: id, required: true },
        status: { type: String, enum: STATUSES, required: true, default: 'new' },
        tracking: string,
        updatedAt: { type: Date, required: true },
      },
    ],
    gatewayOrder: { type: String, default: null },
    charge: { type: String, default: null },
    payFailed: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
    startLease: { type: Date, default: () => new Date(0) },
    starts: { type: Number, default: 0 },
    nextCheckAt: { type: Date, default: null },
    history: [
      {
        _id: false,
        at: { type: Date, required: true },
        status: { type: String, default: null },
        payment: { type: String, required: true },
        by: { type: id, default: null },
      },
    ],
  },
  { timestamps: true },
);
schema.index({ number: 1 }, { unique: true });
schema.index({ customer: 1, key: 1 }, { unique: true, partialFilterExpression: { customer: { $type: 'objectId' } } });
schema.index({ customer: 1, createdAt: -1 });
schema.index({ gatewayOrder: 1 }, { unique: true, partialFilterExpression: { gatewayOrder: { $type: 'string' } } });
schema.index({ stock: 1, paymentStatus: 1, expiresAt: 1 });
schema.index({ nextCheckAt: 1 }, { partialFilterExpression: { nextCheckAt: { $type: 'date' } } });
schema.index({ status: 1, placedAt: -1, _id: -1 });
schema.index({ placedAt: -1, _id: -1 });
schema.index({ 'fulfilment.type': 1, placedAt: -1, _id: -1 });
// Checkouts that were never paid.
schema.index({ createdAt: -1, _id: -1 }, { name: 'unplaced', partialFilterExpression: { placedAt: null } });
schema.index({ 'contact.phone': 1, placedAt: -1 });
schema.index({ 'address.phone': 1, placedAt: -1 });
schema.index({ charge: 1 }, { partialFilterExpression: { charge: { $type: 'string' } } });
schema.index({ 'lines.product': 1 });

export const OrderModel = model('Order', schema);

export const EMAIL_KINDS = ['placed', 'packed', 'shipped', 'out-for-delivery', 'delivered', 'cancelled', 'refund-due', 'refunded'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** An email that must still go out. Written with the change it tells about. */
export interface OrderEmail {
  /** Order and kind: each is sent once, or twice if the process dies right after sending. */
  _id: string;
  order: Types.ObjectId;
  kind: EmailKind;
  state: 'waiting' | 'done' | 'failed';
  attempts: number;
  nextAt: Date;
}

const emailSchema = new Schema<OrderEmail>(
  {
    _id: { type: String, required: true },
    order: { type: id, required: true },
    kind: { type: String, enum: EMAIL_KINDS, required: true },
    state: { type: String, enum: ['waiting', 'done', 'failed'], required: true },
    attempts: { type: Number, required: true, default: 0 },
    nextAt: { type: Date, required: true },
  },
  { timestamps: true },
);
emailSchema.index({ state: 1, nextAt: 1 });
emailSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export const OrderEmailModel = model('OrderEmail', emailSchema);
