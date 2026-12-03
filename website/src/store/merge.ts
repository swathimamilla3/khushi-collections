import { ApiError, apiRequest } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import { useToast } from '@shared/ui/toast-context';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useSession } from '../account/session';
import { hasGuestData, pending, takeGuestData } from './guest';
import { useBagLines, useWishlistIds } from './hooks';
import { notifyTabs } from './tabs';

const parseMerged = (data: unknown) => new Reader(data).boolean('reduced');

let failed = false;
const listeners = new Set<() => void>();
function setFailed(value: boolean) {
  failed = value;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether the items from before sign-in are still waiting. */
export const useMergeFailed = () => useSyncExternalStore(subscribe, () => failed);

// One at a time in this tab, and where the browser can, across tabs.
let queue: Promise<unknown> = Promise.resolve();
function alone<T>(work: () => Promise<T>): Promise<T> {
  const locked = () =>
    'locks' in navigator ? (navigator.locks.request('store.merge', work) as Promise<T>) : work();
  const result = queue.then(locked, locked);
  queue = result.catch(() => undefined);
  return result;
}

/** Sends what this browser kept. Repeating it is safe: the server takes each id once. */
async function sendAll(): Promise<{ sent: boolean; reduced: boolean }> {
  let sent = false;
  let reduced = false;
  for (let data = takeGuestData(); data; data = takeGuestData()) {
    const body = {
      ...data,
      lines: data.lines.map(({ variantId, quantity, addOns = [] }) => ({ variantId, quantity, addOns })),
    };
    try {
      reduced = (await apiRequest('/cart/merge', parseMerged, { method: 'POST', body })) || reduced;
      sent = true;
    } catch (error) {
      // What the server cannot read now it will never read.
      if (!(error instanceof ApiError && error.code === 'VALIDATION_FAILED')) throw error;
    }
    // Signing out meanwhile may already have cleared it, or another tab may have replaced it.
    if (pending.get()?.id === data.id) pending.set(null);
  }
  return { sent, reduced };
}

export function useMerge(): () => Promise<void> {
  const client = useQueryClient();
  const toast = useToast();
  return useCallback(async () => {
    try {
      const { sent, reduced } = await alone(sendAll);
      setFailed(false);
      if (!sent) return;
      await client.invalidateQueries({ queryKey: ['account'] });
      notifyTabs('cart');
      if (reduced) toast('Some items in your bag were reduced to what is available.');
    } catch (error) {
      setFailed(true);
      if (error instanceof ApiError && error.status === 401) void client.invalidateQueries({ queryKey: ['session'] });
    }
  }, [client, toast]);
}

/** After sign-in, moves what the guest collected into the customer's cart and wishlist. */
export function useGuestMerge(): void {
  const client = useQueryClient();
  const session = useSession();
  const phone = session.data?.customer?.phone;
  const merge = useMerge();
  const lines = useBagLines();
  const wishes = useWishlistIds();

  useEffect(() => {
    if (phone && hasGuestData()) void merge();
  }, [phone, lines, wishes, merge]);

  // However the session ended, also in another tab.
  const signedOut = session.isSuccess && !phone;
  useEffect(() => {
    if (!signedOut) return;
    setFailed(false);
    client.removeQueries({ queryKey: ['account'] });
  }, [signedOut, client]);
}
