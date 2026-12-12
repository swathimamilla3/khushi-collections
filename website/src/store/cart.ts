import { apiRequest, errorText } from '@shared/api/client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { type Cart, EMPTY_CART, parseCart } from '../api/cart';
import { useSession } from '../account/session';
import { type AddResult, bag, type BagLine } from './bag';
import { guestCoupon } from './guest';
import { useBagLines } from './hooks';
import { notifyTabs } from './tabs';

/** By customer, so that another account on this device never sees a cached cart. */
const keyOf = (phone: string) => ['account', phone, 'cart'];

/** What the server needs to know about a guest's cart. Never a price. */
const guestBody = (lines: readonly BagLine[], coupon: string | null) => ({
  lines: lines.map(({ variantId, quantity, addOns = [] }) => ({ variantId, quantity, addOns })),
  coupon,
});

const priceGuest = (lines: readonly BagLine[], coupon: string | null, signal?: AbortSignal) =>
  apiRequest('/cart/price', parseCart, { method: 'POST', body: guestBody(lines, coupon), ...(signal ? { signal } : {}) });

export const useGuestCoupon = () => useSyncExternalStore(guestCoupon.subscribe, guestCoupon.get);

/** The cart of whoever uses the page. While the session is unknown, what this browser keeps. */
export function useCart() {
  const session = useSession();
  const customer = session.data?.customer ?? null;
  const local = useBagLines();
  const coupon = useGuestCoupon();

  const own = useQuery({
    queryKey: keyOf(customer?.phone ?? ''),
    queryFn: ({ signal }) => apiRequest('/cart', parseCart, { signal }),
    enabled: customer !== null,
    staleTime: 30_000,
  });
  const guest = useQuery({
    queryKey: ['guest-cart', guestBody(local, coupon)],
    queryFn: ({ signal }) => priceGuest(local, coupon, signal),
    enabled: customer === null && !session.isPending && local.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const query = customer ? own : guest;
  const seen = new Map(local.map((l) => [l.variantId, l.seen ?? null]));
  const pricedGuest = guest.data && {
    ...guest.data,
    // The last answer may still hold a line that was removed.
    lines: guest.data.lines
      .filter((l) => seen.has(l.variantId))
      .map((l) => ({ ...l, seen: seen.get(l.variantId) ?? null })),
  };
  const data: Cart | undefined = customer
    ? own.data
    : session.isPending
      ? undefined
      : local.length === 0
        ? EMPTY_CART
        : pricedGuest;
  const lines: readonly { variantId: string; quantity: number; addOns?: readonly string[] }[] = customer
    ? (own.data?.lines ?? [])
    : local;
  // Only an answer for exactly these lines may replace the local count.
  const counted = customer ? own.data?.quantity : guest.isPlaceholderData ? undefined : guest.data?.quantity;
  return {
    data,
    lines,
    count: local.length === 0 && !customer ? 0 : (counted ?? lines.reduce((sum, l) => sum + l.quantity, 0)),
    isError: (session.isError && !session.data) || query.isError,
    isUpdating: query.isFetching,
    retry: () => {
      if (session.isError) void session.refetch();
      void query.refetch();
    },
  };
}

const REASONS: Record<Extract<AddResult, { ok: false }>['reason'], string> = {
  'out-of-stock': 'This option is out of stock.',
  limit: 'There is not enough stock for that quantity.',
  full: 'Your bag is full.',
};

interface Buyable {
  id: string;
  stock: number;
  price: number;
  name: string;
}

/** Null when it worked, else what to tell the customer. */
type Outcome = Promise<string | null>;

export function useCartActions() {
  const client = useQueryClient();
  const phone = useSession().data?.customer?.phone;

  const server = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Outcome => {
    const key = keyOf(phone ?? '');
    try {
      // An answer still on its way describes the cart before.
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, await apiRequest(`/cart${path}`, parseCart, { method, body }));
      notifyTabs('cart');
      return null;
    } catch (error) {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['session'] });
      return errorText(error);
    }
  };
  const local = (work: () => void): Outcome => {
    work();
    return Promise.resolve(null);
  };

  return {
    add: (variant: Buyable, quantity: number, addOns: readonly string[]): Outcome => {
      if (phone) return server('POST', '/lines', { variantId: variant.id, quantity, addOns });
      const extra = { ...(addOns.length > 0 || bag.quantityOf(variant.id) > 0 ? { addOns } : {}), seen: { name: variant.name, price: variant.price } };
      const result = bag.add(variant, quantity, extra);
      return Promise.resolve(result.ok ? null : REASONS[result.reason]);
    },
    change: (variantId: string, quantity: number, addOns: readonly string[]): Outcome =>
      phone
        ? server('PUT', `/lines/${variantId}`, { quantity, addOns })
        : local(() => bag.change(variantId, { quantity, addOns })),
    remove: (variantId: string): Outcome =>
      phone ? server('DELETE', `/lines/${variantId}`) : local(() => bag.remove(variantId)),
    acceptPrices: (cart: Cart): Outcome =>
      phone
        ? server('POST', '/accept-prices')
        : local(() => {
            for (const { variantId, item } of cart.lines) {
              if (item) bag.change(variantId, { seen: { name: item.name, price: item.price } });
            }
          }),
    applyCoupon: async (input: string): Outcome => {
      const code = input.trim().toUpperCase();
      if (phone) return server('PUT', '/coupon', { code });
      try {
        const { coupon } = await priceGuest(bag.lines(), code);
        // A code that only needs sign-in is kept for then.
        if (coupon?.problem && coupon.problem.code !== 'SIGN_IN') return coupon.problem.message;
        guestCoupon.set(code);
        return null;
      } catch (error) {
        return errorText(error);
      }
    },
    removeCoupon: (): Outcome => (phone ? server('DELETE', '/coupon') : local(() => guestCoupon.set(null))),
    setUseWallet: (use: boolean): Outcome => (phone ? server('PUT', '/wallet', { use }) : Promise.resolve(null)),
  };
}
