import { model, Schema } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { assetUrl, money, multilineText, requiredText, text } from '../catalogue/fields.js';
import { removeUnreferencedMedia, verifyMediaRefs, type MediaRef } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';

const HOME_ID = 'home';

const optionalPublicId = text(200)
  .optional()
  .transform((value) => (value ? value : undefined));

const image = z.object({
  url: assetUrl,
  alt: text(200).default(''),
  publicId: optionalPublicId,
});
const enabled = z.boolean().default(true);
const title = (value: string) => requiredText(80).default(value);

const row = (name: string) => z.object({ enabled, title: title(name) }).prefault({});

/** Product rows in page order. The key is the product flag. */
export const ROW_FLAGS = ['bestseller', 'new-arrival', 'weekend-sale', 'regular', 'trending', 'festive'] as const;

const slide = z.object({
  enabled,
  tagline: text(80).default(''),
  headline: requiredText(120),
  text: text(300).default(''),
  background: image.nullable().default(null),
  floating: z.array(image).max(3).default([]),
  buttons: z.array(z.object({ label: requiredText(40), href: assetUrl })).max(2).default([]),
});

/** Every section has defaults, so a new store needs no stored content. Links follow the same rule as images. */
export const homeSections = {
  hero: z.object({ enabled, slides: z.array(slide).max(8).default([]) }).prefault({}),
  prices: z
    .object({
      enabled,
      title: title('Shop by Price'),
      /** Upper limits in paise: whole rupees, as they appear in links. */
      limits: z.array(money.multipleOf(100)).max(12).default([49_900, 69_900, 99_900, 199_900, 299_900, 499_900, 999_900]),
    })
    .prefault({}),
  categories: z
    .object({
      enabled,
      title: title('Premium Categories'),
      promoText: text(120).default(''),
      offerLabel: text(40).default(''),
      offerHref: assetUrl.optional(),
    })
    .prefault({}),
  'new-arrival': row('New Arrivals'),
  'weekend-sale': row('Weekend Sale'),
  regular: row('Regular Collections'),
  trending: row('Trending Now'),
  bestseller: row('Best Sellers'),
  festive: row('Festive Collections'),
  story: z
    .object({
      enabled,
      title: text(120).default(''),
      text: multilineText(1500).default(''),
      image: image.nullable().default(null),
      steps: z.array(z.object({ title: requiredText(80), text: text(300).default('') })).max(6).default([]),
    })
    .prefault({}),
  social: z
    .object({
      enabled,
      title: title('Follow Us'),
      entries: z
        .array(z.object({ image: image.extend({ alt: requiredText(200) }), href: assetUrl }))
        .max(12)
        .default([]),
    })
    .prefault({}),
  values: z
    .object({
      enabled,
      title: title('Why Shop With Us'),
      items: z.array(z.object({ title: requiredText(80), text: text(300).default('') })).max(6).default([]),
    })
    .prefault({}),
  newsletter: z.object({ enabled, title: title('Stay in Touch'), text: text(300).default('') }).prefault({}),
};

const homeInput = z.object(homeSections);
const adminHomeInput = homeInput.extend({
  revision: z.number().int().min(0),
});
export type HomeContent = z.infer<typeof homeInput>;
type SectionName = keyof typeof homeSections;

interface HomeDocument {
  _id: string;
  sections: Record<string, unknown>;
  revision: number;
}

