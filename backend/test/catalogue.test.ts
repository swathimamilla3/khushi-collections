import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAttribute } from '../src/modules/catalogue/attribute.js';
import { CategoryModel, type Level } from '../src/modules/catalogue/category.model.js';
import { createCategory, updateCategory } from '../src/modules/catalogue/category.service.js';
import { ProductModel, SkuModel, VariantModel } from '../src/modules/catalogue/product.model.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

const database = useDatabase('catalogue');
const app = testApp({ RATE_LIMIT_MAX: '100000' });

let counter = 0;
function product(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    name: `Product ${counter}`,
    sku: `P-${counter}`,
    mrp: 100_000,
    price: 80_000,
    status: 'active',
    variants: [{ sku: `P-${counter}-V`, stock: 5 }],
    ...overrides,
  };
}

async function category(name: string, level: Level = 'main', parent: string | null = null, extra = {}) {
  const created = await createCategory({ name, level, parent, ...extra });
  return created._id.toHexString();
}

async function tree() {
  const main = await category('Main');
  const sub = await category('Sub', 'sub', main);
  const child = await category('Child', 'child', sub);
  return { main, sub, child };
}

interface ListBody {
  items: { slug: string; name: string; price: number; inStock: boolean }[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

async function list(query: string): Promise<ListBody> {
  const res = await request(app).get(`/api/v1/products?${query}`);
  expect(res.status).toBe(200);
  return res.body as ListBody;
}
const names = async (query: string) => (await list(query)).items.map((item) => item.name);
const countAll = () =>
  Promise.all([ProductModel.countDocuments(), VariantModel.countDocuments(), SkuModel.countDocuments()]);

describe('categories', () => {
  it('rejects a repeated slug, also under concurrency', async () => {
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => createCategory({ name: 'Same', level: 'main' })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results) {
      if (r.status === 'rejected') expect(r.reason).toMatchObject({ status: 409, code: 'SLUG_TAKEN' });
    }
  });

  it('cannot be its own ancestor', async () => {
    const { main, sub, child } = await tree();
    for (const parent of [sub, child]) {
      await expect(
        updateCategory(sub, { name: 'Sub', level: 'sub', parent }),
      ).rejects.toMatchObject({ code: 'CATEGORY_CYCLE' });
    }
    await expect(
      updateCategory(main, { name: 'Main', level: 'child', parent: sub }),
    ).rejects.toMatchObject({ code: 'CATEGORY_CYCLE' });
  });

  it('enforces the three levels', async () => {
    const { main, child } = await tree();
    const bad = [
      { level: 'main', parent: main },
      { level: 'sub', parent: null },
      { level: 'child', parent: main },
      { level: 'child', parent: child },
      { level: 'sub', parent: 'f'.repeat(24) },
    ];
    for (const input of bad) {
      await expect(createCategory({ name: 'Bad', ...input })).rejects.toMatchObject({
        code: 'INVALID_PARENT',
      });
    }
  });

  it('cannot change level while it has children, and can move otherwise', async () => {
    const { main, sub, child } = await tree();
    await expect(updateCategory(sub, { name: 'Sub', level: 'main' })).rejects.toMatchObject({
      code: 'CATEGORY_HAS_CHILDREN',
    });
    const moved = await updateCategory(child, { name: 'Child', level: 'sub', parent: main });
    expect(moved.level).toBe('sub');
  });

  it('keeps the tree valid when a child is added while its parent changes level', async () => {
    const main = await category('Main');
    const sub = await category('Sub', 'sub', main);
    await Promise.allSettled([
      createCategory({ name: 'Late', level: 'child', parent: sub }),
      updateCategory(sub, { name: 'Sub', level: 'main' }),
    ]);
    const parent = await CategoryModel.findById(sub).lean();
    const late = await CategoryModel.findOne({ slug: 'late' }).lean();
    expect(parent?.level).toBe(late ? 'sub' : 'main');
  });

  it('shows only active branches, in order', async () => {
    const b = await category('B', 'main', null, { order: 2 });
    await category('A', 'main', null, { order: 1 });
    await category('B sub', 'sub', b);
    const off = await category('Off', 'main', null, { active: false });
    await category('Under off', 'sub', off);
    const res = await request(app).get('/api/v1/categories').expect(200);
    expect(res.body).toEqual({
      items: [
        { name: 'A', slug: 'a', children: [] },
        { name: 'B', slug: 'b', children: [{ name: 'B sub', slug: 'b-sub', children: [] }] },
      ],
    });
  });
});

describe('attributes', () => {
  it('are unique by name and hold no repeated values', async () => {
    await createAttribute({ name: 'Colour', values: ['Red'] });
    await expect(createAttribute({ name: 'colour', values: [] })).rejects.toMatchObject({
      code: 'ATTRIBUTE_TAKEN',
    });
    await expect(createAttribute({ name: 'Size', values: ['S', 's'] })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });
});

describe('products', () => {
  it('rejects a repeated slug', async () => {
    await createProduct(product({ slug: 'same' }));
    await expect(createProduct(product({ slug: 'same' }))).rejects.toMatchObject({ code: 'SLUG_TAKEN' });
  });

  it.each([
    ['product and product', { sku: 'TAKEN' }],
    ['product and variant', { variants: [{ sku: 'taken', stock: 1 }] }],
    ['variant and variant', { variants: [{ sku: 'TAKEN-V', stock: 1 }] }],
    ['variant and product', { sku: 'TAKEN-V' }],
  ])('rejects a SKU shared by %s, and leaves nothing behind', async (_label, overrides) => {
    await createProduct(product({ sku: 'TAKEN', variants: [{ sku: 'TAKEN-V', stock: 1 }] }));
    const before = await countAll();
    await expect(createProduct(product(overrides))).rejects.toMatchObject({ status: 409, code: 'SKU_TAKEN' });
    expect(await countAll()).toEqual(before);
  });

  it('rejects repeated SKUs and repeated options within one product', async () => {
    const pair = (a: string, b: string, sizeB: string) => [
      { sku: a, stock: 1, size: 'S' },
      { sku: b, stock: 1, size: sizeB },
    ];
    await expect(createProduct(product({ variants: pair('X', 'x', 'M') }))).rejects.toMatchObject({
      code: 'SKU_TAKEN',
    });
    await expect(createProduct(product({ variants: pair('X1', 'X2', 'S') }))).rejects.toMatchObject({
      code: 'DUPLICATE_VARIANT',
    });
  });

  it.each([
    ['product', { price: 100_001 }],
    ['variant', { variants: [{ sku: 'V', stock: 1, price: 100_001 }] }],
  ])('rejects a %s price above the MRP', async (_label, overrides) => {
    await expect(createProduct(product(overrides))).rejects.toMatchObject({ code: 'PRICE_ABOVE_MRP' });
  });

  it.each([
    { price: 799.5 },
    { price: 0 },
    { price: -1 },
    { price: '80000' },
    { mrp: Number.MAX_SAFE_INTEGER },
    { variants: [] },
    { variants: [{ sku: 'V', stock: -1 }] },
    { variants: [{ sku: 'V', stock: 1.5 }] },
    { images: [{ url: 'javascript:alert(1)' }] },
    { images: [{ url: '//evil.example/x' }] },
    { slug: 'Bad Slug' },
    { sku: '' },
    { name: 'a\0b' },
    { name: 'a\nb' },
    { fabric: '\0' },
    { brand: '\ud800' },
    { description: 'a\0b' },
    { images: [{ url: '/a\0.svg' }] },
    { images: [{ url: '/a.svg', alt: '\x07' }] },
    { variants: [{ sku: 'V', stock: 1, size: 'S\0' }] },
    { seo: { title: '\0' } },
    { flags: ['nope'] },
    { category: { $ne: null } },
    { variants: [{ sku: 'V', stock: 1, colour: { name: 'Red', hex: 'red' } }] },
  ])('rejects invalid input %j', async (overrides) => {
    await expect(createProduct(product(overrides))).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
    });
  });

  it('keeps newlines and tabs in descriptions, and emoji in names', async () => {
    await createProduct(product({ name: 'Silk 🌸', slug: 'multi', description: 'One\n\tTwo' }));
    const res = await request(app).get('/api/v1/products/multi').expect(200);
    expect(res.body).toMatchObject({ name: 'Silk 🌸', description: 'One\n\tTwo' });
  });

  it('is also protected at the model level', async () => {
    const base = { name: 'x', slug: 'x', sku: 'X', searchText: 'x', mrp: 100 };
    await expect(ProductModel.create({ ...base, price: 101 })).rejects.toThrow('MRP');
    await expect(ProductModel.create({ ...base, price: 1.5 })).rejects.toThrow('whole number');
  });

  it('rejects an unknown category and a name that makes no slug', async () => {
    await expect(createProduct(product({ category: 'f'.repeat(24) }))).rejects.toMatchObject({
      code: 'INVALID_CATEGORY',
    });
    await expect(createProduct(product({ name: 'साड़ी' }))).rejects.toMatchObject({ code: 'SLUG_REQUIRED' });
  });

  it('shows the price of the cheapest variant', async () => {
    await createProduct(
      product({
        variants: [
          { sku: 'C1', stock: 1, size: 'S', price: 90_000 },
          { sku: 'C2', stock: 1, size: 'M', price: 60_000, mrp: 70_000 },
        ],
      }),
    );
    expect((await list('')).items[0]).toMatchObject({ price: 60_000, mrp: 70_000 });
  });

  it('returns a full product with 55 variants and its category path', async () => {
    const { child } = await tree();
    const variants = Array.from({ length: 55 }, (_, i) => ({ sku: `B-${i}`, size: `S${i}`, stock: i }));
    await createProduct(product({ slug: 'big', category: child, variants }));
    const res = await request(app).get('/api/v1/products/big').expect(200);
    const body = res.body as { variants: { size: string }[]; categories: { slug: string }[] };
    expect(body.variants.map((v) => v.size)).toEqual(variants.map((v) => v.size));
    expect(body.categories.map((c) => c.slug)).toEqual(['main', 'sub', 'child']);
    expect(res.text).not.toMatch(/searchText|salesCount|_id|status/);
  });

  it.each(['draft', 'inactive'])('never shows a %s product', async (status) => {
    await createProduct(product({ slug: 'hidden', name: 'Hidden', status, flags: ['trending'] }));
    await request(app).get('/api/v1/products/hidden').expect(404);
    const queries = ['', 'search=hidden', 'flag=trending', 'status=draft', 'status=inactive', 'minPrice=1'];
    for (const query of queries) expect((await list(query)).total).toBe(0);
  });

  it.each(['nope', 'Bad%20Slug', '%24ne', 'a'.repeat(500)])('answers 404 for the slug %s', async (slug) => {
    const res = await request(app).get(`/api/v1/products/${slug}`);
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: 'PRODUCT_NOT_FOUND' } });
  });
});

