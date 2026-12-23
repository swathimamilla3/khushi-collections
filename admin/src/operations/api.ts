import { asString, Reader, unexpected } from '@shared/api/parse';

// --- Words ---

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

export const METHOD_LABELS = { online: 'Online', cod: 'COD' } as const;
export type PaymentMethod = keyof typeof METHOD_LABELS;
/** Missing or unknown reads as online, the default for every order. */
const asMethod = (value: string | null): PaymentMethod => (value === 'cod' ? 'cod' : 'online');

export const MONEY_LABELS = {
  created: 'Started',
  authorized: 'Not collected',
  captured: 'Received',
  refunded: 'Returned',
  failed: 'Failed',
} as const;
export type MoneyStatus = keyof typeof MONEY_LABELS;

export const REFUND_LABELS = {
  requested: 'Refund requested',
  pending: 'Refund on its way',
  processed: 'Refund done',
  failed: 'Refund failed',
} as const;
type RefundStatus = keyof typeof REFUND_LABELS;

export const DUE_LABELS = {
  'unknown-order': 'No such order',
  amount: 'Amount does not match',
  second: 'Second payment',
  'no-stock': 'Out of stock',
  'account-deleted': 'Account deleted',
  replaced: 'Another order was bought instead',
  'coupon-used': 'Coupon already used',
  cancelled: 'Order cancelled',
} as const;
type Due = keyof typeof DUE_LABELS;

export const MISSED_LABELS = { pending: 'Pending', failed: 'Payment failed', expired: 'Expired' } as const;

export const ROLE_LABELS = { 'super-admin': 'Super-admin', staff: 'Staff' } as const;
export type Role = keyof typeof ROLE_LABELS;

export const ACTION_LABELS = {
  'admin.sign-in': 'Signed in',
  'admin.password-reset': 'Changed the password',
  'admin.create': 'Added an administrator',
  'admin.change': 'Changed an administrator',
  'customer.block': 'Blocked a customer',
  'customer.unblock': 'Unblocked a customer',
  'order.status': 'Changed an order',
  'order.tracking': 'Changed a tracking number',
  'payment.refund': 'Asked for a refund',
  'export.orders': 'Exported orders',
  'export.transactions': 'Exported transactions',
  'product.create': 'Added a product',
  'product.change': 'Changed a product',
  'product.duplicate': 'Duplicated a product',
  'product.archive': 'Archived a product',
  'product.delete': 'Deleted a product',
  'product.stock': 'Changed stock',
  'category.create': 'Added a category',
  'category.change': 'Changed a category',
  'category.delete': 'Deleted a category',
  'attribute.create': 'Added an attribute',
  'attribute.change': 'Changed an attribute',
  'attribute.delete': 'Deleted an attribute',
  'media.upload': 'Uploaded an image',
  'media.delete': 'Deleted an image',
  'media.cleanup': 'Removed unused images',
  'review.approve': 'Approved a review',
  'review.reject': 'Rejected a review',
  'review.delete': 'Deleted a review',
  'ticket.change': 'Changed a ticket',
  'home.change': 'Changed the home page',
  'about.change': 'Changed About Us',
  'page.change': 'Changed a page',
  'blog.create': 'Added a blog',
  'blog.change': 'Changed a blog',
  'blog.delete': 'Deleted a blog',
  'faq.create': 'Added a FAQ',
  'faq.change': 'Changed a FAQ',
  'faq.delete': 'Deleted a FAQ',
  'export.newsletter': 'Exported the newsletter',
  'settings.general': 'Changed the general settings',
  'settings.fees': 'Changed add-on fees',
  'settings.tax': 'Changed tax',
  'settings.cities': 'Changed service cities',
  'shipping.create': 'Added a shipping method',
  'shipping.change': 'Changed a shipping method',
  'shipping.order': 'Reordered shipping methods',
  'shipping.delete': 'Deleted a shipping method',
  'coupon.create': 'Added a coupon',
  'coupon.change': 'Changed a coupon',
  'coupon.delete': 'Deleted a coupon',
} as const;

const oneOf = <T extends string>(labels: Record<T, string>) => (value: unknown): T => {
  if (typeof value !== 'string' || !Object.hasOwn(labels, value)) throw unexpected();
  return value as T;
};
const asStatus = oneOf(STATUS_LABELS);
const asPayment = oneOf(PAYMENT_LABELS);
const asMoney = oneOf(MONEY_LABELS);
const asDue = oneOf(DUE_LABELS);
const asRole = oneOf(ROLE_LABELS);

// --- Dates are India's, wherever the administrator is ---

