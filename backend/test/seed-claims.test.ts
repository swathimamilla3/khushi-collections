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
    for (const post of await BlogModel.find().lean()) expect(`${post.title} ${post.author}`).toMatch(/^Sample.*Sample author$/);
    for (const faq of await FaqModel.find().lean()) expect(faq.question).toMatch(/^Sample/);
    const settings = await SettingsModel.findOne().lean();
    expect(settings?.contact).toEqual({ email: 'store@example.com', phone: '', address: 'Sample address' });

    const texts = JSON.stringify([await HomeModel.find().lean(), settings, await FaqModel.find().lean()]);
    const addresses = [...texts.matchAll(/https?:\/\/[^"/]+/g)].map(([url]) => url);
    expect(new Set(addresses)).toEqual(new Set(['https://example.com']));
  });

  it('holds no claim, contact or other company anywhere in its source', () => {
    const source = readFileSync(new URL('../src/seed/seed.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/certifi|silk-mark|fair pay|wages|complimentary|insured|DHL|families|provenance|master weaver|Khushi|\+91|instagram\.com|Bengaluru|[0-9] days of/i);
  });
});
