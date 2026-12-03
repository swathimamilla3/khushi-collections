import { asString, Reader, unexpected } from '@shared/api/parse';
import { type CartCoupon, type CartLine, type CartSummary, parseCart } from './cart';

export const STATUS_LABELS = {
  new: 'New Order Received',
  packed: 'Order Packed',
  shipped: 'Shipped',
  'out-for-delivery': 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
} as const;
export type Status = keyof typeof STATUS_LABELS;

export const PAYMENT_LABELS = {
  pending: 'Payment pending',
  paid: 'Paid',
  failed: 'Not paid',
  'refund-pending': 'Refund pending',
  refunded: 'Refunded',
} as const;
export type PaymentStatus = keyof typeof PAYMENT_LABELS;

const oneOf = <T extends string>(labels: Record<T, string>) => (value: unknown): T => {
  if (typeof value !== 'string' || !Object.hasOwn(labels, value)) throw unexpected();
  return value as T;
};
const asStatus = oneOf(STATUS_LABELS);
const asPaymentStatus = oneOf(PAYMENT_LABELS);

export interface ShippingMethod {
  id: string;
  name: string;
  cost: number;
  time: string;
  description: string;
}

export interface CheckoutOptions {
  methods: ShippingMethod[];
  serviceCities: string[];
  paymentAvailable: boolean;
  canLocate: boolean;
}

export function parseOptions(value: unknown): CheckoutOptions {
  const r = new Reader(value);
  return {
    methods: r.list('methods', (method) => {
      const m = new Reader(method);
      return { id: m.string('id'), name: m.string('name'), cost: m.number('cost'), time: m.string('time'), description: m.string('description') };
    }),
    serviceCities: r.list('serviceCities', asString),
    paymentAvailable: r.boolean('paymentAvailable'),
    canLocate: r.boolean('canLocate'),
  };
}

export interface Place {
  address: string;
  city: string;
  state: string;
  pin: string;
}

export function parsePlace(value: unknown): Place {
  const r = new Reader(value);
  return { address: r.string('address'), city: r.string('city'), state: r.string('state'), pin: r.string('pin') };
}

export interface Quote {
  /** Sent back to say which total was agreed to. */
  id: string;
  lines: CartLine[];
  quantity: number;
  summary: CartSummary;
  coupon: CartCoupon | null;
}

export const parseQuote = (value: unknown): Quote => ({ id: new Reader(value).string('id'), ...parseCart(value) });

export interface PaymentRequest {
  provider: string;
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  seconds: number;
  prefill: { name: string; email: string; contact: string };
}

export interface Started {
  number: string;
  /** Null when nothing is left to pay. */
  payment: PaymentRequest | null;
}

export function parseStarted(value: unknown): Started {
  const r = new Reader(value);
  return {
    number: r.string('number'),
    payment: r.nullable('payment', (payment) => {
      const p = new Reader(payment);
      return {
        provider: p.string('provider'), keyId: p.string('keyId'), orderId: p.string('orderId'), amount: p.number('amount'),
        currency: p.string('currency'), seconds: p.number('seconds'),
        prefill: p.object('prefill', (f) => ({ name: f.string('name'), email: f.string('email'), contact: f.string('contact') })),
      };
    }),
  };
}

export interface OrderLine {
  name: string;
  slug: string;
  sku: string;
  colour: string;
  size: string;
  image: string | null;
  price: number;
  addOns: { label: string; fee: number }[];
  quantity: number;
  lineTotal: number;
}

export interface Order {
  number: string;
  createdAt: string;
  placedAt: string | null;
  status: Status | null;
  paymentStatus: PaymentStatus;
  closed: string | null;
  canPay: boolean;
  lines: OrderLine[];
  quantity: number;
  summary: CartSummary;
  currency: string;
  coupon: string | null;
  fulfilment: { type: string; name: string; time: string };
  address: { recipient: string; phone: string; address: string; city: string; state: string; pin: string };
  contact: { name: string; phone: string; email: string };
  tracking: string;
  history: { at: string; status: Status | null; payment: PaymentStatus }[];
}

