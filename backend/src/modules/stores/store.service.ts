import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { multilineText, requiredText, text } from '../../validation/text.js';
import { adminEmail, adminPassword } from '../admins/admin.js';
import { hashPassword } from '../admins/password.js';
import { endAllSessions } from '../auth/session.js';
import { objectId, slugFrom } from '../catalogue/fields.js';
import { ProductModel } from '../catalogue/product.model.js';
import { removeUnreferencedMedia } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
import { OrderModel } from '../orders/order.model.js';
import { dayOf, endOf, startOf } from '../operations/query.js';
import {
  type Store,
  StoreModel,
  type StorePayout,
  type StoreStatus,
  storeProfileInput,
  storeRegistrationInput,
} from './store.model.js';

/** The store as the vendor and the public see it: never the password hash. */
export interface StoreView {
  id: string;
  name: string;
  slug: string;
  company: string;
  description: string;
  email: string;
  phone: string;
  address: Store['address'];
  logoUrl: string;
  logoPublicId: string | null;
  bannerUrl: string;
  bannerPublicId: string | null;
  status: StoreStatus;
  statusNote: string;
  commissionBps: number;
  productCount?: number;
  /** Bank / tax details — included only in the vendor's own view, never the admin or public one. */
  payout?: StorePayout;
  revision: number;
  createdAt: string;
}

/** Admin view of a store (never exposes passwords or payout/tax details). */
export type AdminStoreView = StoreView;

export function adminStoreView(store: Store): AdminStoreView {
  return storeView(store);
}

export function storeView(store: Store, productCount?: number): StoreView {
  return {
    id: store._id.toHexString(),
    name: store.name,
    slug: store.slug,
    company: store.company,
    description: store.description,
    email: store.email,
    phone: store.phone,
    address: store.address,
    logoUrl: store.logoUrl,
    logoPublicId: store.logoPublicId,
    bannerUrl: store.bannerUrl,
    bannerPublicId: store.bannerPublicId,
    status: store.status,
    statusNote: store.statusNote,
    commissionBps: store.commissionBps,
    ...(productCount !== undefined ? { productCount } : {}),
    revision: store.revision,
    createdAt: store.createdAt.toISOString(),
  };
}

const emptyPayout: StorePayout = {
  accountName: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  pan: '',
  gst: '',
  aadhaar: '',
};

/** The vendor's own view of their store: adds their private payout & tax details. */
export function vendorStoreView(store: Store, productCount?: number): StoreView {
  return { ...storeView(store, productCount), payout: { ...emptyPayout, ...store.payout } };
}

/** Builds a slug from the name that no other store uses. */
async function freeSlug(name: string): Promise<string> {
  const base = slugFrom(name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    if (!(await StoreModel.exists({ slug: candidate }))) return candidate;
  }
  return `${base}-${randomBytes(3).toString('hex')}`;
}

/** Self-service registration: the store starts pending until an admin approves it. */
export async function registerStore(input: unknown): Promise<StoreView> {
  const data = validate(storeRegistrationInput, input);
  const slug = await freeSlug(data.name);
  const created = await unique(
    'STORE_EMAIL_TAKEN',
    'A store with this email already exists',
    StoreModel.create({
      name: data.name,
      slug,
      company: data.company,
      description: data.description,
      email: data.email,
      passwordHash: await hashPassword(data.password),
      phone: data.phone,
      address: data.address,
      status: 'pending',
    }),
  );
  return storeView(created.toObject());
}

/** For the vendor sign-in flow only: includes the password hash. */
export function storeForLogin(email: string) {
  return StoreModel.findOne({ email: email.toLowerCase() }).select('+passwordHash').lean();
}

export async function storeById(id: Types.ObjectId | string): Promise<Store | null> {
  return StoreModel.findById(id).lean();
}

