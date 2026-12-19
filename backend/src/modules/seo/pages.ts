import type { Config } from '../../config/config.js';
import { AppError } from '../../http/errors.js';
import { publicCategoryTree } from '../catalogue/category.service.js';
import { getProduct } from '../catalogue/product.service.js';
import { POLICY_SLUGS } from '../content/content.model.js';
import { getAboutPage, getPublishedBlog, getStaticPage } from '../content/content.service.js';
import { homePage } from '../home/home.service.js';
import { getPublicConfig } from '../public-config/public-config.service.js';
import { publicSettings } from '../settings/settings.js';

export interface PageInfo {
  status: 200 | 404;
  /** Without the store's name. Null is the store's name alone. */
  title: string | null;
  description: string;
  /** A path with its query. Null is a page that is not for search engines. */
  canonical: string | null;
  image: string | null;
  /** Pixel size of `image`, when known, so social cards render a large image. */
  imageSize: { width: number; height: number } | null;
  type: 'website' | 'product' | 'article';
  jsonLd: object[];
  favicon: string | null;
  /** Answers the page asks the API for first, by path. Only what every visitor sees. */
  boot: Record<string, unknown>;
}

const plain = (text: string, max = 160) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};
const withoutTags = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Pages about one visitor. */
const PRIVATE = [
  '/cart', '/checkout', '/payment/success', '/payment/failure', '/thank-you', '/track-order', '/wishlist', '/newsletter/confirm',
  '/newsletter/unsubscribe', '/account', '/account/addresses', '/account/orders',
];
const PRIVATE_ORDER = /^\/account\/orders\/[^/]+(\/invoice)?$/;

const breadcrumb = (config: Config, items: readonly { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(({ name, path }, i) => ({ '@type': 'ListItem', position: i + 1, name, item: new URL(path, config.publicUrl).href })),
});

const rupees = (paise: number) => (paise / 100).toFixed(2);
const categoryUrl = (slug: string) => `/products?category=${encodeURIComponent(slug)}`;

/**
 * A 1200×630 landscape JPEG for social link previews. WhatsApp and Facebook only
 * render the big image card when the image is a widely supported format in roughly
 * 1.91:1 with declared dimensions; a tall product photo is dropped and the site icon
 * shown instead. For a Cloudinary upload URL we swap in a fixed social crop; any other
 * URL is used as-is without a declared size.
 */
function socialImage(url: string | undefined): { url: string; size: { width: number; height: number } | null } | null {
  if (!url) return null;
  const marker = '/image/upload/';
  const at = url.indexOf(marker);
  if (at < 0) return { url, size: null };
  const after = url.slice(at + marker.length);
  // Drop a leading transformation segment (it is not a version, which looks like v<digits>).
  const path = /^v\d+\//.test(after) ? after : after.slice(after.indexOf('/') + 1);
  const transform = 'c_fill,g_auto,w_1200,h_630,f_jpg,q_auto';
  return { url: `${url.slice(0, at + marker.length)}${transform}/${path}`, size: { width: 1200, height: 630 } };
}

type Report = (section: string, err: unknown) => void;
type Part = Partial<Omit<PageInfo, 'status' | 'favicon'>> & Pick<PageInfo, 'title'>;

async function productPage(config: Config, slug: string): Promise<Part> {
  const product = await getProduct(slug);
  const path = `/product/${product.slug}`;
  const prices = product.variants.map((v) => v.price);
  const low = Math.min(product.price, ...prices);
  const high = Math.max(product.price, ...prices);
  const offer = {
    priceCurrency: config.store.currency,
    availability: `https://schema.org/${product.variants.some((v) => v.stock > 0) ? 'InStock' : 'OutOfStock'}`,
    url: new URL(path, config.publicUrl).href,
  };
  const description = plain(product.seo.description || product.description || product.name);
  const social = socialImage(product.images[0]?.url);
  return {
    title: product.seo.title || product.name,
    description,
    canonical: path,
    image: social?.url ?? null,
    imageSize: social?.size ?? null,
    type: 'product',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        sku: product.sku,
        description,
        image: product.images.map((i) => new URL(i.url, config.publicUrl).href),
        ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
        offers:
          low === high
            ? { '@type': 'Offer', price: rupees(low), ...offer }
            : { '@type': 'AggregateOffer', lowPrice: rupees(low), highPrice: rupees(high), offerCount: prices.length, ...offer },
        ...(product.rating.count > 0
          ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating.average, reviewCount: product.rating.count } }
          : {}),
      },
      breadcrumb(config, [
        { name: 'Home', path: '/' },
        { name: 'Products', path: '/products' },
        ...product.categories.map((c) => ({ name: c.name, path: categoryUrl(c.slug) })),
        { name: product.name, path },
      ]),
    ],
    boot: { [`/products/${product.slug}`]: product },
  };
}

type Tree = Awaited<ReturnType<typeof publicCategoryTree>>;
function findCategory(tree: Tree, slug: string, above: Tree = []): Tree | null {
  for (const node of tree) {
    const path = [...above, node];
    if (node.slug === slug) return path;
    const found = findCategory(node.children, slug, path);
    if (found) return found;
  }
  return null;
}

