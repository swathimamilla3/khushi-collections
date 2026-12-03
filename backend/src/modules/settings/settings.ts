import { Router } from 'express';
import { type ClientSession, model, Schema } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';
import { multilineText, requiredText, text } from '../../validation/text.js';

const SETTINGS_ID = 'store';
const DEFAULT_CITIES = ['Hyderabad', 'Secunderabad'];

const line = (max: number) => text(max).default('');
const link = z
  .string()
  .trim()
  .max(300)
  .regex(/^(https:\/\/[^\s"'<>\p{Cc}\p{Cs}]+)?$/u, 'must be an https URL')
  .default('');

const fee = z.number().int().min(0).max(100_000_000).nullable().default(null);

const settingsInput = z.object({
  tagline: line(120),
  description: multilineText(600).default(''),
  searchHints: z.array(requiredText(40)).max(10).default([]),
  contact: z.object({ email: line(254), phone: line(30), address: multilineText(300).default('') }).prefault({}),
  social: z.object({ instagram: link, youtube: link, whatsapp: link }).prefault({}),
  /** In paise. Without a fee the add-on is not offered. */
  addOnFees: z.object({ fallPico: fee, underskirt: fee }).prefault({}),
  tax: z
    .object({
      enabled: z.boolean().default(false),
      label: text(30).default('Tax'),
      /** Hundredths of a percent. */
      rate: z.number().int().min(0).max(10_000).default(0),
    })
    .prefault({}),
  /** Where Delivery By Rapido is offered. */
  serviceCities: z.array(requiredText(80)).max(100).default(() => [...DEFAULT_CITIES]),
});

export type StoreSettings = z.infer<typeof settingsInput>;
export type AddOnFees = StoreSettings['addOnFees'];
type PublicSettings = Pick<StoreSettings, 'tagline' | 'description' | 'searchHints' | 'contact' | 'social'>;

interface SettingsDocument extends StoreSettings {
  _id: string;
}

const string = { type: String, default: '' };

const schema = new Schema<SettingsDocument>(
  {
    _id: { type: String, required: true },
    tagline: string,
    description: string,
    searchHints: [String],
    contact: { email: string, phone: string, address: string },
    social: { instagram: string, youtube: string, whatsapp: string },
    addOnFees: { fallPico: { type: Number, default: null }, underskirt: { type: Number, default: null } },
    tax: { enabled: { type: Boolean, default: false }, label: { type: String, default: 'Tax' }, rate: { type: Number, default: 0 } },
    serviceCities: { type: [String], default: undefined },
  },
  { timestamps: true },
);

export const SettingsModel = model('Settings', schema);

export async function saveSettings(input: unknown): Promise<void> {
  const data = validate(settingsInput, input);
  await SettingsModel.updateOne({ _id: SETTINGS_ID }, { $set: data }, { upsert: true });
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
  };
}

/** What prices depend on. */
export async function pricingSettings(session: ClientSession | null = null): Promise<Pick<StoreSettings, 'addOnFees' | 'tax'>> {
  const s = await SettingsModel.findById(SETTINGS_ID, 'addOnFees tax').session(session).lean();
  return {
    addOnFees: { fallPico: s?.addOnFees?.fallPico ?? null, underskirt: s?.addOnFees?.underskirt ?? null },
    tax: { enabled: s?.tax?.enabled ?? false, label: s?.tax?.label || 'Tax', rate: s?.tax?.rate ?? 0 },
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
