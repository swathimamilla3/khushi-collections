import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { subscribeNewsletter } from './api/content';
import { categoriesQuery, settingsQuery } from './api/store';
import { useCart } from './store/cart';
import { useWishlist } from './store/wishes';

export interface CategoryNode {
  name: string;
  slug: string;
  image?: string | null;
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
  logo: string;
  footerLogo: string;
}

/** What the store comes with. */
const DEFAULT_LOGO = '/images/brand-logo.webp';

const subscribe = (email: string) => subscribeNewsletter(email);

export const useStoreSettings = () => useQuery(settingsQuery);

export function useFavicon() {
  const favicon = useStoreSettings().data?.favicon;
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!favicon || !link) return;
    const before = link.href;
    link.removeAttribute('type');
    link.href = favicon;
    return () => {
      link.href = before;
    };
  }, [favicon]);
}

const none: readonly never[] = [];

export function useStoreData(): StoreData {
  const categories = useQuery(categoriesQuery);
  const cartCount = useCart().count;
  const wishlistCount = useWishlist().ids.length;
  const settings = useStoreSettings();
  const { data, isPending, isError, refetch } = categories;
  return useMemo(
    () => ({
      subscribe,
      cartCount,
      wishlistCount,
      categories: data ?? none,
      categoriesStatus: data ? 'ready' : isPending ? 'loading' : isError ? 'error' : 'ready',
      retryCategories: () => void refetch(),
      tagline: settings.data?.tagline,
      description: settings.data?.description,
      searchHints: settings.data?.searchHints ?? none,
      social: settings.data?.social ?? {},
      logo: settings.data?.logo ?? DEFAULT_LOGO,
      footerLogo: settings.data?.footerLogo ?? DEFAULT_LOGO,
    }),
    [data, isPending, isError, refetch, settings.data, cartCount, wishlistCount],
  );
}
