import { AppError } from '../../http/errors.js';
import { StoreModel } from '../stores/store.model.js';
import { ProductModel } from './product.model.js';

/** A store as the storefront shows it: only approved shops that have live products. */
export interface PublicStoreCard {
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

type StoreLean = {
  _id: import('mongoose').Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  address?: { city?: string; state?: string };
  logoUrl?: string;
  bannerUrl?: string;
};

const toCard = (s: StoreLean, productCount: number): PublicStoreCard => ({
  id: s._id.toHexString(),
  name: s.name,
  slug: s.slug,
  city: s.address?.city ?? '',
  state: s.address?.state ?? '',
  description: s.description ?? '',
  logoUrl: s.logoUrl ?? '',
  bannerUrl: s.bannerUrl ?? '',
  productCount,
});

/** Count active products per store for the given stores, in one query. */
async function activeCounts(ids: readonly import('mongoose').Types.ObjectId[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await ProductModel.aggregate<{ _id: import('mongoose').Types.ObjectId; n: number }>([
    { $match: { status: 'active', store: { $in: ids } } },
    { $group: { _id: '$store', n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

/**
 * Approved stores that have at least one live product, busiest first. The
 * storefront orders them further (e.g. by city) for its "nearest" / "popular" rows.
 */
export async function listPublicStores(): Promise<PublicStoreCard[]> {
  const stores = (await StoreModel.find(
    { status: 'approved' },
    'name slug description address logoUrl bannerUrl',
  ).lean()) as unknown as StoreLean[];
  const counts = await activeCounts(stores.map((s) => s._id));
  return stores
    .map((s) => toCard(s, counts.get(String(s._id)) ?? 0))
    .filter((s) => s.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount);
}

/** One approved store by slug, with its live-product count. 404 if it has none. */
export async function getPublicStore(storeSlug: unknown): Promise<PublicStoreCard> {
  const value = typeof storeSlug === 'string' ? storeSlug : '';
  const store = (await StoreModel.findOne(
    { slug: value, status: 'approved' },
    'name slug description address logoUrl bannerUrl',
  ).lean()) as unknown as StoreLean | null;
  if (!store) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  const count = await ProductModel.countDocuments({ status: 'active', store: store._id });
  if (count === 0) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  return toCard(store, count);
}

/** Resolves an approved store slug to its id for product filtering. 404 if unknown. */
export async function approvedStoreIdBySlug(storeSlug: string): Promise<import('mongoose').Types.ObjectId> {
  const store = await StoreModel.findOne({ slug: storeSlug, status: 'approved' }, '_id').lean();
  if (!store) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  return store._id;
}

/** The marketplace's own "house" store (Khushi Collections). Cached once found. */
const HOUSE_STORE_SLUG = 'khushi-collections';
let houseStoreIdCache: import('mongoose').Types.ObjectId | null | undefined;
export async function houseStoreId(): Promise<import('mongoose').Types.ObjectId | null> {
  if (houseStoreIdCache !== undefined) return houseStoreIdCache;
  const store = await StoreModel.findOne({ slug: HOUSE_STORE_SLUG }, '_id').lean();
  houseStoreIdCache = store?._id ?? null;
  return houseStoreIdCache;
}
