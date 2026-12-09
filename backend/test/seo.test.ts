import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createCategory } from '../src/modules/catalogue/category.service.js';
import { createProduct } from '../src/modules/catalogue/product.service.js';
import { AboutPageModel, BlogModel, StaticPageModel } from '../src/modules/content/content.model.js';
import { SettingsModel } from '../src/modules/settings/settings.js';
import { testApp } from './helpers.js';
import { useDatabase } from './with-database.js';

useDatabase('seo');
const root = mkdtempSync(path.join(tmpdir(), 'seo-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const TEMPLATE = `<!doctype html><html><head><link rel="icon" href="/favicon.png" type="image/png" /><title>Loading…</title></head><body><div id="root"></div></body></html>`;
const build = (name: string) => {
  mkdirSync(path.join(root, name, 'assets'), { recursive: true });
  writeFileSync(path.join(root, name, 'index.html'), TEMPLATE);
  return path.join(root, name);
};
const frontend = { website: build('website'), admin: build('admin'), vendor: build('vendor') };
const env = { STORE_NAME: 'Test Store', PUBLIC_URL: 'http://shop.test', RATE_LIMIT_MAX: '100000' };
const app = testApp(env, { frontend });

const EVIL = `</script><script>alert(1)</script>" onload="x $& $1 $\` <!--`;
const page = async (url: string, status = 200) => (await request(app).get(url).expect(status)).text;
const attribute = (html: string, start: string) => new RegExp(`${start}="([^"]*)"`).exec(html)?.[1];
const canonical = (html: string) => attribute(html, 'rel="canonical" href');
const meta = (html: string, name: string) => attribute(html, `(?:name|property)="${name}" content`);
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const linked = (html: string) =>
  [...html.matchAll(/<script data-page type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1] ?? '') as Record<string, unknown>);
const boot = (html: string) => JSON.parse(/<script id="boot" type="application\/json">(.*?)<\/script>/.exec(html)?.[1] ?? '{}') as Record<string, unknown>;

async function product(extra = {}) {
  const category = await createCategory({ name: 'Sarees', level: 'main' });
  await createProduct({
    name: 'Red saree', slug: 'red-saree', sku: 'R-1', mrp: 200_000, price: 150_050, status: 'active', category: category._id.toHexString(),
    description: 'A red saree.', variants: [{ sku: 'R-1-V', stock: 2 }], ...extra,
  });
}

beforeEach(async () => {
  await Promise.all([AboutPageModel.deleteMany(), BlogModel.deleteMany(), StaticPageModel.deleteMany()]);
});

describe('what a page says without JavaScript', () => {
  it('describes a product (AC1)', async () => {
    await product();
    const html = await page('/product/red-saree?utm_source=x');
    expect(titleOf(html)).toBe('Red saree | Test Store');
    expect(meta(html, 'description')).toBe('A red saree.');
    expect(canonical(html)).toBe('http://shop.test/product/red-saree');
    expect(meta(html, 'og:title')).toBe('Red saree');
    expect(meta(html, 'og:type')).toBe('product');
    expect(meta(html, 'og:url')).toBe('http://shop.test/product/red-saree');
    expect(meta(html, 'robots')).toBeUndefined();
    const [about, crumbs] = linked(html);
    expect(about).toMatchObject({
      '@type': 'Product', name: 'Red saree', sku: 'R-1',
      offers: { '@type': 'Offer', price: '1500.50', priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
    });
    expect(about).not.toHaveProperty('aggregateRating');
    const items = crumbs?.itemListElement as { name: string; item: string; position: number }[];
    expect(items.map((i) => i.name)).toEqual(['Home', 'Products', 'Sarees', 'Red saree']);
    expect(items[2]?.item).toMatch(/^http:\/\/shop\.test\/products\?category=/);
    const api = await request(app).get('/api/v1/products/red-saree').expect(200);
    expect(boot(html)['/products/red-saree']).toEqual(api.body);
  });

  it('escapes what people typed', async () => {
    await product({ name: `Saree ${EVIL}`, description: EVIL, seo: { title: EVIL, description: EVIL } });
    const html = await page('/product/red-saree');
    expect(html).not.toContain('alert(1)</script>');
    expect(html).not.toContain('<script>alert');
    // In JSON the quote has a backslash before it; nowhere else is there one.
    expect(html.replaceAll('\\"', '')).not.toContain('" onload=');
    // The template's own elements and nothing else.
    expect(html.match(/<\/script>/g)).toHaveLength(3);
    expect(html.match(/<body>/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(titleOf(html)).toContain('$&amp; $1 $`');
    expect((linked(html)[0] as { name: string }).name).toBe(`Saree ${EVIL}`.trim());
  });

  it('gives every page its own title and one address', async () => {
    await product();
    await BlogModel.create({ slug: 'a-post', title: 'A post', excerpt: 'Short', bodyHtml: '<p>Long</p>', status: 'published', publishedAt: new Date(0) });
    const tree = (await request(app).get('/api/v1/categories')).body as { items: { slug: string }[] };
    const category = `/products?category=${tree.items[0]?.slug}`;
    const rows: [string, string, string | undefined][] = [
      ['/', 'Test Store', '/'],
      ['/index.html', 'Test Store', '/'],
      ['/?ref=1', 'Test Store', '/'],
      ['/products', 'All Products | Test Store', '/products'],
      ['/products/', 'All Products | Test Store', '/products'],
      ['/products?page=2', 'All Products | Test Store', '/products?page=2'],
      ['/products?sort=price-asc', 'All Products | Test Store', undefined],
      ['/products?search=%3Cscript%3E', 'All Products | Test Store', undefined],
      [category, 'Sarees | Test Store', category],
      ['/contact', 'Contact Us | Test Store', '/contact'],
      ['/blogs', 'Blogs | Test Store', '/blogs'],
      ['/blog/a-post', 'A post | Test Store', '/blog/a-post'],
      ['/cart', 'Test Store', undefined],
      ['/account/orders/ORD-1', 'Test Store', undefined],
    ];
    for (const [url, title, address] of rows) {
      const html = await page(url);
      expect([url, titleOf(html), canonical(html)]).toEqual([url, title, address && `http://shop.test${address}`]);
      expect(meta(html, 'robots')).toBe(address ? undefined : 'noindex');
    }
  });

  it.each([
    '//', '///', '//example.com/', '//products', '/nope', '/product/nope', '/product/red-saree/more', '/blog/nope', '/products?category=nope', '/product/%00', '/account/nope',
    '/__proto__', '/product/[$ne]', '/products?category[$ne]=x&category=$where',
  ])('answers %s with 404 and the same page', async (url) => {
    const html = await page(url, 404);
    expect(titleOf(html)).toBe('Page not found | Test Store');
    expect(meta(html, 'robots')).toBe('noindex');
    expect(html).toContain('<div id="root">');
  });

  it.each(['/%', '/%E0%A4%A'])('refuses the broken address %s', async (url) => {
    await request(app).get(url).expect(400);
  });

  it('keeps drafts and posts of the future back', async () => {
    await product({ status: 'draft' });
    await BlogModel.create({ slug: 'later', title: 'Later', bodyHtml: '<p>x</p>', status: 'published', publishedAt: new Date(Date.now() + 86_400_000) });
    await BlogModel.create({ slug: 'draft', title: 'Draft', bodyHtml: '<p>x</p>', status: 'draft' });
    for (const url of ['/product/red-saree', '/blog/later', '/blog/draft']) await page(url, 404);
    const sitemap = await page('/sitemap.xml');
    for (const slug of ['red-saree', 'later', 'draft']) expect(sitemap).not.toContain(slug);
  });

  it('does not offer sample texts to search engines', async () => {
    await StaticPageModel.create({ _id: 'shipping', slug: 'shipping', title: 'Shipping', bodyHtml: '<p>a</p>', isPlaceholder: true });
    await StaticPageModel.create({ _id: 'returns', slug: 'returns', title: 'Returns', bodyHtml: '<p>b</p>', isPlaceholder: false });
    expect(meta(await page('/shipping'), 'robots')).toBe('noindex');
    expect(canonical(await page('/returns'))).toBe('http://shop.test/returns');
    const sitemap = await page('/sitemap.xml');
    expect(sitemap).toContain('<loc>http://shop.test/returns</loc>');
    expect(sitemap).not.toContain('/shipping');
  });

  it('uses the icon of the settings', async () => {
    await SettingsModel.updateOne({ _id: 'store' }, { $set: { favicon: { url: '/api/v1/media/local/icon.png', publicId: 'icon' } } }, { upsert: true });
    expect(await page('/')).toContain('<link rel="icon" href="/api/v1/media/local/icon.png">');
  });

  it('answers HEAD, and nothing personal is in the page', async () => {
    await request(app).head('/').expect(200);
    const html = await page('/');
    expect(Object.keys(boot(html)).sort()).toEqual(['/categories', '/config/public', '/home', '/settings/public']);
    for (const key of ['/categories', '/config/public', '/home', '/settings/public']) {
      expect(boot(html)[key]).toEqual((await request(app).get(`/api/v1${key}`)).body);
    }
  });

  it('is the plain page with 503 without a database', async () => {
    const res = await request(testApp(env, { frontend, database: { isReady: () => Promise.resolve(false) } })).get('/product/x').expect(503);
    expect(res.text).toBe(TEMPLATE);
  });

  it('limits pages but not files', async () => {
    const limited = testApp({ ...env, RATE_LIMIT_MAX: '2' }, { frontend });
    await request(limited).get('/').expect(200);
    await request(limited).get('/sitemap.xml').expect(200);
    await request(limited).get('/').expect(429);
    await request(limited).get('/robots.txt').expect(200);
  });
});

describe('robots.txt and sitemap.xml', () => {
  it('names the sitemap and closes personal pages', async () => {
    const res = await request(app).get('/robots.txt').expect(200).expect('Content-Type', /text\/plain/);
    expect(res.text).toContain('Sitemap: http://shop.test/sitemap.xml');
    for (const closed of ['/admin', '/api/', '/account', '/cart', '/checkout']) expect(res.text).toContain(`Disallow: ${closed}\n`);
  });

  it('lists what can be bought and read, with working addresses', async () => {
    await product();
    const res = await request(app).get('/sitemap.xml').expect(200).expect('Content-Type', /application\/xml/);
    const urls = [...res.text.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => (m[1] ?? '').replace('&amp;', '&'));
    expect(urls).toContain('http://shop.test/product/red-saree');
    expect(urls.some((u) => u.includes('/products?category='))).toBe(true);
    for (const url of urls) {
      expect(url.startsWith('http://shop.test/')).toBe(true);
      const html = await page(url.slice('http://shop.test'.length));
      expect(canonical(html)).toBe(url);
    }
  });
});

describe('compression', () => {
  const encoding = async (url: string) => (await request(app).get(url).set('Accept-Encoding', 'gzip')).headers['content-encoding'];
  it('is used for what everybody sees, not for what one person sees', async () => {
    for (let i = 0; i < 8; i += 1) {
      await createProduct({ name: `P ${i}`, sku: `C-${i}`, mrp: 100, price: 100, status: 'active', variants: [{ sku: `C-${i}-V`, stock: 1 }] });
    }
    expect(await encoding('/')).toBe('gzip');
    expect(await encoding('/api/v1/products')).toBe('gzip');
    expect(await encoding('/api/v1/auth/session')).toBeUndefined();
    expect(await encoding('/api/v1/cart')).toBeUndefined();
    // Addresses are found in any case, so the rule is applied in any case.
    expect(await encoding('/API/V1/CART')).toBeUndefined();
  });
});

describe('operators in place of text', () => {
  it.each([
    '/api/v1/products?search[$ne]=x', '/api/v1/products?category[$gt]=', '/api/v1/products?sort[$where]=1', '/api/v1/products?minPrice[$gt]=0',
    '/api/v1/products?flag[]=x&flag[]=y', '/api/v1/content/blogs?page[$gt]=0',
  ])('%s is refused or ignored, never run', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBeLessThan(500);
    if (res.status === 200) {
      const plainAnswer = await request(app).get(url.split('?')[0] ?? '');
      expect(res.body).toEqual(plainAnswer.body);
    }
  });

  it.each([
    ['/api/v1/auth/admin/sign-in', { email: { $ne: null }, password: { $ne: null } }],
    ['/api/v1/auth/admin/forgot-password', { email: { $gt: '' } }],
    ['/api/v1/newsletter/subscribe', { email: { $ne: 'x' } }],
    ['/api/v1/support/tickets', { email: { $ne: 'x' }, name: { $ne: 'x' }, message: { $ne: 'x' } }],
  ])('%s refuses operators', async (url, body) => {
    const res = await request(app).post(url).set('Origin', 'http://shop.test').send(body);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
