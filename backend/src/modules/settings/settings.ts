import { Router } from 'express';
import { model, Schema } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';

const SETTINGS_ID = 'store';

const text = (max: number) => z.string().trim().max(max).default('');
const link = z
  .string()
  .trim()
  .max(300)
  .regex(/^(https:\/\/[^\s"'<>]+)?$/, 'must be an https URL')
  .default('');

const settingsInput = z.object({
  tagline: text(120),
  description: text(600),
  searchHints: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  contact: z.object({ email: text(254), phone: text(30), address: text(300) }).prefault({}),
  social: z.object({ instagram: link, youtube: link, whatsapp: link }).prefault({}),
});

export type StoreSettings = z.infer<typeof settingsInput>;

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
  },
  { timestamps: true },
);

export const SettingsModel = model('Settings', schema);

export async function saveSettings(input: unknown): Promise<void> {
  const data = validate(settingsInput, input);
  await SettingsModel.updateOne({ _id: SETTINGS_ID }, { $set: data }, { upsert: true });
}

/** Explicit allowlist: private settings added later stay private. */
export async function publicSettings(): Promise<StoreSettings> {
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

export function settingsRoutes(): Router {
  const router = Router();
  router.get('/public', async (_req, res) => {
    res.json(await publicSettings());
  });
  return router;
}
