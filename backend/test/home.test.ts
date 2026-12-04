import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoryModel } from '../src/modules/catalogue/category.model.js';
import { createCategory } from '../src/modules/catalogue/category.service.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { ProductModel } from '../src/modules/catalogue/product.model.js';
import { HomeModel, ROW_FLAGS, saveHome } from '../src/modules/home/home.content.js';
import { seedCatalogue } from '../src/seed/seed.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('home');
const app = testApp({ RATE_LIMIT_MAX: '100000' });

interface Row {
  flag: string;
  title: string;
  status: string;
  items: { name: string }[];
}
interface Body {
  slides: { headline: string }[];
  categories: { status: string; items: { name: string }[] } | null;
  rows: Row[];
  [key: string]: unknown;
}

async function home(): Promise<Body> {
  return (await request(app).get('/api/v1/home').expect(200)).body as Body;
}

let counter = 0;
const add = (flags: string[], extra = {}) => {
  counter += 1;
  return createProduct({
    name: `Product ${counter}`, sku: `H-${counter}`, mrp: 100, price: 100, status: 'active', flags,
    variants: [{ sku: `H-${counter}-V`, stock: 1 }], ...extra,
  });
};

beforeEach(() => void vi.restoreAllMocks());

describe('home page', () => {
  it('is tidy for an empty database', async () => {
    expect(await home()).toEqual({
      slides: [],
      prices: { title: 'Shop by Price', limits: [49_900, 69_900, 99_900, 199_900, 299_900, 499_900, 999_900] },
      categories: null,
      rows: [],
      story: null,
      social: null,
      values: null,
      newsletter: { title: 'Stay in Touch', text: '' },
    });
  });

  it('shows everything after seeding, in page order', async () => {
    await seedCatalogue('test');
    const body = await home();
    expect(body.rows.map((r) => r.flag)).toEqual([...ROW_FLAGS]);
    for (const row of body.rows) expect(row.items).toHaveLength(8);
    expect(body.slides.map((s) => s.headline)).not.toContain('A switched-off slide');
    expect(body.slides).toHaveLength(3);
    expect(body.categories?.items).toHaveLength(7);
    for (const key of ['story', 'social', 'values']) expect(body[key]).not.toBeNull();
  });

  it('lists only active products with the flag, newest first, and at most eight', async () => {
    await add(['festive'], { status: 'draft' });
    await add(['trending']);
    for (let n = 0; n < 9; n++) await add(['festive']);
    const rows = (await home()).rows;
    expect(rows.map((r) => r.flag)).toEqual(['trending', 'festive']);
    expect(rows[1]?.items).toHaveLength(8);
    expect(rows[1]?.items[0]?.name).toBe(`Product ${counter}`);
  });

  it('shows active main categories only', async () => {
    const main = await createCategory({ name: 'Main', level: 'main' });
    await createCategory({ name: 'Off', level: 'main', active: false });
    await createCategory({ name: 'Sub', level: 'sub', parent: main._id.toHexString() });
    expect((await home()).categories?.items).toEqual([
      { name: 'Main', slug: 'main', image: null, badge: null, offerText: null },
    ]);
  });

  it('leaves out every disabled section', async () => {
    await seedCatalogue('test');
    const off = { enabled: false };
    await saveHome({
      hero: { ...off, slides: [{ headline: 'x' }] }, prices: off, categories: off,
      ...Object.fromEntries(ROW_FLAGS.map((f) => [f, off])),
      story: { ...off, title: 'x' }, values: { ...off, items: [{ title: 'x' }] }, newsletter: off,
      social: { ...off, entries: [{ image: { url: '/a.svg', alt: 'a' }, href: 'https://example.com' }] },
    });
    expect(await home()).toEqual({
      slides: [], prices: null, categories: null, rows: [], story: null, social: null, values: null, newsletter: null,
    });
  });

  it('keeps the other sections when one product row fails', async () => {
    await add(['festive']);
    await add(['trending']);
    const find = ProductModel.find.bind(ProductModel);
    vi.spyOn(ProductModel, 'find').mockImplementation(((filter: { flags?: { $in: string[] } }, ...rest: never[]) => {
      if (filter.flags?.$in.includes('trending')) throw new Error('secret detail');
      return find(filter as never, ...rest);
    }) as never);
    const body = await home();
    expect(body.rows.map((r) => [r.flag, r.status, r.items.length])).toEqual([['trending', 'error', 0], ['festive', 'ok', 1]]);
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('keeps the other sections when categories fail', async () => {
    await add(['festive']);
    vi.spyOn(CategoryModel, 'find').mockImplementation(() => {
      throw new Error('broken');
    });
    const body = await home();
    expect(body.categories).toMatchObject({ status: 'error', items: [] });
    expect(body.rows).toHaveLength(1);
  });

  it('leaves out a section whose stored content is damaged', async () => {
    await saveHome({ story: { title: 'Story' }, values: { items: [{ title: 'Value' }] } });
    await HomeModel.updateOne({}, { $set: { 'sections.story': 'nonsense' } });
    const body = await home();
    expect(body.story).toBeNull();
    expect(body.values).toMatchObject({ items: [{ title: 'Value' }] });
  });
});

describe('home content', () => {
  const entry = { image: { url: '/a.svg', alt: 'a' }, href: 'https://example.com' };
  it.each([
    { hero: { slides: [{}] } },
    { hero: { slides: [{ headline: 'a\0' }] } },
    { hero: { slides: [{ headline: 'x', buttons: [{ label: 'Go', href: 'javascript:alert(1)' }] }] } },
    { hero: { slides: [{ headline: 'x', buttons: [{ label: 'Go', href: '//evil.example' }] }] } },
    { hero: { slides: [{ headline: 'x', buttons: [1, 2, 3].map(() => ({ label: 'Go', href: '/' })) }] } },
    { hero: { slides: [{ headline: 'x', background: { url: 'http://insecure.example/a.png' } }] } },
    { hero: { slides: [{ headline: 'x', background: { url: 'data:image/png;base64,AA' } }] } },
    { prices: { limits: [0] } },
    { prices: { limits: [49_950] } },
    { prices: { limits: [1.5] } },
    { trending: { title: '' } },
    { story: { text: '\0' } },
    { social: { entries: [{ ...entry, href: 'javascript:alert(1)' }] } },
    { social: { entries: [{ ...entry, image: { url: '/a.svg' } }] } },
    { values: { items: [{ title: ' ' }] } },
  ])('rejects %j', async (input) => {
    await expect(saveHome(input)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await HomeModel.countDocuments()).toBe(0);
  });

  it('is kept by a second seed', async () => {
    await saveHome({ story: { title: 'Edited' } });
    await seedCatalogue('test');
    expect((await home()).story).toMatchObject({ title: 'Edited' });
  });
});
