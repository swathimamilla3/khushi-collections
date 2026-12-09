import { randomBytes } from 'node:crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { multilineText, requiredText, text } from '../../validation/text.js';
import { adminEmail, adminPassword } from '../admins/admin.js';
import { hashPassword } from '../admins/password.js';
import { slugFrom } from '../catalogue/fields.js';
import {
  type Store,
  StoreModel,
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
  revision: number;
  createdAt: string;
}

export function storeView(store: Store): StoreView {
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
    revision: store.revision,
    createdAt: store.createdAt.toISOString(),
  };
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
export async function updateStoreProfile(id: Types.ObjectId | string, input: unknown): Promise<StoreView> {
  const data = validate(storeProfileInput, input);
  const updated = await StoreModel.findOneAndUpdate(
    { _id: id, revision: data.revision },
    {
      $set: {
        name: data.name,
        company: data.company,
        phone: data.phone,
        address: data.address,
        description: data.description,
        logoUrl: data.logoUrl,
        logoPublicId: data.logoPublicId ?? null,
        bannerUrl: data.bannerUrl,
        bannerPublicId: data.bannerPublicId ?? null,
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
  return storeView(updated);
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
  return { stores: stores.map(storeView), total, page: q.page, pageSize: PAGE_SIZE };
}

export async function adminGetStore(id: string): Promise<StoreView> {
  const store = await StoreModel.findById(id).lean();
  if (!store) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  return storeView(store);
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
  if (!updated) throw new AppError(404, 'STORE_NOT_FOUND', 'The store does not exist');
  return storeView(updated);
}
