import type { Types } from 'mongoose';
import { StoreModel } from '../stores/store.model.js';

export async function approvedStoreIds(): Promise<Types.ObjectId[]> {
  const approved = await StoreModel.find({ status: 'approved' }, '_id').lean();
  return approved.map((s) => s._id);
}

/** Matches only products belonging to an approved store (or legacy null-store products). */
export async function approvedStoreMatch(): Promise<Record<string, unknown>> {
  const ids = await approvedStoreIds();
  return { $or: [{ store: null }, { store: { $in: ids } }] };
}
