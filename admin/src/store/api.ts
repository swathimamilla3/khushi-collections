import { asString, Reader, unexpected } from '@shared/api/parse';

export interface Picture {
  url: string;
  publicId: string;
}

export interface Settings {
  tagline: string;
  description: string;
  searchHints: string[];
  contact: { email: string; phone: string; address: string };
  social: { instagram: string; youtube: string; whatsapp: string };
  logo: Picture | null;
  footerLogo: Picture | null;
  favicon: Picture | null;
  addOnFees: { fallPico: number | null; underskirt: number | null };
  tax: { enabled: boolean; label: string; rate: number };
  serviceCities: string[];
  revision: number;
  store: { name: string; currency: string };
}

const asNumber = (value: unknown) => {
  if (typeof value !== 'number') throw unexpected();
  return value;
};
const picture = (value: unknown): Picture => {
  const r = new Reader(value);
  return { url: r.string('url'), publicId: r.string('publicId') };
};

export function parseSettings(value: unknown): Settings {
  const r = new Reader(value);
  return {
    tagline: r.string('tagline'),
    description: r.string('description'),
    searchHints: r.list('searchHints', asString),
    contact: r.object('contact', (c) => ({ email: c.string('email'), phone: c.string('phone'), address: c.string('address') })),
    social: r.object('social', (s) => ({ instagram: s.string('instagram'), youtube: s.string('youtube'), whatsapp: s.string('whatsapp') })),
    logo: r.nullable('logo', picture),
    footerLogo: r.nullable('footerLogo', picture),
    favicon: r.nullable('favicon', picture),
    addOnFees: r.object('addOnFees', (f) => ({ fallPico: f.nullable('fallPico', asNumber), underskirt: f.nullable('underskirt', asNumber) })),
    tax: r.object('tax', (t) => ({ enabled: t.boolean('enabled'), label: t.string('label'), rate: t.number('rate') })),
    serviceCities: r.list('serviceCities', asString),
    revision: r.number('revision'),
    store: r.object('store', (s) => ({ name: s.string('name'), currency: s.string('currency') })),
  };
}

export interface ShippingMethod {
  id: string;
  name: string;
  cost: number;
  time: string;
  description: string;
  active: boolean;
  revision: number;
}

export function parseMethod(value: unknown): ShippingMethod {
  const r = new Reader(value);
  return {
    id: r.string('id'), name: r.string('name'), cost: r.number('cost'), time: r.string('time'), description: r.string('description'),
    active: r.boolean('active'), revision: r.number('revision'),
  };
}
export const parseMethods = (value: unknown) => new Reader(value).list('items', parseMethod);

export const COUPON_STATES = { working: 'Working', disabled: 'Disabled', scheduled: 'Scheduled', expired: 'Expired', 'used-up': 'Used up' } as const;
type CouponState = keyof typeof COUPON_STATES;

export interface Coupon {
  id: string;
  code: string;
  description: string;
  kind: 'percentage' | 'fixed';
  value: number;
  minOrder: number;
  maxUses: number | null;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  audience: 'regular' | 'welcome';
  listed: boolean;
  uses: number;
  revision: number;
  state: CouponState;
}

export function parseCoupon(value: unknown): Coupon {
  const r = new Reader(value);
  const state = r.string('state');
  if (!Object.hasOwn(COUPON_STATES, state)) throw unexpected();
  return {
    id: r.string('id'), code: r.string('code'), description: r.string('description'), kind: r.string('kind') === 'fixed' ? 'fixed' : 'percentage',
    value: r.number('value'), minOrder: r.number('minOrder'), maxUses: r.nullable('maxUses', asNumber), startsAt: r.string('startsAt'),
    endsAt: r.nullable('endsAt', asString), active: r.boolean('active'), audience: r.string('audience') === 'welcome' ? 'welcome' : 'regular',
    listed: r.boolean('listed'), uses: r.number('uses'), revision: r.number('revision'), state: state as CouponState,
  };
}

export interface PaymentStatus {
  provider: string;
  environment: string;
  currency: string;
  lastNotice: string | null;
}

export function parsePaymentStatus(value: unknown): PaymentStatus {
  const r = new Reader(value);
  return { provider: r.string('provider'), environment: r.string('environment'), currency: r.string('currency'), lastNotice: r.nullable('lastNotice', asString) };
}

// --- What is typed ---

/** A number with up to two decimals, in hundredths: rupees to paise, percent to its hundredths. Null when it is none. */
export function hundredths(raw: string, max: number): number | null {
  const typed = raw.trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(typed)) return null;
  const value = Math.round(Number(typed) * 100);
  return value <= max ? value : null;
}
export const typedHundredths = (value: number) => (value % 100 === 0 ? String(value / 100) : (value / 100).toFixed(2));

/** Times are India's, as everywhere in the admin panel. */
export const toIndia = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16);
export function fromIndia(local: string): string | null {
  const at = new Date(`${local}:00+05:30`);
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local) && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
}
