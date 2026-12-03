import { devStoreData } from './fixtures/dev-store';

export interface CategoryNode {
  name: string;
  slug: string;
  children?: readonly CategoryNode[];
}

export type SocialNetwork = 'instagram' | 'youtube' | 'whatsapp';

export interface StoreData {
  categories: readonly CategoryNode[];
  tagline?: string;
  description?: string;
  searchHints: readonly string[];
  social: Partial<Record<SocialNetwork, string>>;
  cartCount: number;
  wishlistCount: number;
  /** Resolves to the confirmation shown to the visitor. */
  subscribe?: (email: string) => Promise<string>;
}

export const emptyStoreData: StoreData = {
  categories: [],
  searchHints: [],
  social: {},
  cartCount: 0,
  wishlistCount: 0,
};

/** Production has no fixture data: later sections supply the real values. */
export const storeData: StoreData = import.meta.env.DEV ? devStoreData : emptyStoreData;