function listPage(config: Config, query: URLSearchParams, tree: Tree): Part | null {
  const category = query.get('category');
  // Every other choice shows the same products in another way.
  const filtered = ['search', 'minPrice', 'maxPrice', 'flag', 'sort'].some((name) => query.has(name));
  const page = /^[2-9]$|^[1-9]\d{1,3}$/.test(query.get('page') ?? '') ? `page=${query.get('page')}` : '';
  if (category === null) {
    return { title: 'All Products', canonical: filtered ? null : `/products${page && `?${page}`}` };
  }
  const path = findCategory(tree, category);
  const last = path?.at(-1);
  if (!path || !last) return null;
  return {
    title: last.name,
    description: path.map((c) => c.name).join(', '),
    canonical: filtered ? null : `${categoryUrl(last.slug)}${page && `&${page}`}`,
    image: last.image ?? null,
    jsonLd: [
      breadcrumb(config, [
        { name: 'Home', path: '/' },
        { name: 'Products', path: '/products' },
        ...path.map((c) => ({ name: c.name, path: categoryUrl(c.slug) })),
      ]),
    ],
  };
}

/** Null is a page that does not exist. */
async function partFor(config: Config, path: string, query: URLSearchParams, tree: Tree, report: Report): Promise<Part | null> {
  const [, first = '', second, ...rest] = path.split('/');
  if (path === '/') {
    return { title: null, canonical: '/', boot: { '/home': await homePage(report) } };
  }
  if (path === '/products') return listPage(config, query, tree);
  if (rest.length === 0 && second) {
    if (first === 'product') return productPage(config, second);
    if (first === 'blog') {
      const post = await getPublishedBlog(second);
      const url = `/blog/${post.slug}`;
      return {
        title: post.title,
        description: plain(post.excerpt || withoutTags(post.bodyHtml)),
        canonical: url,
        image: post.coverImage,
        type: 'article',
        jsonLd: [
          {
            '@context': 'https://schema.org', '@type': 'Article', headline: post.title, datePublished: post.publishedAt,
            mainEntityOfPage: new URL(url, config.publicUrl).href,
            ...(post.author ? { author: { '@type': 'Person', name: post.author } } : {}),
            ...(post.coverImage ? { image: new URL(post.coverImage, config.publicUrl).href } : {}),
          },
          breadcrumb(config, [{ name: 'Home', path: '/' }, { name: 'Blogs', path: '/blogs' }, { name: post.title, path: url }]),
        ],
      };
    }
  }
  if (path === '/about') {
    const about = await getAboutPage();
    return { title: 'About Us', description: plain(about.heroSubtitle || about.heroTitle), canonical: about.isPlaceholder ? null : path };
  }
  if (path === '/contact') return { title: 'Contact Us', canonical: path };
  if (path === '/blogs') return { title: 'Blogs', canonical: path };
  if (path === '/faqs') return { title: 'FAQs', canonical: path };
  const policy = POLICY_SLUGS.find((slug) => path === `/${slug}`);
  if (policy) {
    const page = await getStaticPage(policy);
    return { title: page.title, description: plain(withoutTags(page.bodyHtml)), canonical: page.isPlaceholder ? null : path };
  }
  if (PRIVATE.includes(path) || PRIVATE_ORDER.test(path)) return { title: null };
  return null;
}

const NOT_FOUND: Part = { title: 'Page not found' };

export async function pageInfo(config: Config, url: string, report: Report): Promise<PageInfo> {
  const [settings, tree] = await Promise.all([publicSettings(), publicCategoryTree()]);
  let part: Part | null = null;
  try {
    const { pathname, searchParams } = new URL(`http://page.invalid${url}`);
    const path = decodeURIComponent(pathname).replace(/(.)\/+$/, '$1');
    // "//" is no address of a page, however it ends.
    if (!pathname.startsWith('//')) part = await partFor(config, path === '/index.html' ? '/' : path, searchParams, tree, report);
  } catch (err) {
    const missing = err instanceof URIError || (err instanceof AppError && err.status === 404);
    if (!missing) throw err;
  }
  const organisation = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: config.store.name,
    url: config.publicUrl,
    logo: new URL(settings.logo ?? '/images/brand-logo.webp', config.publicUrl).href,
    sameAs: Object.values(settings.social).filter(Boolean),
  };
  const found = part ?? NOT_FOUND;
  return {
    status: part ? 200 : 404,
    title: found.title,
    description: found.description || plain(settings.description || settings.tagline || config.store.name),
    canonical: found.canonical ?? null,
    image: found.image ?? null,
    imageSize: found.imageSize ?? null,
    type: found.type ?? 'website',
    jsonLd: found.jsonLd ?? (found.canonical === '/' ? [organisation] : []),
    favicon: settings.favicon,
    boot: { '/config/public': getPublicConfig(config), '/settings/public': settings, '/categories': { items: tree }, ...found.boot },
  };
}
