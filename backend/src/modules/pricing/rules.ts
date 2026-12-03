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
