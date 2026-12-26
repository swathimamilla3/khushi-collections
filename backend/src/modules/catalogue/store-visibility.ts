import type { Types } from 'mongoose';
import { StoreModel } from '../stores/store.model.js';

const CACHE_TTL_MS = 60_000;
let cachedIds: Types.ObjectId[] | null = null;
let cachedAt = 0;

export function invalidateApprovedStoresCache(): void {
  cachedIds = null;
  cachedAt = 0;
}

export async function approvedStoreIds(): Promise<Types.ObjectId[]> {
  const now = Date.now();
  if (process.env.NODE_ENV !== 'test' && cachedIds !== null && now - cachedAt < CACHE_TTL_MS) {
    return cachedIds;
  }
  const approved = await StoreModel.find({ status: 'approved' }, '_id').lean();
  const ids = approved.map((s) => s._id);
  if (process.env.NODE_ENV !== 'test') {
    cachedIds = ids;
    cachedAt = now;
  }
  return ids;
}

/** Matches only products belonging to an approved store (or legacy null-store products). */
export async function approvedStoreMatch(): Promise<Record<string, unknown>> {
  const ids = await approvedStoreIds();
  return { $or: [{ store: null }, { store: { $in: ids } }] };
}