const dated = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options });
  return (iso: string) => format.format(new Date(iso));
};
export const showDate = dated({ dateStyle: 'medium' });
export const showTime = dated({ dateStyle: 'medium', timeStyle: 'short' });
/** Such as 2026-12-03. */
export const todayInIndia = (now = new Date()) => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

// --- Lists ---

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

export const parsePage = <T>(parse: (item: unknown) => T) => (value: unknown): Page<T> => {
  const r = new Reader(value);
  return { items: r.list('items', parse), total: r.number('total'), page: r.number('page'), pageCount: r.number('pageCount') };
};

export interface OrderRow {
  number: string;
  customer: string;
  phone: string;
  placedAt: string;
  total: number;
  paid: number;
  currency: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  status: Status;
}

export function parseOrderRow(value: unknown): OrderRow {
  const r = new Reader(value);
  return {
    number: r.string('number'), customer: r.string('customer'), phone: r.string('phone'), placedAt: r.string('placedAt'), total: r.number('total'),
    paid: r.number('paid'), currency: r.string('currency'), paymentStatus: asPayment(r.string('paymentStatus')),
    paymentMethod: asMethod(r.nullable('paymentMethod', asString)), status: asStatus(r.string('status')),
  };
}

export interface MissedRow {
  number: string;
  customer: string;
  phone: string;
  createdAt: string;
  total: number;
  currency: string;
  quantity: number;
  state: 'pending' | 'expired';
  paymentFailed: boolean;
  products: string;
}

export function parseMissed(value: unknown): MissedRow {
  const r = new Reader(value);
  const lines = r.list('lines', (line) => {
    const l = new Reader(line);
    return `${l.number('quantity')} × ${l.string('name')}`;
  });
  const state = r.string('state');
  if (state !== 'pending' && state !== 'expired') throw unexpected();
  return {
    number: r.string('number'), customer: r.string('customer'), phone: r.string('phone'), createdAt: r.string('createdAt'), total: r.number('total'),
    currency: r.string('currency'), quantity: r.number('quantity'), state, paymentFailed: r.boolean('paymentFailed'), products: lines.join(', '),
  };
}

export interface Refund {
  amount: number;
  status: RefundStatus;
  attempt: number;
  error: string | null;
}

const parseRefund = (value: unknown): Refund => {
  const r = new Reader(value);
  return {
    amount: r.number('amount'), status: oneOf(REFUND_LABELS)(r.string('status')), attempt: r.number('attempt'), error: r.nullable('error', asString),
  };
};
export const parseRefundAnswer = (value: unknown): Refund | null => (value === null ? null : parseRefund(value));

export interface Payment {
  id: string;
  amount: number;
  amountRefunded: number;
  currency: string;
  status: MoneyStatus;
  refundDue: Due | null;
  isCharge: boolean;
  refund: Refund | null;
}

function parsePayment(value: unknown): Payment {
  const r = new Reader(value);
  return {
    id: r.string('id'), amount: r.number('amount'), amountRefunded: r.number('amountRefunded'), currency: r.string('currency'),
    status: asMoney(r.string('status')), refundDue: r.nullable('refundDue', asDue), isCharge: r.boolean('isCharge'),
    refund: r.nullable('refund', parseRefund),
  };
}

export type Transaction = Payment & { order: string | null; createdAt: string };

export function parseTransaction(value: unknown): Transaction {
  const r = new Reader(value);
  return { ...parsePayment(value), order: r.nullable('order', asString), createdAt: r.string('createdAt') };
}

export interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  blocked: boolean;
  joined: string;
  orders: number;
}

export function parseCustomer(value: unknown): CustomerRow {
  const r = new Reader(value);
  return {
    id: r.string('id'), name: r.string('name'), phone: r.string('phone'), blocked: r.boolean('blocked'), joined: r.string('joined'), orders: r.number('orders'),
  };
}

