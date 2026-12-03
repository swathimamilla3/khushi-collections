import { type RequestHandler, Router } from 'express';
import type { Config } from '../../config/config.js';
import { CategoryModel } from '../catalogue/category.model.js';
import { publicCategoryTree } from '../catalogue/category.service.js';
import { ProductModel } from '../catalogue/product.model.js';
import { AboutPageModel, BlogModel, StaticPageModel } from '../content/content.model.js';
import { pageInfo } from './pages.js';
import { escapeHtml, renderPage } from './render.js';

/** The protocol's limit for one file. */
const MAX_URLS = 50_000;
const HOUR = 3_600;

async function* addresses(now: Date): AsyncGenerator<{ path: string; changed?: Date | undefined }> {
  for (const path of ['/', '/products', '/contact', '/blogs', '/faqs']) yield { path };
  const about = await AboutPageModel.findOne({ _id: 'about', isPlaceholder: false }, 'updatedAt').lean<{ updatedAt?: Date }>();
  if (about) yield { path: '/about', changed: about.updatedAt };
  // Placeholders are not for search engines.
  for (const page of await StaticPageModel.find({ isPlaceholder: false }, 'slug updatedAt').lean<{ slug: string; updatedAt?: Date }[]>()) {
    yield { path: `/${page.slug}`, changed: page.updatedAt };
  }
  const slugs: string[] = [];
  const collect = (nodes: Awaited<ReturnType<typeof publicCategoryTree>>) => {
    for (const node of nodes) {
      slugs.push(node.slug);
      collect(node.children);
    }
  };
  collect(await publicCategoryTree());
  const changes = await CategoryModel.find({ slug: { $in: slugs } }, 'slug updatedAt').lean<{ slug: string; updatedAt?: Date }[]>();
  const changedAt = new Map(changes.map((c) => [c.slug, c.updatedAt]));
  for (const slug of slugs) yield { path: `/products?category=${encodeURIComponent(slug)}`, changed: changedAt.get(slug) };
  for await (const p of ProductModel.find({ status: 'active' }, 'slug updatedAt').sort({ _id: 1 }).lean<{ slug: string; updatedAt?: Date }[]>().cursor()) {
    const product: { slug: string; updatedAt?: Date } = p;
    yield { path: `/product/${product.slug}`, changed: product.updatedAt };
  }
  const posts = BlogModel.find({ status: 'published', publishedAt: { $lte: now } }, 'slug updatedAt');
  for (const post of await posts.lean<{ slug: string; updatedAt?: Date }[]>()) yield { path: `/blog/${post.slug}`, changed: post.updatedAt };
}

export function seoRoutes(config: Config, limit: RequestHandler): Router {
  const router = Router();
  const absolute = (path: string) => new URL(path, config.publicUrl).href;

  router.get('/robots.txt', (_req, res) => {
    const closed = ['/admin', '/api/', '/account', '/cart', '/checkout', '/payment/', '/thank-you', '/track-order', '/wishlist', '/newsletter/'];
    res.setHeader('Cache-Control', `public, max-age=${HOUR}`);
    res.type('text/plain').send(
      ['User-agent: *', ...closed.map((path) => `Disallow: ${path}`), '', `Sitemap: ${absolute('/sitemap.xml')}`, ''].join('\n'),
    );
  });

  router.get('/sitemap.xml', limit, async (_req, res) => {
    const urls: string[] = [];
    for await (const { path, changed } of addresses(new Date())) {
      if (urls.length >= MAX_URLS) break;
      urls.push(`<url><loc>${escapeHtml(absolute(path))}</loc>${changed ? `<lastmod>${changed.toISOString()}</lastmod>` : ''}</url>`);
    }
    res.setHeader('Cache-Control', `public, max-age=${HOUR}`);
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    );
  });
  return router;
}

/** The website's page with its own metadata. The page itself is still drawn in the browser. */
export function pageHandler(config: Config, template: string, isReady: () => Promise<boolean>): RequestHandler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html');
    // Without a database the page says itself that the store is unavailable; search engines come back later.
    if (!(await isReady())) {
      res.status(503).send(template);
      return;
    }
    try {
      const page = await pageInfo(config, req.originalUrl, (section, err) => req.log.error({ section, err }, 'home section failed'));
      res.status(page.status).send(renderPage(template, config, page));
    } catch (err) {
      req.log.error({ err }, 'page metadata failed');
      res.status(503).send(template);
    }
  };
}
