import { isRecord } from '@shared/api/client';
import { bag, type BagLine, parseLines } from './bag';
import { createStored } from './local-list';
import { parseIds, wishlist } from './wishlist';

const CODE = /^[A-Z0-9][A-Z0-9_-]{2,29}$/;
const parseCode = (data: unknown) => (typeof data === 'string' && CODE.test(data) ? data : null);

/** The guest's coupon code. */
export const guestCoupon = createStored<string | null>('store.coupon', parseCode);

/** What is on its way from this browser into a customer's cart. The server takes each id once. */
export interface Pending {
  id: string;
  lines: readonly BagLine[];
  wishlist: readonly string[];
  coupon: string | null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const pending = createStored<Pending | null>('store.pending', (data) =>
  isRecord(data) && typeof data.id === 'string' && UUID.test(data.id)
    ? { id: data.id, lines: parseLines(data.lines), wishlist: parseIds(data.wishlist), coupon: parseCode(data.coupon) }
    : null,
);

export const hasGuestData = () =>
  pending.get() !== null || bag.lines().length > 0 || wishlist.productIds().length > 0 || guestCoupon.get() !== null;

// Not crypto.randomUUID: that is missing on plain http addresses other than localhost.
export function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function clearLists(): void {
  bag.clear();
  wishlist.clear();
  guestCoupon.set(null);
}

/** Puts everything local aside under one id, or continues with what was put aside before. */
export function takeGuestData(): Pending | null {
  const waiting = pending.get();
  if (waiting || !hasGuestData()) return waiting;
  const taken = { id: uuid(), lines: bag.lines(), wishlist: wishlist.productIds(), coupon: guestCoupon.get() };
  pending.set(taken);
  clearLists();
  return taken;
}

export function clearGuest(): void {
  clearLists();
  pending.set(null);
}