export interface Administrator {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export function parseAdministrator(value: unknown): Administrator {
  const r = new Reader(value);
  return { id: r.string('id'), name: r.string('name'), email: r.string('email'), role: asRole(r.string('role')), active: r.boolean('active') };
}
export const parseAdministrators = (value: unknown) => new Reader(value).list('items', parseAdministrator);
export const parseInvited = (value: unknown) => new Reader(value).boolean('invited');

export interface AuditRow {
  id: string;
  at: string;
  admin: string;
  action: string;
  target: string | null;
  details: string;
}

export function parseAudit(value: unknown): AuditRow {
  const r = new Reader(value);
  const details = r.list('details', (detail) => {
    const d = new Reader(detail);
    return `${d.string('name')}: ${d.string('value')}`;
  });
  return {
    id: r.string('id'), at: r.string('at'), admin: r.string('admin'), action: r.string('action'), target: r.nullable('target', asString),
    details: details.join(', '),
  };
}

// --- One order ---

export interface Order {
  number: string;
  version: string;
  createdAt: string;
  placedAt: string | null;
  status: Status | null;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  lines: {
    name: string; sku: string; colour: string; size: string; image: string | null; price: number; addOns: { label: string; fee: number }[]; quantity: number; lineTotal: number;
  }[];
  summary: { subtotal: number; discount: number; tax: { label: string; amount: number } | null; shipping: number; total: number };
  currency: string;
  coupon: string | null;
  fulfilment: { type: string; name: string; time: string };
  address: { recipient: string; phone: string; address: string; city: string; state: string; pin: string };
  contact: { name: string; phone: string; email: string };
  tracking: string;
  history: { at: string; status: Status | null; payment: PaymentStatus; by: string | null }[];
  next: Status[];
  payments: Payment[];
}

export function parseOrder(value: unknown): Order {
  const r = new Reader(value);
  return {
    number: r.string('number'), version: r.string('version'), createdAt: r.string('createdAt'), placedAt: r.nullable('placedAt', asString),
    status: r.nullable('status', asStatus), paymentStatus: asPayment(r.string('paymentStatus')),
    paymentMethod: asMethod(r.nullable('paymentMethod', asString)),
    lines: r.list('lines', (line) => {
      const l = new Reader(line);
      return {
        name: l.string('name'), sku: l.string('sku'), colour: l.string('colour'), size: l.string('size'),
        image: l.nullable('image', asString), price: l.number('price'),
        quantity: l.number('quantity'), lineTotal: l.number('lineTotal'),
        addOns: l.list('addOns', (addOn) => {
          const a = new Reader(addOn);
          return { label: a.string('label'), fee: a.number('fee') };
        }),
      };
    }),
    summary: r.object('summary', (s) => ({
      subtotal: s.number('subtotal'), discount: s.number('discount'), shipping: s.number('shipping'), total: s.number('total'),
      tax: s.nullable('tax', (tax) => {
        const t = new Reader(tax);
        return { label: t.string('label'), amount: t.number('amount') };
      }),
    })),
    currency: r.string('currency'), coupon: r.nullable('coupon', asString),
    fulfilment: r.object('fulfilment', (f) => ({ type: f.string('type'), name: f.string('name'), time: f.string('time') })),
    address: r.object('address', (a) => ({
      recipient: a.string('recipient'), phone: a.string('phone'), address: a.string('address'), city: a.string('city'), state: a.string('state'), pin: a.string('pin'),
    })),
    contact: r.object('contact', (c) => ({ name: c.string('name'), phone: c.string('phone'), email: c.string('email') })),
    tracking: r.string('tracking'),
    history: r.list('history', (entry) => {
      const h = new Reader(entry);
      return { at: h.string('at'), status: h.nullable('status', asStatus), payment: asPayment(h.string('payment')), by: h.nullable('by', asString) };
    }),
    next: r.list('next', asStatus),
    payments: r.list('payments', parsePayment),
  };
}

// --- Dashboard ---

export interface Dashboard {
  from: string;
  to: string;
  currency: string;
  volume: number;
  refunded: number;
  revenue: number;
  orders: number;
  pieces: number;
  products: number;
  totalProducts: number;
  soldToday: number;
  soldTodayPieces: number;
  soldTodayOrders: number;
  customers: number;
  newCustomers: number;
  days: { day: string; orders: number; revenue: number }[];
  topProducts: { name: string; pieces: number; amount: number }[];
  recentOrders: OrderRow[];
  refundsDue: { count: number; amount: number };
}

export function parseDashboard(value: unknown): Dashboard {
  const r = new Reader(value);
  return {
    from: r.string('from'), to: r.string('to'), currency: r.string('currency'), volume: r.number('volume'), refunded: r.number('refunded'),
    revenue: r.number('revenue'), orders: r.number('orders'), pieces: r.number('pieces'), products: r.number('products'),
    totalProducts: r.number('totalProducts'), soldToday: r.number('soldToday'), soldTodayPieces: r.number('soldTodayPieces'),
    soldTodayOrders: r.number('soldTodayOrders'),
    customers: r.number('customers'), newCustomers: r.number('newCustomers'),
    days: r.list('days', (day) => {
      const d = new Reader(day);
      return { day: d.string('day'), orders: d.number('orders'), revenue: d.number('revenue') };
    }),
    topProducts: r.list('topProducts', (product) => {
      const p = new Reader(product);
      return { name: p.string('name'), pieces: p.number('pieces'), amount: p.number('amount') };
    }),
    recentOrders: r.list('recentOrders', parseOrderRow),
    refundsDue: r.object('refundsDue', (d) => ({ count: d.number('count'), amount: d.number('amount') })),
  };
}
