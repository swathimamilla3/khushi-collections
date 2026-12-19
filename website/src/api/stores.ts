import { queryOptions } from '@tanstack/react-query';
import { ApiError, apiRequest } from '@shared/api/client';
import { Reader } from '@shared/api/parse';

export interface PublicStore {
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  description: string;
  logoUrl: string;
  bannerUrl: string;
  productCount: number;
}

function parseStore(value: unknown): PublicStore {
  const r = new Reader(value);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    city: r.string('city'),
    state: r.string('state'),
    description: r.string('description'),
    logoUrl: r.string('logoUrl'),
    bannerUrl: r.string('bannerUrl'),
    productCount: r.number('productCount'),
  };
}

function parseList(value: unknown): PublicStore[] {
  const r = new Reader(value);
  return r.list('items', parseStore);
}

export const storesQuery = queryOptions({
  queryKey: ['stores'],
  queryFn: ({ signal }) => apiRequest('/stores', parseList, { signal }),
  staleTime: 300_000,
});

export const storeQuery = (slug: string) =>
  queryOptions({
    queryKey: ['store', slug],
    queryFn: ({ signal }) => apiRequest(`/stores/${encodeURIComponent(slug)}`, parseStore, { signal }),
    staleTime: 300_000,
  });

export const isStoreNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