/** The vendor edits their own profile. Status, email and commission are not changed here. */
export async function updateStoreProfile(
  id: Types.ObjectId | string,
  input: unknown,
  storage?: StorageAdapter,
  logger?: Logger,
): Promise<StoreView> {
  const data = validate(storeProfileInput, input);
  const previous = await StoreModel.findById(id, 'logoPublicId bannerPublicId').lean();
  const nextLogoId = data.logoPublicId ?? null;
  const nextBannerId = data.bannerPublicId ?? null;
  const updated = await StoreModel.findOneAndUpdate(
    { _id: id, revision: data.revision },
    {
      $set: {
        name: data.name,
        company: data.company,
        phone: data.phone,
        address: data.address,
        payout: data.payout,
        description: data.description,
        logoUrl: data.logoUrl,
        logoPublicId: nextLogoId,
        bannerUrl: data.bannerUrl,
        bannerPublicId: nextBannerId,
      },
      $inc: { revision: 1 },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (await StoreModel.exists({ _id: id })) {
      throw new AppError(409, 'CONFLICT', 'This store was changed elsewhere. Reload and try again.');
    }
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  if (storage && previous) {
    const replaced: string[] = [];
    if (previous.logoPublicId && previous.logoPublicId !== nextLogoId) replaced.push(previous.logoPublicId);
    if (previous.bannerPublicId && previous.bannerPublicId !== nextBannerId) replaced.push(previous.bannerPublicId);
    if (replaced.length > 0) await removeUnreferencedMedia(storage, replaced, logger);
  }
  return vendorStoreView(updated);
}

// ---- Admin management ----

const adminListQuery = z.object({
  status: z.enum(['pending', 'approved', 'suspended']).optional(),
  search: text(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

const PAGE_SIZE = 20;

export async function listStores(query: unknown = {}) {
  const q = validate(adminListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    const rx = { $regex: q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [{ name: rx }, { company: rx }, { email: rx }];
  }
  const total = await StoreModel.countDocuments(filter);
  const stores = await StoreModel.find(filter)
    .sort({ createdAt: -1 })
    .skip((q.page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean();
  const storeIds = stores.map((s) => s._id);
  const counts = new Map<string, number>();
  if (storeIds.length > 0) {
    const rows = await ProductModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { store: { $in: storeIds } } },
      { $group: { _id: '$store', count: { $sum: 1 } } },
    ]);
    for (const row of rows) counts.set(row._id.toHexString(), row.count);
  }
  return {
    stores: stores.map((s) => storeView(s, counts.get(s._id.toHexString()) ?? 0)),
    total,
    page: q.page,
    pageSize: PAGE_SIZE,
  };
}

/** Admin lookups accept either the store's 24-hex id or its slug, so URLs can read `/stores/<slug>`. */
function byIdOrSlug(idOrSlug: string) {
  return /^[0-9a-f]{24}$/i.test(idOrSlug) ? { _id: idOrSlug } : { slug: idOrSlug };
}

export async function adminGetStore(idOrSlug: string): Promise<AdminStoreView> {
  const store = await StoreModel.findOne(byIdOrSlug(idOrSlug)).lean();
  if (!store) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  return adminStoreView(store);
}

const adminCreateInput = z.object({
  name: requiredText(120),
  company: text(160).default(''),
  email: adminEmail,
  password: adminPassword,
  phone: z.string().trim().regex(/^[0-9+][0-9 -]{7,19}$/, 'must be a valid phone number'),
  address: z.object({
    line: requiredText(200),
    city: requiredText(80),
    state: requiredText(80),
    pin: z.string().trim().regex(/^\d{6}$/, 'must be a 6-digit PIN code'),
  }),
  description: multilineText(2000).default(''),
});

/** An admin creates a store directly; it is approved at once. */
export async function adminCreateStore(input: unknown): Promise<StoreView> {
  const data = validate(adminCreateInput, input);
  const slug = await freeSlug(data.name);
  const created = await unique(
    'STORE_EMAIL_TAKEN',
    'A store with this email already exists',
    StoreModel.create({
      name: data.name,
      slug,
      company: data.company,
      description: data.description,
      email: data.email,
      passwordHash: await hashPassword(data.password),
      phone: data.phone,
      address: data.address,
      status: 'approved',
    }),
  );
  return storeView(created.toObject());
}

const statusInput = z.object({
  status: z.enum(['pending', 'approved', 'suspended']),
  note: text(500).default(''),
  revision: z.coerce.number().int().min(0),
});

export async function setStoreStatus(id: string, input: unknown): Promise<StoreView> {
  const data = validate(statusInput, input);
  const updated = await StoreModel.findOneAndUpdate(
    { _id: id, revision: data.revision },
    { $set: { status: data.status, statusNote: data.note }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (await StoreModel.exists({ _id: id })) {
      throw new AppError(409, 'CONFLICT', 'This store was changed elsewhere. Reload and try again.');
    }
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  return storeView(updated);
}

const commissionInput = z.object({
  commissionBps: z.coerce.number().int().min(0).max(10_000),
  revision: z.coerce.number().int().min(0),
});

export async function setStoreCommission(id: string, input: unknown): Promise<StoreView> {
  const data = validate(commissionInput, input);
  const updated = await StoreModel.findOneAndUpdate(
    { _id: id, revision: data.revision },
    { $set: { commissionBps: data.commissionBps }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (await StoreModel.exists({ _id: id })) {
      throw new AppError(409, 'CONFLICT', 'This store was changed elsewhere. Reload and try again.');
    }
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  return storeView(updated);
}

const bannerInput = z.object({
  bannerUrl: text(500).default(''),
  bannerPublicId: text(200).nullable().default(null),
  revision: z.coerce.number().int().min(0),
});

const passwordInput = z.object({
  password: adminPassword,
  revision: z.coerce.number().int().min(0),
});

/** An admin resets the store's (vendor's) sign-in password and revokes active vendor sessions. */
export async function adminSetStorePassword(id: string, input: unknown): Promise<AdminStoreView> {
  const storeId = validate(objectId, id);
  const data = validate(passwordInput, input);
  const updated = await StoreModel.findOneAndUpdate(
    { _id: storeId, revision: data.revision },
    { $set: { passwordHash: await hashPassword(data.password) }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (await StoreModel.exists({ _id: storeId })) {
      throw new AppError(409, 'CONFLICT', 'This store was changed elsewhere. Reload and try again.');
    }
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  await endAllSessions('vendor', new Types.ObjectId(storeId));
  return adminStoreView(updated);
}

/** Sales attributed to a store's products, optionally within a day range. */
async function storeLineSales(productIds: Types.ObjectId[], placedAt?: { $gte: Date; $lt: Date }) {
  if (productIds.length === 0) return { amount: 0, pieces: 0, orders: 0 };
  const match: Record<string, unknown> = {
    placedAt: placedAt ?? { $ne: null },
    status: { $ne: 'cancelled' },
    'lines.product': { $in: productIds },
  };
  const [result] = await OrderModel.aggregate<{ amount: number; pieces: number; orders: number }>([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.product': { $in: productIds } } },
    { $group: { _id: null, amount: { $sum: '$lines.lineTotal' }, pieces: { $sum: '$lines.quantity' }, orders: { $addToSet: '$_id' } } },
    { $project: { _id: 0, amount: 1, pieces: 1, orders: { $size: '$orders' } } },
  ]);
  return result ?? { amount: 0, pieces: 0, orders: 0 };
}

/** A per-store summary for the admin store page: catalogue size and sales (all time and today). */
export async function storeStats(id: string) {
  const store = await StoreModel.findById(id, 'commissionBps').lean();
  if (!store) {
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  const productIds = (await ProductModel.find({ store: id }, '_id').lean()).map((p) => p._id);
  const today = dayOf(new Date());
  const todayRange = { $gte: startOf(today), $lt: endOf(today) };
  const [totalProducts, activeProducts, allTime, todaySales] = await Promise.all([
    ProductModel.countDocuments({ store: id, status: { $ne: 'archived' } }),
    ProductModel.countDocuments({ store: id, status: 'active' }),
    storeLineSales(productIds),
    storeLineSales(productIds, todayRange),
  ]);
  // Commission the platform keeps on this store's sales, and what the vendor is owed.
  const commissionEarned = Math.round((allTime.amount * store.commissionBps) / 10_000);
  return {
    totalProducts,
    activeProducts,
    soldAmount: allTime.amount,
    soldPieces: allTime.pieces,
    soldOrders: allTime.orders,
    soldToday: todaySales.amount,
    soldTodayPieces: todaySales.pieces,
    soldTodayOrders: todaySales.orders,
    commissionBps: store.commissionBps,
    commissionEarned,
    netPayout: allTime.amount - commissionEarned,
  };
}

/** An admin sets or clears the store's banner image. */
export async function adminSetStoreBanner(id: string, input: unknown): Promise<StoreView> {
  const data = validate(bannerInput, input);
  const updated = await StoreModel.findOneAndUpdate(
    { _id: id, revision: data.revision },
    { $set: { bannerUrl: data.bannerUrl, bannerPublicId: data.bannerPublicId }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    if (await StoreModel.exists({ _id: id })) {
      throw new AppError(409, 'CONFLICT', 'This store was changed elsewhere. Reload and try again.');
    }
    throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  }
  return storeView(updated);
}