describe('product list', () => {
  it('returns card fields only', async () => {
    await createProduct(product({ description: 'long text', images: [{ url: '/a.svg' }, { url: '/b.svg' }] }));
    const [item] = (await list('')).items;
    expect(Object.keys(item ?? {}).sort()).toEqual([
      'fabric', 'flags', 'id', 'image', 'inStock', 'mrp', 'name', 'price', 'rating', 'slug',
    ]);
    expect(item).toMatchObject({ image: { url: '/a.svg', alt: '' }, inStock: true });
  });

  it('reports out of stock only when every variant is', async () => {
    await createProduct(product({ name: 'Out', variants: [{ sku: 'O1', stock: 0 }] }));
    await createProduct(
      product({
        name: 'Part',
        variants: [
          { sku: 'O2', stock: 0, size: 'S' },
          { sku: 'O3', stock: 1, size: 'M' },
        ],
      }),
    );
    const stock = Object.fromEntries((await list('')).items.map((i) => [i.name, i.inStock]));
    expect(stock).toEqual({ Out: false, Part: true });
  });

  it('includes products of descendant categories, also after a move', async () => {
    const { main, sub, child } = await tree();
    const other = await category('Other');
    const placed = { 'In main': main, 'In sub': sub, 'In child': child, 'In other': other };
    for (const [name, id] of Object.entries(placed)) await createProduct(product({ name, category: id }));
    expect((await names('category=main')).sort()).toEqual(['In child', 'In main', 'In sub']);
    expect((await names('category=sub')).sort()).toEqual(['In child', 'In sub']);
    expect(await names('category=child')).toEqual(['In child']);
    await updateCategory(sub, { name: 'Sub', slug: 'sub', level: 'sub', parent: other });
    expect(await names('category=main')).toEqual(['In main']);
  });

  it.each(['missing', 'off', 'under-off'])('answers 404 for the category %s', async (slug) => {
    const off = await category('Off', 'main', null, { active: false });
    await category('Under off', 'sub', off);
    await request(app).get(`/api/v1/products?category=${slug}`).expect(404);
  });

  it('combines every filter', async () => {
    const { child } = await tree();
    const match = { category: child, fabric: 'Silk', flags: ['festive'], mrp: 60_000, price: 50_000 };
    await createProduct(product({ ...match, name: 'Match' }));
    await createProduct(product({ ...match, name: 'Wrong price', price: 60_000 }));
    await createProduct(product({ ...match, name: 'Wrong flag', flags: ['regular'] }));
    await createProduct(product({ ...match, name: 'Wrong fabric', fabric: 'Cotton' }));
    await createProduct(product({ ...match, name: 'Wrong category', category: null }));
    const all = 'category=main&minPrice=50000&maxPrice=50000&flag=festive&search=silk&sort=price-asc';
    expect(await names(all)).toEqual(['Match']);
    expect((await list('category=main&flag=festive,regular')).total).toBe(4);
    expect((await list('flag=festive&flag=regular')).total).toBe(5);
    expect((await list('category=main&minPrice=50001')).total).toBe(1);
  });

  it('treats search as literal words', async () => {
    await createProduct(product({ name: 'Red (50%) Silk', slug: 'red-silk' }));
    await createProduct(product({ name: 'Blue Cotton', brand: 'Weaver' }));
    expect(await names('search=SILK%20red')).toEqual(['Red (50%) Silk']);
    expect(await names(`search=${encodeURIComponent('(50%)')}`)).toEqual(['Red (50%) Silk']);
    expect(await names('search=weaver')).toEqual(['Blue Cotton']);
    for (const pattern of ['.*', '^', '(a+)+$', '[a-z]', '\\w', '$where', '|']) {
      expect(await names(`search=${encodeURIComponent(pattern)}`)).toEqual([]);
    }
    expect((await list('search=%20%20')).total).toBe(2);
  });

  it('sorts', async () => {
    await createProduct(product({ name: 'Old cheap', price: 10_000 }));
    await createProduct(product({ name: 'New dear', price: 90_000 }));
    await ProductModel.collection.updateOne(
      { name: 'Old cheap' },
      { $set: { salesCount: 9, createdAt: new Date(0) } },
    );
    expect(await names('')).toEqual(['New dear', 'Old cheap']);
    expect(await names('sort=price-asc')).toEqual(['Old cheap', 'New dear']);
    expect(await names('sort=price-desc')).toEqual(['New dear', 'Old cheap']);
    expect(await names('sort=popularity')).toEqual(['Old cheap', 'New dear']);
  });

  it.each(['newest', 'price-asc', 'price-desc', 'popularity'])('pages stably by %s on ties', async (sort) => {
    for (let i = 0; i < 13; i++) await createProduct(product());
    await ProductModel.collection.updateMany({}, { $set: { createdAt: new Date(0) } });
    const seen: string[] = [];
    for (let page = 1; page <= 4; page++) {
      const body = await list(`sort=${sort}&pageSize=4&page=${page}`);
      expect(body).toMatchObject({ total: 13, pageCount: 4, page, pageSize: 4 });
      seen.push(...body.items.map((i) => i.slug));
    }
    expect(new Set(seen).size).toBe(13);
    expect((await list('page=5&pageSize=4')).items).toEqual([]);
  });

  it('caps the page size', async () => {
    expect((await list('pageSize=5000')).pageSize).toBe(48);
  });

  it.each([
    'page=0', 'page=-1', 'page=abc', 'page=1.5', 'page=99999999', 'pageSize=0', 'pageSize=x',
    'minPrice=-5', 'minPrice=1e5', 'minPrice=200&maxPrice=100', 'sort=name', 'sort=constructor',
    'flag=nope', 'flag=', 'category=Bad%20Slug', 'search=a&search=b', 'search=%00', 'search=si%00lk', 'search=a%1Fb', 'search=a%0Ab', 'search=a%C2%85b', `search=${'a'.repeat(101)}`,
  ])('rejects %s', async (query) => {
    const res = await request(app).get(`/api/v1/products?${query}`);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('ignores operator-style parameters', async () => {
    await createProduct(product({ status: 'draft' }));
    expect((await list('status[$ne]=active&search[$regex]=.*')).total).toBe(0);
  });

  it('answers 503 when the database is away', async () => {
    const current = database.current();
    await current.connection.close();
    try {
      await request(app).get('/api/v1/products').expect(503);
    } finally {
      await current.connect();
    }
  });
});
