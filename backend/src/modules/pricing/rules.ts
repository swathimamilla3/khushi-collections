/**
 * Every pricing rule, each in one place because the owner may change it.
 * All amounts are whole paise. Rates and percentages are whole hundredths of a percent.
 */

const FULL_RATE = 10_000n;

/** Rounds half up, without the limits of floating point. */
export const portion = (amount: number, rate: number) => Number((BigInt(amount) * BigInt(rate) * 2n + FULL_RATE) / (FULL_RATE * 2n));

export interface CouponTerms {
  kind: 'percentage' | 'fixed';
  /** Hundredths of a percent, or paise. */
  value: number;
}

/** A percentage is rounded. No discount exceeds the subtotal. */
export const discountFor = (subtotal: number, { kind, value }: CouponTerms) =>
  Math.min(subtotal, kind === 'percentage' ? portion(subtotal, value) : value);

/** Khushi Wallet coins may cover up to this share of the order total. Hundredths of a percent. */
export const WALLET_MAX_RATE = 2000; // 20%

/** The production defaults the "enable-year-end-sale" command writes to settings. */
export const MEMBER_RATE_DEFAULT = 1500; // 15%
export const YEAR_END_SLABS_DEFAULT = [
  { spend: 199900, save: 30000 }, // ₹1,999 → pay ₹1,699
  { spend: 299900, save: 60000 }, // ₹2,999 → pay ₹2,399
  { spend: 399900, save: 100000 }, // ₹3,999 → pay ₹2,999
  { spend: 599900, save: 140000 }, // ₹5,999 → pay ₹4,599
] as const;

export interface YearEndSlab {
  spend: number;
  save: number;
}

/** The flat saving of the highest Year End slab the subtotal reaches, else 0. */
export const yearEndSaveFor = (subtotal: number, slabs: readonly YearEndSlab[]): number => {
  let save = 0;
  for (const slab of slabs) if (subtotal >= slab.spend) save = Math.max(save, slab.save);
  return save;
};

export interface DiscountLine {
  key: 'year-end' | 'member' | 'coupon';
  label: string;
  amount: number;
}

export interface PromoTerms {
  /** 0 disables the member discount. Hundredths of a percent. Applies only when `member` is set. */
  memberRate: number;
  yearEndSlabs: readonly YearEndSlab[];
}

/**
 * Every automatic, non-wallet discount, stacked: Year End Sale slab, the member discount
 * (signed-in only) and the coupon. All off by default; turned on in settings. Capped so the
 * items never go below zero.
 */
export function autoDiscounts(
  subtotal: number,
  couponDiscount: number,
  member: boolean,
  promo: PromoTerms,
): { lines: DiscountLine[]; total: number } {
  const lines: DiscountLine[] = [];
  const yearEnd = yearEndSaveFor(subtotal, promo.yearEndSlabs);
  if (yearEnd > 0) lines.push({ key: 'year-end', label: 'Year End Sale', amount: yearEnd });
  if (member && promo.memberRate > 0) {
    const amount = portion(subtotal, promo.memberRate);
    if (amount > 0) lines.push({ key: 'member', label: `Member discount (${promo.memberRate / 100}%)`, amount });
  }
  if (couponDiscount > 0) lines.push({ key: 'coupon', label: 'Coupon', amount: couponDiscount });
  const total = Math.min(subtotal, lines.reduce((sum, l) => sum + l.amount, 0));
  return { lines, total };
}

/** How much wallet balance may be applied: up to WALLET_MAX_RATE of the (pre-wallet) total, and never more than held. */
export const walletRedeemable = (preWalletTotal: number, balance: number) =>
  Math.max(0, Math.min(balance, portion(preWalletTotal, WALLET_MAX_RATE), preWalletTotal));

export interface TaxTerms {
  enabled: boolean;
  rate: number;
}

/** On the subtotal before any discount. */
export const taxFor = (subtotal: number, { enabled, rate }: TaxTerms) => (enabled ? portion(subtotal, rate) : 0);

export type Fulfilment = { type: 'delivery'; methodCost: number } | { type: 'rapido' };

/** The cost of the method for every item. Delivery by Rapido adds nothing. */
export const shippingFor = (fulfilment: Fulfilment, quantity: number) =>
  fulfilment.type === 'rapido' ? 0 : fulfilment.methodCost * quantity;

interface Parts {
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
}

export const totalFor = ({ subtotal, tax, shipping, discount }: Parts) => Math.max(0, subtotal + tax + shipping - discount);