function parseOrderLine(value: unknown): OrderLine {
  const r = new Reader(value);
  return {
    name: r.string('name'), slug: r.string('slug'), sku: r.string('sku'), colour: r.string('colour'), size: r.string('size'),
    image: r.nullable('image', asString), price: r.number('price'), quantity: r.number('quantity'), lineTotal: r.number('lineTotal'),
    addOns: r.list('addOns', (addOn) => {
      const a = new Reader(addOn);
      return { label: a.string('label'), fee: a.number('fee') };
    }),
  };
}

export function parseOrder(value: unknown): Order {
  const r = new Reader(value);
  return {
    number: r.string('number'),
    createdAt: r.string('createdAt'),
    placedAt: r.nullable('placedAt', asString),
    status: r.nullable('status', asStatus),
    paymentStatus: asPaymentStatus(r.string('paymentStatus')),
    closed: r.nullable('closed', asString),
    canPay: r.boolean('canPay'),
    lines: r.list('lines', parseOrderLine),
    quantity: r.number('quantity'),
    summary: r.object('summary', (s) => ({
      mrpTotal: s.number('mrpTotal'), savings: s.number('savings'), addOnTotal: s.number('addOnTotal'),
      subtotal: s.number('subtotal'), discount: s.number('discount'), shipping: s.number('shipping'), total: s.number('total'),
      tax: s.nullable('tax', (tax) => {
        const t = new Reader(tax);
        return { label: t.string('label'), rate: t.number('rate'), amount: t.number('amount') };
      }),
    })),
    currency: r.string('currency'),
    coupon: r.nullable('coupon', asString),
    fulfilment: r.object('fulfilment', (f) => ({ type: f.string('type'), name: f.string('name'), time: f.string('time') })),
    address: r.object('address', (a) => ({
      recipient: a.string('recipient'), phone: a.string('phone'), address: a.string('address'), city: a.string('city'),
      state: a.string('state'), pin: a.string('pin'),
    })),
    contact: r.object('contact', (c) => ({ name: c.string('name'), phone: c.string('phone'), email: c.string('email') })),
    tracking: r.string('tracking'),
    history: r.list('history', (entry) => {
      const h = new Reader(entry);
      return { at: h.string('at'), status: h.nullable('status', asStatus), payment: asPaymentStatus(h.string('payment')) };
    }),
  };
}

export interface OrderRow {
  number: string;
  createdAt: string;
  status: Status | null;
  paymentStatus: PaymentStatus;
  quantity: number;
  total: number;
  currency: string;
  lines: { name: string; image: string | null }[];
}

export interface OrderPage {
  items: OrderRow[];
  page: number;
  pageCount: number;
}

export function parseOrders(value: unknown): OrderPage {
  const r = new Reader(value);
  return {
    page: r.number('page'),
    pageCount: r.number('pageCount'),
    items: r.list('items', (item) => {
      const o = new Reader(item);
      return {
        number: o.string('number'), createdAt: o.string('createdAt'), status: o.nullable('status', asStatus),
        paymentStatus: asPaymentStatus(o.string('paymentStatus')), quantity: o.number('quantity'), total: o.number('total'),
        currency: o.string('currency'),
        lines: o.list('lines', (line) => {
          const l = new Reader(line);
          return { name: l.string('name'), image: l.nullable('image', asString) };
        }),
      };
    }),
  };
}

export interface Tracked {
  number: string;
  status: Status;
  fulfilment: { name: string };
  tracking: string;
  history: { at: string; status: Status }[];
}

export function parseTracked(value: unknown): Tracked {
  const r = new Reader(value);
  return {
    number: r.string('number'),
    status: asStatus(r.string('status')),
    fulfilment: r.object('fulfilment', (f) => ({ name: f.string('name') })),
    tracking: r.string('tracking'),
    history: r.list('history', (entry) => {
      const h = new Reader(entry);
      return { at: h.string('at'), status: asStatus(h.string('status')) };
    }),
  };
}

/** What a customer is told in one word or two. */
export const stateOf = ({ status, paymentStatus }: Pick<Order, 'status' | 'paymentStatus'>): string =>
  status ? STATUS_LABELS[status] : PAYMENT_LABELS[paymentStatus];

export const showDate = (iso: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(iso));
export const showTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
