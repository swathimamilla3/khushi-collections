import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { categoriesQuery, settingsQuery } from './api/store';
import { devExtras } from './fixtures/dev-store';

export interface CategoryNode {
  name: string;
  slug: string;
  children: readonly CategoryNode[];
}

export type SocialNetwork = 'instagram' | 'youtube' | 'whatsapp';

export interface StoreExtras {
  cartCount: number;
  wishlistCount: number;
  /** Resolves to the confirmation shown to the visitor. */
  subscribe?: (email: string) => Promise<string>;
}

export interface StoreData extends StoreExtras {
  categories: readonly CategoryNode[];
  categoriesStatus: 'loading' | 'error' | 'ready';
  retryCategories: () => void;
  tagline?: string;
  description?: string;
  searchHints: readonly string[];
  social: Partial<Record<SocialNetwork, string>>;
}

/** Counts arrive with S06 and newsletter sign-up with S11; production has neither until then. */
const extras: StoreExtras = import.meta.env.DEV ? devExtras : { cartCount: 0, wishlistCount: 0 };

const none: readonly never[] = [];

export function useStoreData(): StoreData {
  const categories = useQuery(categoriesQuery);
  const settings = useQuery(settingsQuery);
  const { data, isPending, isError, refetch } = categories;
  return useMemo(
    () => ({
      ...extras,
      categories: data ?? none,
      categoriesStatus: data ? 'ready' : isPending ? 'loading' : isError ? 'error' : 'ready',
      retryCategories: () => void refetch(),
      tagline: settings.data?.tagline,
      description: settings.data?.description,
      searchHints: settings.data?.searchHints ?? none,
      social: settings.data?.social ?? {},
    }),
    [data, isPending, isError, refetch, settings.data],
  );
}
