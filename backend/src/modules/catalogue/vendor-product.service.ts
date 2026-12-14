import type { Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import type { Note } from '../audit/audit.js';
import type { Logger } from '../../logger.js';
import type { StorageAdapter } from '../media/storage.js';
import {
  archiveAdminProduct,
  createAdminProduct,
  deleteOrArchiveAdminProduct,
  getAdminProduct,
  listAdminProducts,
  updateAdminProduct,
} from './admin-product.service.js';
import { objectId } from './fields.js';
import { ProductModel } from './product.model.js';

/** A vendor may only touch products their own store owns. */
async function ownOrFail(storeId: Types.ObjectId | string, id: string): Promise<string> {
  const productId = validate(objectId, id);
  if (!(await ProductModel.exists({ _id: productId, store: storeId }))) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  }
  return productId;
}

export function vendorCreateProduct(
  storeId: Types.ObjectId | string,
  input: unknown,
  storage?: StorageAdapter,
  note?: Note,
) {
  return createAdminProduct(input, storage, note, storeId);
}

/** The store filter is forced to the vendor's own store, whatever the request asks for. */
export function vendorListProducts(storeId: Types.ObjectId | string, query: unknown) {
  const base = query && typeof query === 'object' ? (query as Record<string, unknown>) : {};
  return listAdminProducts({ ...base, store: String(storeId) });
}

export async function vendorGetProduct(storeId: Types.ObjectId | string, id: string) {
  await ownOrFail(storeId, id);
  return getAdminProduct(id);
}

export async function vendorUpdateProduct(
  storeId: Types.ObjectId | string,
  id: string,
  input: unknown,
  storage?: StorageAdapter,
  logger?: Logger,
  note?: Note,
) {
  await ownOrFail(storeId, id);
  return updateAdminProduct(id, input, storage, logger, note);
}

export async function vendorArchiveProduct(
  storeId: Types.ObjectId | string,
  id: string,
  input?: unknown,
  note?: Note,
) {
  await ownOrFail(storeId, id);
  return archiveAdminProduct(id, input, note);
}

export async function vendorDeleteProduct(
  storeId: Types.ObjectId | string,
  id: string,
  storage?: StorageAdapter,
  logger?: Logger,
  note?: Note,
) {
  await ownOrFail(storeId, id);
  return deleteOrArchiveAdminProduct(id, storage, logger, note);
}

export async function vendorUpdateProductStatus(
  storeId: Types.ObjectId | string,
  id: string,
  input: unknown,
) {
  await ownOrFail(storeId, id);
  const { status } = validate(z.object({ status: z.enum(['draft', 'active', 'inactive', 'archived']) }), input);
  const updated = await ProductModel.findOneAndUpdate(
    { _id: id, store: storeId },
    { $set: { status }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  return getAdminProduct(id);
}
