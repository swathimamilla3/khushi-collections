import { asString, Reader, unexpected } from '@shared/api/parse';
import { type AddOn, parseAddOn, parseSummary, type ProductSummary } from './products';

export type LineProblem = 'unavailable' | 'out-of-stock' | 'quantity';

export interface CartItem {
  name: string;
  slug: string;
  sku: string;
  colour: string;
  size: string;
  image: string | null;
  price: number;
  mrp: number;
  stock: number;
  addOns: AddOn[];
}

export interface CartLine {
  variantId: string;
  quantity: number;
  addOns: string[];
  /** Null when it is no longer sold. */
  item: CartItem | null;
  counted: number;
  lineTotal: number;
  problem: LineProblem | null;
  /** What the customer last saw. */
  seen: { name: string; price: number } | null;
}

export interface CartCoupon {
  code: string;
  description: string;
  minOrder: number;
  problem: { code: string; message: string } | null;
}

export interface DiscountLine {
  key: string;
  label: string;
  amount: number;
}

export interface CartSummary {
  mrpTotal: number;
  savings: number;
  addOnTotal: number;
  subtotal: number;
  discount: number;
  /** Breakdown of the automatic discounts (Year End Sale, member, coupon) that make up `discount`. */
  discountLines: DiscountLine[];
  /** Khushi Wallet balance available (paise), and how much of it is applied to this order. */
  walletBalance: number;
  walletApplied: number;
  tax: { label: string; rate: number; amount: number } | null;
  shipping: number | null;
  total: number;
}

export interface Cart {
  lines: CartLine[];
  /** Pieces that are counted. */
  quantity: number;
  summary: CartSummary;
  coupon: CartCoupon | null;
  /** Whether the customer chose to spend their wallet coins. */
  useWallet: boolean;
}

const asNumber = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw unexpected();
  return value;
};

function asProblem(value: unknown): LineProblem {
  if (value === 'unavailable' || value === 'out-of-stock' || value === 'quantity') return value;
  throw unexpected();
}

function parseItem(value: unknown): CartItem {
  const r = new Reader(value);
  return {
    name: r.string('name'), slug: r.string('slug'), sku: r.string('sku'), colour: r.string('colour'), size: r.string('size'),
    image: r.nullable('image', asString), price: r.number('price'), mrp: r.number('mrp'), stock: r.number('stock'),
    addOns: r.list('addOns', parseAddOn),
  };
}

function parseLine(value: unknown): CartLine {
  const r = new Reader(value);
  return {
    variantId: r.string('variantId'),
    quantity: r.number('quantity'),
    addOns: r.list('addOns', asString),
    item: r.nullable('item', parseItem),
    counted: r.number('counted'),
    lineTotal: r.number('lineTotal'),
    problem: r.nullable('problem', asProblem),
    seen: r.nullable('seen', (seen) => {
      const s = new Reader(seen);
      return { name: s.string('name'), price: s.number('price') };
    }),
  };
}

function parseCoupon(value: unknown): CartCoupon {
  const r = new Reader(value);
  return {
    code: r.string('code'),
    description: r.string('description'),
    minOrder: r.number('minOrder'),
    problem: r.nullable('problem', (problem) => {
      const p = new Reader(problem);
      return { code: p.string('code'), message: p.string('message') };
    }),
  };
}

export function parseSummaryObject(s: Reader): CartSummary {
  return {
    mrpTotal: s.number('mrpTotal'),
    savings: s.number('savings'),
    addOnTotal: s.number('addOnTotal'),
    subtotal: s.number('subtotal'),
    discount: s.number('discount'),
    discountLines: s.nullable('discountLines', (v) => (Array.isArray(v) ? v.map(parseDiscountLine) : [])) ?? [],
    walletBalance: s.nullable('walletBalance', asNumber) ?? 0,
    walletApplied: s.nullable('walletApplied', asNumber) ?? 0,
    total: s.number('total'),
    shipping: s.nullable('shipping', asNumber),
    tax: s.nullable('tax', (tax) => {
      const t = new Reader(tax);
      return { label: t.string('label'), rate: t.number('rate'), amount: t.number('amount') };
    }),
  };
}

function parseDiscountLine(value: unknown): DiscountLine {
  const r = new Reader(value);
  return { key: r.string('key'), label: r.string('label'), amount: r.number('amount') };
}

export function parseCart(value: unknown): Cart {
  const r = new Reader(value);
  return {
    lines: r.list('lines', parseLine),
    quantity: r.number('quantity'),
    summary: r.object('summary', parseSummaryObject),
    coupon: r.nullable('coupon', parseCoupon),
    useWallet: r.nullable('useWallet', (v) => v === true) ?? false,
  };
}

export const EMPTY_CART: Cart = {
  lines: [],
  quantity: 0,
  summary: {
    mrpTotal: 0, savings: 0, addOnTotal: 0, subtotal: 0, discount: 0, discountLines: [],
    walletBalance: 0, walletApplied: 0, tax: null, shipping: null, total: 0,
  },
  coupon: null,
  useWallet: false,
};

export interface PublicCoupon {
  code: string;
  description: string;
  kind: string;
  value: number;
  minOrder: number;
}

export function parseCoupons(value: unknown): PublicCoupon[] {
  return new Reader(value).list('items', (item) => {
    const r = new Reader(item);
    return {
      code: r.string('code'), description: r.string('description'), kind: r.string('kind'),
      value: r.number('value'), minOrder: r.number('minOrder'),
    };
  });
}

export interface Wish {
  id: string;
  /** Null when it is no longer sold. */
  product: ProductSummary | null;
}

export function parseWishes(value: unknown): Wish[] {
  return new Reader(value).list('items', (item) => {
    const r = new Reader(item);
    return { id: r.string('id'), product: r.nullable('product', parseSummary) };
  });
}

export const parseWishIds = (value: unknown): string[] => new Reader(value).list('ids', asString);
