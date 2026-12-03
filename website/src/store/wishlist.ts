import { createStored } from './local-list';

/** A guest's wishlist. */
export interface Wishlist {
  productIds: () => readonly string[];
  toggle: (productId: string) => void;
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
}

const MAX = 200;
const ID = /^[0-9a-f]{24}$/;

export const parseIds = (data: unknown): readonly string[] =>
  Array.isArray(data)
    ? [...new Set((data as unknown[]).filter((v): v is string => typeof v === 'string' && ID.test(v)))].slice(0, MAX)
    : [];

const stored = createStored('store.wishlist', parseIds);

export const wishlist: Wishlist = {
  productIds: () => stored.get(),
  clear: () => stored.set([]),
  subscribe: (listener) => stored.subscribe(listener),
  toggle(productId) {
    const ids = stored.get();
    // The newest is kept when the list is full.
    stored.set(
      ids.includes(productId) ? ids.filter((id) => id !== productId) : [productId, ...ids].slice(0, MAX),
    );
  },
};
