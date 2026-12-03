import { model, Schema } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';
import { assetUrl, money, multilineText, requiredText, text } from '../catalogue/fields.js';

const HOME_ID = 'home';

const image = z.object({ url: assetUrl, alt: text(200).default('') });
const enabled = z.boolean().default(true);
const title = (value: string) => requiredText(80).default(value);

const row = (name: string) => z.object({ enabled, title: title(name) }).prefault({});

/** Product rows in page order. The key is the product flag. */
export const ROW_FLAGS = ['new-arrival', 'weekend-sale', 'regular', 'trending', 'bestseller', 'festive'] as const;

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
  categories: z.object({ enabled, title: title('Premium Categories') }).prefault({}),
  'new-arrival': row('New Arrivals'),
  'weekend-sale': row('Weekend Sale'),
  regular: row('Regular Collections'),
  trending: row('Trending Now'),
  bestseller: row('Favourites'),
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
export type HomeContent = z.infer<typeof homeInput>;
type SectionName = keyof typeof homeSections;

interface HomeDocument {
  _id: string;
  sections: Record<string, unknown>;
}

const schema = new Schema<HomeDocument>(
  { _id: { type: String, required: true }, sections: { type: Schema.Types.Mixed, required: true } },
  { timestamps: true, minimize: false },
);

export const HomeModel = model('Home', schema, 'home');

export async function saveHome(input: unknown): Promise<void> {
  const sections = validate(homeInput, input);
  await HomeModel.updateOne({ _id: HOME_ID }, { $set: { sections } }, { upsert: true });
}

/** Stored content is checked again: a damaged section is left out and reported, the others stay. */
export async function readHome(onDamaged: (section: string) => void): Promise<Partial<HomeContent>> {
  const stored = (await HomeModel.findById(HOME_ID).lean())?.sections ?? {};
  const entries = (Object.keys(homeSections) as SectionName[]).flatMap((name) => {
    const result = homeSections[name].safeParse(stored[name]);
    if (result.success) return [[name, result.data] as const];
    onDamaged(name);
    return [];
  });
  return Object.fromEntries(entries);
}
