import { apiRequest, errorText } from '@shared/api/client';
import { useToast } from '@shared/ui/toast-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSession } from '../account/session';
import { parseWishIds } from '../api/cart';
import { useWishlistIds } from './hooks';
import { notifyTabs } from './tabs';
import { wishlist } from './wishlist';

const keyOf = (phone: string) => ['account', phone, 'wishlist'];
const none: readonly string[] = [];

/** The wishlist of whoever uses the page. While the session is unknown, what this browser keeps. */
export function useWishlist() {
  const client = useQueryClient();
  const toast = useToast();
  const session = useSession();
  const phone = session.data?.customer?.phone;
  const local = useWishlistIds();
  const [busy, setBusy] = useState(false);
  const own = useQuery({
    queryKey: keyOf(phone ?? ''),
    queryFn: ({ signal }) => apiRequest('/wishlist', parseWishIds, { signal }),
    enabled: phone !== undefined,
    staleTime: 30_000,
  });
  const ids = phone ? (own.data ?? none) : local;

  const toggle = async (productId: string) => {
    if (!phone) {
      wishlist.toggle(productId);
      return;
    }
    const key = keyOf(phone);
    const method = ids.includes(productId) ? 'DELETE' : 'PUT';
    setBusy(true);
    try {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, await apiRequest(`/wishlist/${productId}`, parseWishIds, { method }));
      notifyTabs('wishlist');
    } catch (error) {
      toast(errorText(error), 'error');
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['session'] });
    } finally {
      setBusy(false);
    }
  };

  return {
    ids,
    toggle,
    busy,
    isPending: session.isPending || (phone !== undefined && own.isPending),
    isError: (session.isError && !session.data) || (phone !== undefined && own.isError && !own.data),
    retry: () => {
      if (session.isError) void session.refetch();
      if (phone) void own.refetch();
    },
  };
}
