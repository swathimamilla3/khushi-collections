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

/** Payout & tax/compliance details the vendor completes after registration. All optional. */
export interface StorePayout {
  accountName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  pan: string;
  gst: string;
  aadhaar: string;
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
  phone: string;
  address: StoreAddress;
  payout: StorePayout;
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
    phone: string,
    address: { line: string, city: string, state: string, pin: string },
    payout: {
      accountName: string,
      bankName: string,
      accountNumber: string,
      ifsc: string,
      pan: string,
      gst: string,
      aadhaar: string,
    },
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

/** An uppercase code that may be left blank, else must match the given pattern. */
const optionalCode = (max: number, re: RegExp, msg: string) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s.toUpperCase())
    .refine((v) => v === '' || re.test(v), msg)
    .default('');

/** A digit string that may be left blank, else must match the given pattern. */
const optionalDigits = (max: number, re: RegExp, msg: string) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => v === '' || re.test(v), msg)
    .default('');

/** Bank / tax / verification details. Every field is optional; validated only when filled in. */
const payoutInput = z
  .object({
    accountName: text(120).default(''),
    bankName: text(120).default(''),
    accountNumber: optionalDigits(18, /^\d{9,18}$/, 'must be a 9–18 digit bank account number'),
    ifsc: optionalCode(11, /^[A-Z]{4}0[A-Z0-9]{6}$/, 'must be a valid IFSC code (e.g. HDFC0001234)'),
    pan: optionalCode(10, /^[A-Z]{5}[0-9]{4}[A-Z]$/, 'must be a valid PAN (e.g. ABCDE1234F)'),
    gst: optionalCode(15, /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/, 'must be a valid 15-character GSTIN'),
    aadhaar: optionalDigits(12, /^\d{12}$/, 'must be a 12-digit Aadhaar number'),
  })
  .default({ accountName: '', bankName: '', accountNumber: '', ifsc: '', pan: '', gst: '', aadhaar: '' });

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
  payout: payoutInput,
  description: multilineText(2000).default(''),
  logoUrl: text(500).default(''),
  logoPublicId: text(200).optional(),
  bannerUrl: text(500).default(''),
  bannerPublicId: text(200).optional(),
  revision: z.coerce.number().int().min(0),
});

export type StoreRegistrationInput = z.infer<typeof storeRegistrationInput>;
export type StoreProfileInput = z.infer<typeof storeProfileInput>;
