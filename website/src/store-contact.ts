/** Store contact numbers, shown across the site (footer, contact page, …). */
export interface StorePhone {
  /** Human-friendly form. */
  display: string;
  /** Dialable form for a tel: link. */
  tel: string;
}

export const STORE_PHONES: readonly StorePhone[] = [
  { display: '+91 77992 16029', tel: '+917799216029' },
  { display: '+91 90594 40200', tel: '+919059440200' },
];

export const STORE_EMAIL = 'support@kushicollections.com';
