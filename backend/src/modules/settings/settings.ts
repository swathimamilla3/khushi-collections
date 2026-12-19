import { Router } from 'express';
import mongoose, { type ClientSession, model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { isDuplicateKey } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { multilineText, requiredText, text } from '../../validation/text.js';
import { type Action, audit } from '../audit/audit.js';
import { assetUrl } from '../catalogue/fields.js';

const SETTINGS_ID = 'store';
const DEFAULT_CITIES = ['Hyderabad', 'Secunderabad'];

const link = z
  .string()
  .trim()
  .max(300)
  .regex(/^(https:\/\/[^\s"'<>\p{Cc}\p{Cs}]+)?$/u, 'must be an https URL');
/** Uploaded here. Null means the picture the store comes with. */
const picture = z.object({ url: assetUrl, publicId: z.string().min(1).max(300) }).nullable();
/** In paise. Without a fee the add-on is not offered. */
const fee = z.number().int().min(0).max(100_000_000).nullable();
/** Hundredths of a percent. */
const rate = z.number().int().min(0).max(10_000);
/** Where Delivery By Rapido is offered. */
const cities = z.array(requiredText(80)).max(100);
const hints = z.array(requiredText(40)).max(10);

const settingsInput = z.object({
  tagline: text(120).default(''),
  description: multilineText(600).default(''),
  searchHints: hints.default([]),
  contact: z.object({ email: text(254).default(''), phone: text(30).default(''), address: multilineText(300).default('') }).prefault({}),
  social: z.object({ instagram: link.default(''), youtube: link.default(''), whatsapp: link.default('') }).prefault({}),
  logo: picture.default(null),
  /** On the dark footer. Null means the logo. */
  footerLogo: picture.default(null),
  favicon: picture.default(null),
  addOnFees: z.object({ fallPico: fee.default(null), underskirt: fee.default(null) }).prefault({}),
  tax: z.object({ enabled: z.boolean().default(false), label: text(30).default('Tax'), rate: rate.default(0) }).prefault({}),
  /** Promotional discounts, all off by default. memberRate 0 disables the signed-in member discount. */
  promotions: z
    .object({
      memberRate: rate.default(0),
      yearEndSlabs: z.array(z.object({ spend: z.number().int().min(0), save: z.number().int().min(0) })).max(10).default([]),
    })
    .prefault({}),
  serviceCities: cities.default(() => [...DEFAULT_CITIES]),
});

export type StoreSettings = z.infer<typeof settingsInput>;
export type AddOnFees = StoreSettings['addOnFees'];
type Picture = StoreSettings['logo'];
type PublicSettings = Pick<StoreSettings, 'tagline' | 'description' | 'searchHints' | 'contact' | 'social'> & {
  logo: string | null;
  footerLogo: string | null;
  favicon: string | null;
  /** Year End Sale spend/save slabs (paise), already public on the banner; used to show bundle offer prices. */
  yearEndSlabs: { spend: number; save: number }[];
};

interface SettingsDocument extends StoreSettings {
  _id: string;
  revision: number;
}

const string = { type: String, default: '' };
const pictureField = { type: new Schema({ url: String, publicId: String }, { _id: false }), default: null };

const schema = new Schema<SettingsDocument>(
  {
    _id: { type: String, required: true },
    tagline: string,
    description: string,
    searchHints: [String],
    contact: { email: string, phone: string, address: string },
    social: { instagram: string, youtube: string, whatsapp: string },
    logo: pictureField,
    footerLogo: pictureField,
    favicon: pictureField,
    addOnFees: { fallPico: { type: Number, default: null }, underskirt: { type: Number, default: null } },
    tax: { enabled: { type: Boolean, default: false }, label: { type: String, default: 'Tax' }, rate: { type: Number, default: 0 } },
    promotions: {
      memberRate: { type: Number, default: 0 },
      yearEndSlabs: { type: [new Schema({ spend: Number, save: Number }, { _id: false })], default: [] },
    },
    serviceCities: { type: [String], default: undefined },
    /** Grows with every change, so that nobody overwrites what they have not seen. */
    revision: Number,
  },
  { timestamps: true },
);

export const SettingsModel = model('Settings', schema);

export async function saveSettings(input: unknown): Promise<void> {
  const data = validate(settingsInput, input);
  await SettingsModel.updateOne({ _id: SETTINGS_ID }, { $set: data, $inc: { revision: 1 } }, { upsert: true });
}

/** Explicit allowlist: private settings added later stay private. */
export async function publicSettings(): Promise<PublicSettings> {
  const s = await SettingsModel.findById(SETTINGS_ID).lean();
  return {
    tagline: s?.tagline ?? '',
    description: s?.description ?? '',
    searchHints: s?.searchHints ?? [],
    contact: {
      email: s?.contact?.email ?? '',
      phone: s?.contact?.phone ?? '',
      address: s?.contact?.address ?? '',
    },
    social: {
      instagram: s?.social?.instagram ?? '',
      youtube: s?.social?.youtube ?? '',
      whatsapp: s?.social?.whatsapp ?? '',
    },
    logo: s?.logo?.url ?? null,
    footerLogo: s?.footerLogo?.url ?? s?.logo?.url ?? null,
    favicon: s?.favicon?.url ?? null,
    yearEndSlabs: (s?.promotions?.yearEndSlabs ?? []).map((slab) => ({ spend: slab.spend, save: slab.save })),
  };
}

// --- For administrators: one part at a time ---

const revision = z.number().int().min(0);
const email = z.union([z.literal(''), z.string().trim().max(254).pipe(z.email())]);
export type SettingsPart = 'general' | 'fees' | 'tax' | 'cities';
/** Everything is sent, so that nothing left out is emptied. */
const PARTS: Record<SettingsPart, z.ZodType<Partial<StoreSettings>>> = {
  general: z.object({
    tagline: text(120),
    description: multilineText(600),
    searchHints: hints,
    contact: z.object({ email, phone: text(30), address: multilineText(300) }),
    social: z.object({ instagram: link, youtube: link, whatsapp: link }),
    logo: picture,
    footerLogo: picture,
    favicon: picture,
  }),
  fees: z.object({ addOnFees: z.object({ fallPico: fee, underskirt: fee }) }),
  tax: z.object({ tax: z.object({ enabled: z.boolean(), label: requiredText(30), rate }) }),
  cities: z.object({ serviceCities: cities }),
};

const ACTION: Record<SettingsPart, Action> = {
  general: 'settings.general', fees: 'settings.fees', tax: 'settings.tax', cities: 'settings.cities',
};

export async function adminSettings() {
  const [s, shown, prices, served] = await Promise.all([
    SettingsModel.findById(SETTINGS_ID).lean(), publicSettings(), pricingSettings(), serviceCities(),
  ]);
  const view = (p: Picture | undefined) => (p ? { url: p.url, publicId: p.publicId } : null);
  return {
    ...shown, ...prices, serviceCities: served, revision: s?.revision ?? 0,
    logo: view(s?.logo), footerLogo: view(s?.footerLogo), favicon: view(s?.favicon),
  };
}

const pictureIds = (s: { logo?: Picture; footerLogo?: Picture; favicon?: Picture } | null) =>
  [s?.logo, s?.footerLogo, s?.favicon].map((p) => p?.publicId);

/** Returns the pictures that were replaced. */
export async function changeSettings(
  part: SettingsPart,
  input: unknown,
  admin: Types.ObjectId,
  check: (pictures: { url: string; publicId: string }[]) => Promise<void>,
): Promise<(string | undefined)[]> {
  const { revision: seen } = validate(z.object({ revision }), input);
  const data: Partial<StoreSettings> = validate(PARTS[part], input);
  if (data.serviceCities) {
    data.serviceCities = [...new Map(data.serviceCities.map((c) => [c.toLowerCase().replace(/ +/g, ' '), c])).values()];
  }
  await check([data.logo, data.footerLogo, data.favicon].filter((p) => p != null));
  const conflict = () => new AppError(409, 'CONFLICT', 'The settings were changed by someone else. Reload and try again.');
  try {
    return await mongoose.connection.transaction(async (session) => {
      const before = await SettingsModel.findOneAndUpdate(
        { _id: SETTINGS_ID, revision: seen === 0 ? { $in: [null, 0] } : seen },
        { $set: data, $inc: { revision: 1 } },
        { session, upsert: seen === 0, returnDocument: 'before' },
      ).lean();
      if (!before && seen > 0) throw conflict();
      const details: Record<string, string | number | boolean | null> =
        data.tax ? { enabled: data.tax.enabled, rate: data.tax.rate }
        : data.addOnFees ? { ...data.addOnFees }
        : data.serviceCities ? { cities: data.serviceCities.length }
        : {};
      await audit(session, admin, ACTION[part], null, details);
      return part === 'general' ? pictureIds(before) : [];
    });
  } catch (err) {
    // The first two saves at once: both tried to create the document.
    if (isDuplicateKey(err)) throw conflict();
    throw err;
  }
}

export const isSettingsPicture = (publicId: string) =>
  SettingsModel.exists({
    _id: SETTINGS_ID,
    $or: [{ 'logo.publicId': publicId }, { 'footerLogo.publicId': publicId }, { 'favicon.publicId': publicId }],
  });

/** What prices depend on. */
export async function pricingSettings(session: ClientSession | null = null): Promise<Pick<StoreSettings, 'addOnFees' | 'tax' | 'promotions'>> {
  const s = await SettingsModel.findById(SETTINGS_ID, 'addOnFees tax promotions').session(session).lean();
  return {
    addOnFees: { fallPico: s?.addOnFees?.fallPico ?? null, underskirt: s?.addOnFees?.underskirt ?? null },
    tax: { enabled: s?.tax?.enabled ?? false, label: s?.tax?.label || 'Tax', rate: s?.tax?.rate ?? 0 },
    promotions: { memberRate: s?.promotions?.memberRate ?? 0, yearEndSlabs: s?.promotions?.yearEndSlabs ?? [] },
  };
}

export async function serviceCities(session: ClientSession | null = null): Promise<string[]> {
  const s = await SettingsModel.findById(SETTINGS_ID, 'serviceCities').session(session).lean();
  return s?.serviceCities ?? DEFAULT_CITIES;
}

export function settingsRoutes(): Router {
  const router = Router();
  router.get('/public', async (_req, res) => {
    res.json(await publicSettings());
  });
  return router;
}
