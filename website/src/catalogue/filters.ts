import { paths } from '../route-map';
import { rupeesToPaise } from './price-bands';

export const FLAGS = [
  { value: 'bestseller', label: 'Bestsellers', badge: 'Bestseller' },
  { value: 'new-arrival', label: 'New Arrivals', badge: 'New' },
  { value: 'trending', label: 'Trending', badge: 'Trending' },
  { value: 'festive', label: 'Festive', badge: 'Festive' },
  { value: 'weekend-sale', label: 'Weekend Sale', badge: 'Weekend Sale' },
  { value: 'regular', label: 'Regular Collection', badge: null },
] as const;

export const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'popularity', label: 'Popularity' },
] as const;

export type Sort = (typeof SORTS)[number]['value'];

export interface Filters {
  search: string;
  category: string;
  /** Whole rupees as text, or empty. */
  minPrice: string;
  maxPrice: string;
  flags: string[];
  sort: Sort;
  page: number;
}

export const NO_FILTERS: Filters = {
  search: '', category: '', minPrice: '', maxPrice: '', flags: [], sort: 'newest', page: 1,
};

const MAX_PAGE = 10_000;

/** Reads the URL. Values that make no sense are ignored, so any link shows a page. */
export function readFilters(params: URLSearchParams): Filters {
  const price = (key: string) => {
    const value = params.get(key) ?? '';
    return rupeesToPaise(value) === null ? '' : String(Number(value));
  };
  let minPrice = price('minPrice');
  const maxPrice = price('maxPrice');
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) minPrice = '';
  const category = params.get('category') ?? '';
  const requested = params.getAll('flag').flatMap((value) => value.split(','));
  const sort = SORTS.find((s) => s.value === params.get('sort'));
  const page = params.get('page') ?? '';
  return {
    search: (params.get('search') ?? '').replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim().slice(0, 100).trim(),
    category: /^[a-z0-9]+(-[a-z0-9]+)*$/.test(category) && category.length <= 120 ? category : '',
    minPrice,
    maxPrice,
    flags: FLAGS.map((f) => f.value).filter((value) => requested.includes(value)),
    sort: sort?.value ?? 'newest',
    page: /^[1-9][0-9]{0,4}$/.test(page) ? Math.min(Number(page), MAX_PAGE) : 1,
  };
}

/** The shareable URL. Defaults are left out, so equal filters always give equal links. */
export function filtersPath(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.category) params.set('category', filters.category);
  if (filters.minPrice) params.set('minPrice', filters.minPrice);
  if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
  if (filters.flags.length > 0) params.set('flag', filters.flags.join(','));
  if (filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  const query = params.toString();
  return query ? `${paths.products}?${query}` : paths.products;
}

/** Query string without `page`, for infinite scrolling where the page is added per fetch. */
export function apiQueryBase(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.category) params.set('category', filters.category);
  const min = rupeesToPaise(filters.minPrice);
  const max = rupeesToPaise(filters.maxPrice);
  if (min !== null) params.set('minPrice', String(min));
  if (max !== null) params.set('maxPrice', String(max));
  if (filters.flags.length > 0) params.set('flag', filters.flags.join(','));
  params.set('sort', filters.sort);
  params.set('pageSize', '24');
  return params.toString();
}

export function apiQuery(filters: Filters): string {
  const params = new URLSearchParams(apiQueryBase(filters));
  params.set('page', String(filters.page));
  return params.toString();
}

export const hasFilters = (filters: Filters) =>
  filtersPath({ ...filters, page: 1, sort: 'newest' }) !== paths.products;
