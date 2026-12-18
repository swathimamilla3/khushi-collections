import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';
import { ApiError, apiRequest } from '@shared/api/client';
import { asString, Reader } from '@shared/api/parse';

export interface ImageData {
  url: string;
  alt: string;
}

export interface Rating {
  average: number;
  count: number;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  fabric: string;
  price: number;
  mrp: number;
  flags: string[];
  rating: Rating;
  image: ImageData | null;
  inStock: boolean;
}

export interface ProductPage {
  items: ProductSummary[];
  page: number;
  total: number;
  pageCount: number;
}

export interface Variant {
  id: string;
  colour: { name: string; hex: string } | null;
  size: string;
  sku: string;
  price: number;
  mrp: number;
  stock: number;
  image: string | null;
}

export interface AddOn {
  id: string;
  label: string;
  fee: number;
}

export function parseAddOn(value: unknown): AddOn {
  const r = new Reader(value);
  return { id: r.string('id'), label: r.string('label'), fee: r.number('fee') };
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  brand: string;
  description: string;
  categories: { name: string; slug: string }[];
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  images: ImageData[];
  videoUrl: string | null;
  rating: Rating;
  variants: Variant[];
  addOns: AddOn[];
}

export const parseImage = (value: unknown): ImageData => {
  const r = new Reader(value);
  return { url: r.string('url'), alt: r.string('alt') };
};

const parseRating = (r: Reader): Rating => ({ average: r.number('average'), count: r.number('count') });

export function parseSummary(value: unknown): ProductSummary {
  const r = new Reader(value);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    fabric: r.string('fabric'),
    price: r.number('price'),
    mrp: r.number('mrp'),
    flags: r.list('flags', asString),
    rating: r.object('rating', parseRating),
    image: r.nullable('image', parseImage),
    inStock: r.boolean('inStock'),
  };
}

function parsePage(value: unknown): ProductPage {
  const r = new Reader(value);
  return {
    items: r.list('items', parseSummary),
    page: r.number('page'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseVariant(value: unknown): Variant {
  const r = new Reader(value);
  return {
    id: r.string('id'),
    colour: r.nullable('colour', (c) => {
      const colour = new Reader(c);
      return { name: colour.string('name'), hex: colour.string('hex') };
    }),
    size: r.string('size'),
    sku: r.string('sku'),
    price: r.number('price'),
    mrp: r.number('mrp'),
    stock: r.number('stock'),
    image: r.nullable('image', asString),
  };
}

function parseDetail(value: unknown): ProductDetail {
  const r = new Reader(value);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    brand: r.string('brand'),
    description: r.string('description'),
    categories: r.list('categories', (item) => {
      const c = new Reader(item);
      return { name: c.string('name'), slug: c.string('slug') };
    }),
    fabric: r.string('fabric'),
    zariType: r.string('zariType'),
    sareeLength: r.string('sareeLength'),
    blouseLength: r.string('blouseLength'),
    hasBlousePiece: r.boolean('hasBlousePiece'),
    images: r.list('images', parseImage),
    videoUrl: r.nullable('videoUrl', asString),
    rating: r.object('rating', parseRating),
    variants: r.list('variants', parseVariant),
    addOns: r.list('addOns', parseAddOn),
  };
}

const fetchPage = (query: string, signal: AbortSignal) =>
  apiRequest(`/products?${query}`, parsePage, { signal });

/** `query` is an API query string, so equal filters share one cache entry. */
export const productListQuery = (query: string) =>
  queryOptions({
    queryKey: ['products', query],
    queryFn: ({ signal }) => fetchPage(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

/**
 * Infinite-scroll listing. `base` is the API query string without `page`
 * (from `apiQueryBase`); each page is fetched by appending `&page=N`.
 */
export const productListInfiniteQuery = (base: string) =>
  infiniteQueryOptions({
    queryKey: ['products-infinite', base],
    queryFn: ({ pageParam, signal }) => fetchPage(`${base}&page=${pageParam}`, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pageCount ? last.page + 1 : undefined),
    staleTime: 30_000,
  });

export const productRowQuery = (flag: string) => {
  // Pull a wider pool than we show so each rail can shuffle to a distinct order.
  const query = new URLSearchParams({ flag, pageSize: '24' }).toString();
  return queryOptions({
    queryKey: ['products', query],
    queryFn: ({ signal }) => fetchPage(query, signal),
    staleTime: 30_000,
  });
};

export const suggestionsQuery = (term: string) => {
  const query = new URLSearchParams({ search: term, pageSize: '6' }).toString();
  return queryOptions({
    queryKey: ['products', query],
    queryFn: ({ signal }) => fetchPage(query, signal),
    staleTime: 30_000,
  });
};

export const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ['product', slug],
    queryFn: ({ signal }) => apiRequest(`/products/${encodeURIComponent(slug)}`, parseDetail, { signal }),
    staleTime: 30_000,
  });

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
