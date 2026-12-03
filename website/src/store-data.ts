import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { categoriesQuery, settingsQuery } from './api/store';
import { useBagLines, useWishlistIds } from './store/hooks';
import { devExtras } from './fixtures/dev-store';

export interface CategoryNode {
  name: string;
  slug: string;
  children: readonly CategoryNode[];
}

export type SocialNetwork = 'instagram' | 'youtube' | 'whatsapp';

export interface StoreExtras {
  /** Resolves to the confirmation shown to the visitor. */
  subscribe?: (email: string) => Promise<string>;
}

export interface StoreData extends StoreExtras {
  cartCount: number;
  wishlistCount: number;
  categories: readonly CategoryNode[];
  categoriesStatus: 'loading' | 'error' | 'ready';
  retryCategories: () => void;
  tagline?: string;
  description?: string;
  searchHints: readonly string[];
  social: Partial<Record<SocialNetwork, string>>;
}

/** Newsletter sign-up arrives with S11; production has none until then. */
const extras: StoreExtras = import.meta.env.DEV ? devExtras : {};

const none: readonly never[] = [];

export function useStoreData(): StoreData {
  const categories = useQuery(categoriesQuery);
  const cartCount = useBagLines().reduce((sum, line) => sum + line.quantity, 0);
  const wishlistCount = useWishlistIds().length;
  const settings = useQuery(settingsQuery);
  const { data, isPending, isError, refetch } = categories;
  return useMemo(
    () => ({
      ...extras,
      cartCount,
      wishlistCount,
      categories: data ?? none,
      categoriesStatus: data ? 'ready' : isPending ? 'loading' : isError ? 'error' : 'ready',
      retryCategories: () => void refetch(),
      tagline: settings.data?.tagline,
      description: settings.data?.description,
      searchHints: settings.data?.searchHints ?? none,
      social: settings.data?.social ?? {},
    }),
    [data, isPending, isError, refetch, settings.data, cartCount, wishlistCount],
  );
}
