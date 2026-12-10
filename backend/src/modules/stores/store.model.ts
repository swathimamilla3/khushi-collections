import { model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { adminEmail } from '../admins/admin.js';
import { multilineText, requiredText, text } from '../../validation/text.js';

export const STORE_STATUSES = ['pending', 'approved', 'suspended'] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

export interface StoreAddress {
  line: string;
  city: string;
  state: string;
  pin: string;
}

export interface Store {
  _id: Types.ObjectId;
  /** Public-facing shop name. */
  name: string;
  /** Stable slug, used internally and in admin URLs. */
  slug: string;
  /** Registered business/company name. */
  company: string;
  description: string;
  /** Login email for the vendor dashboard. */
  email: string;
  passwordHash: string;
  /** The current sign-in password in readable form, so an admin can view and share it. Never exposed to the vendor or the public. */
  plainPassword: string;
  phone: string;
  address: StoreAddress;
  logoUrl: string;
  logoPublicId: string | null;
  bannerUrl: string;
  bannerPublicId: string | null;
  status: StoreStatus;
  /** Platform commission, in basis points (100 = 1%). Reserved for payouts (Phase 4). */
  commissionBps: number;
  /** Set when an admin suspends or rejects, shown to the vendor. */
  statusNote: string;
  /** Written by every change, so concurrent edits conflict. */
  revision: number;
  createdAt: Date;
  updatedAt?: Date;
}

const string = { type: String, default: '' };

const schema = new Schema<Store>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    company: string,
    description: string,
    email: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
    plainPassword: { type: String, default: '', select: false },
    phone: string,
    address: { line: string, city: string, state: string, pin: string },
    logoUrl: string,
    logoPublicId: { type: String, default: null },
    bannerUrl: string,
    bannerPublicId: { type: String, default: null },
    status: { type: String, enum: STORE_STATUSES, required: true, default: 'pending' },
    commissionBps: { type: Number, required: true, default: 0, min: 0, max: 10_000 },
    statusNote: string,
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
schema.index({ email: 1 }, { unique: true });
schema.index({ slug: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });

export const StoreModel = model('Store', schema);

const addressInput = z.object({
  line: requiredText(200),
  city: requiredText(80),
  state: requiredText(80),
  pin: z.string().trim().regex(/^\d{6}$/, 'must be a 6-digit PIN code'),
});

/** What a vendor sends to register a new store. The store starts pending approval. */
export const storeRegistrationInput = z.object({
  name: requiredText(120),
  company: text(160).default(''),
  email: adminEmail,
  password: z.string().min(8, 'must have at least 8 characters').max(200),
  phone: z.string().trim().regex(/^[0-9+][0-9 -]{7,19}$/, 'must be a valid phone number'),
  address: addressInput,
  description: multilineText(2000).default(''),
});

/** What a vendor may change about their own store profile. */
export const storeProfileInput = z.object({
  name: requiredText(120),
  company: text(160).default(''),
  phone: z.string().trim().regex(/^[0-9+][0-9 -]{7,19}$/, 'must be a valid phone number'),
  address: addressInput,
  description: multilineText(2000).default(''),
  logoUrl: text(500).default(''),
  logoPublicId: text(200).optional(),
  bannerUrl: text(500).default(''),
  bannerPublicId: text(200).optional(),
  revision: z.coerce.number().int().min(0),
});

export type StoreRegistrationInput = z.infer<typeof storeRegistrationInput>;
export type StoreProfileInput = z.infer<typeof storeProfileInput>;