const schema = new Schema<HomeDocument>(
  {
    _id: { type: String, required: true },
    sections: { type: Schema.Types.Mixed, required: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, minimize: false },
);

export const HomeModel = model('Home', schema, 'home');

export async function saveHome(input: unknown): Promise<void> {
  const sections = validate(homeInput, input);
  await HomeModel.updateOne({ _id: HOME_ID }, { $set: { sections } }, { upsert: true });
}

function collectHomeImages(sections: Partial<HomeContent>): MediaRef[] {
  const refs: MediaRef[] = [];
  for (const s of sections.hero?.slides ?? []) {
    if (s.background) refs.push({ url: s.background.url, publicId: s.background.publicId });
    for (const f of s.floating) refs.push({ url: f.url, publicId: f.publicId });
  }
  if (sections.story?.image) {
    refs.push({ url: sections.story.image.url, publicId: sections.story.image.publicId });
  }
  for (const e of sections.social?.entries ?? []) {
    refs.push({ url: e.image.url, publicId: e.image.publicId });
  }
  return refs;
}

function stripImagePublicId<T extends { url: string; alt: string; publicId?: string }>(img: T): { url: string; alt: string } {
  return { url: img.url, alt: img.alt };
}

/** Stored content is checked again: a damaged section is left out and reported, the others stay. */
export async function readHome(onDamaged: (section: string) => void): Promise<Partial<HomeContent>> {
  const stored = (await HomeModel.findById(HOME_ID).lean())?.sections ?? {};
  const entries = (Object.keys(homeSections) as SectionName[]).flatMap<readonly [SectionName, unknown]>((name) => {
    const result = homeSections[name].safeParse(stored[name]);
    if (!result.success) {
      onDamaged(name);
      return [];
    }
    if (name === 'hero') {
      const hero = result.data as HomeContent['hero'];
      return [[name, {
        ...hero,
        slides: hero.slides.map((s) => ({
          ...s,
          background: s.background ? stripImagePublicId(s.background) : null,
          floating: s.floating.map(stripImagePublicId),
        })),
      }] as const];
    }
    if (name === 'story') {
      const story = result.data as HomeContent['story'];
      return [[name, { ...story, image: story.image ? stripImagePublicId(story.image) : null }] as const];
    }
    if (name === 'social') {
      const social = result.data as HomeContent['social'];
      return [[name, { ...social, entries: social.entries.map((e) => ({ ...e, image: stripImagePublicId(e.image) })) }] as const];
    }
    return [[name, result.data] as const];
  });
  return Object.fromEntries(entries);
}

export async function getAdminHome(): Promise<{ sections: HomeContent; revision: number }> {
  const doc = await HomeModel.findById(HOME_ID).lean();
  const sections = homeInput.parse(doc?.sections ?? {});
  return { sections, revision: doc?.revision ?? 0 };
}

export async function saveAdminHome(input: unknown, storage?: StorageAdapter, logger?: Logger) {
  const { revision, ...sections } = validate(adminHomeInput, input);
  await verifyMediaRefs(storage, collectHomeImages(sections));

  const existing = await HomeModel.findById(HOME_ID).lean();
  const previousParsed = homeInput.safeParse(existing?.sections ?? {});
  const previousIds = previousParsed.success
    ? collectHomeImages(previousParsed.data).map((r) => r.publicId)
    : [];

  let updated: HomeDocument | null = null;
  if (!existing) {
    if (revision !== 0) {
      throw new AppError(409, 'CONFLICT', 'Home page content was changed by someone else. Reload and try again.');
    }
    try {
      const created = await HomeModel.create({ _id: HOME_ID, sections, revision: 1 });
      updated = created.toObject();
    } catch (err) {
      const duplicate = err instanceof Error && 'code' in err && err.code === 11000;
      if (duplicate) {
        throw new AppError(409, 'CONFLICT', 'Home page content was changed by someone else. Reload and try again.');
      }
      throw err;
    }
  } else {
    updated = await HomeModel.findOneAndUpdate(
      { _id: HOME_ID, revision },
      { $set: { sections }, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean();
  }

  if (!updated) {
    throw new AppError(409, 'CONFLICT', 'Home page content was changed by someone else. Reload and try again.');
  }

  const nextIds = new Set(collectHomeImages(sections).map((r) => r.publicId).filter(Boolean));
  const removed = previousIds.filter((id): id is string => Boolean(id && !nextIds.has(id)));
  if (storage && removed.length > 0) {
    await removeUnreferencedMedia(storage, removed, logger);
  }

  return { sections: homeInput.parse(updated.sections), revision: updated.revision };
}
