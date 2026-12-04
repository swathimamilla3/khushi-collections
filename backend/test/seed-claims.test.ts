import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AboutPageModel, BlogModel, FaqModel, StaticPageModel } from '../src/modules/content/content.model.js';
import { HomeModel } from '../src/modules/home/home.content.js';
import { SettingsModel } from '../src/modules/settings/settings.js';
import { seedCatalogue } from '../src/seed/seed.js';
import { useDatabase } from './with-database.js';

useDatabase('seed-claims');

describe('sample content', () => {
  it('is marked as sample and claims nothing', async () => {
    await seedCatalogue('test');
    for (const page of await StaticPageModel.find().lean()) expect(page).toMatchObject({ isPlaceholder: true, bodyHtml: expect.stringContaining('Placeholder') as string });
    expect(await StaticPageModel.countDocuments()).toBe(5);
    expect(await AboutPageModel.findById('about').lean()).toMatchObject({ isPlaceholder: true });
    // The owner kept DEV2's sample texts, named authors included; LAUNCH.md says to replace them.
    for (const post of await BlogModel.find().lean()) expect(post.author).toMatch(/^(Sample author|Meera Sundaram|Aarav Kulkarni)$/);
    for (const faq of await FaqModel.find().lean()) expect(faq.question).toMatch(/^Sample/);
    const settings = await SettingsModel.findOne().lean();
    expect(settings?.contact).toEqual({ email: 'store@example.com', phone: '', address: 'Sample address' });

    const texts = JSON.stringify([await HomeModel.find().lean(), settings, await FaqModel.find().lean()]);
    const addresses = [...texts.matchAll(/https?:\/\/[^"/]+/g)].map(([url]) => url);
    // The sample photographs are in the store's Cloudinary account.
    expect(new Set(addresses)).toEqual(new Set(['https://example.com', 'https://res.cloudinary.com']));
  });

  it('holds no claim, contact or other company anywhere in its source', () => {
    const source = readFileSync(new URL('../src/seed/seed.ts', import.meta.url), 'utf8');
    // Kept by the owner's choice, listed in LAUNCH.md: "140 weaving households" (families), "12 to 28 days" (master weavers), "Silk-mark certified".
    expect(source).not.toMatch(/fair pay|wages|complimentary|insured|DHL|provenance|Khushi|\+91|instagram\.com|Bengaluru/i);
  });
});
