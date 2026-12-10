import type { ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { objectId } from '../catalogue/fields.js';
import { ProductModel } from '../catalogue/product.model.js';
import { approvedStoreMatch } from '../catalogue/store-visibility.js';
import { cardsFor } from '../catalogue/product.service.js';
import { changeCustomerData } from '../customers/change.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { WishlistModel } from './cart.model.js';

export const MAX_WISHES = 200;

export async function readWishlist(customer: Types.ObjectId): Promise<string[]> {
  const list = await WishlistModel.findById(customer).lean();
  return (list?.products ?? []).map(String);
}

/** The newest are kept when the list is full. */
async function putFirst(customer: Types.ObjectId, ids: string[], session: ClientSession): Promise<void> {
  const list = await WishlistModel.findById(customer).session(session).lean();
  const all = [...new Set([...ids, ...(list?.products ?? []).map(String)])];
  await WishlistModel.replaceOne({ _id: customer }, { products: all.slice(0, MAX_WISHES) }, { upsert: true, session });
}

/** Safe to repeat. */
export async function addWish(customer: Types.ObjectId, productId: unknown): Promise<void> {
  const id = validate(objectId, productId);
  const storeMatch = await approvedStoreMatch();
  if (!(await ProductModel.exists({ _id: id, status: 'active', ...storeMatch }))) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  }
  await changeCustomerData(customer, (session) => putFirst(customer, [id], session));
}

export async function removeWish(customer: Types.ObjectId, productId: unknown): Promise<void> {
  const id = validate(objectId, productId);
  await WishlistModel.updateOne({ _id: customer }, { $pull: { products: id } });
}

/** Part of merging a guest's cart. */
export async function mergeWishes(customer: Types.ObjectId, ids: string[], session: ClientSession): Promise<void> {
  const storeMatch = await approvedStoreMatch();
  const found = await ProductModel.find({ _id: { $in: ids }, status: 'active', ...storeMatch }, '_id').session(session).lean();
  const real = new Set(found.map((p) => p._id.toHexString()));
  await putFirst(customer, ids.filter((id) => real.has(id)), session);
}

/** The products of a wishlist, in its order. Null for one that is not available. */
export async function wishedProducts(input: unknown) {
  const { ids } = validate(z.object({ ids: z.array(objectId).max(MAX_WISHES) }), input);
  const cards = new Map((await cardsFor(ids)).map((card) => [card.id, card]));
  return [...new Set(ids)].map((id) => ({ id, product: cards.get(id) ?? null }));
}

onCustomerDeletion(async ({ _id }, session) => {
  await WishlistModel.deleteOne({ _id }, { session });
});
