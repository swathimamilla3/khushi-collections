import { apiRequest, noContent } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export interface HomeImage {
  url: string;
  alt: string;
  publicId?: string;
}

export interface HomeButton {
  label: string;
  href: string;
}

export interface HomeSlide {
  enabled: boolean;
  tagline: string;
  headline: string;
  text: string;
  background?: HomeImage | null;
  floating: HomeImage[];
  buttons: HomeButton[];
}

export interface HomeValueItem {
  title: string;
  text: string;
}

export interface HomeStoryStep {
  title: string;
  text: string;
}

export interface HomeSocialEntry {
  image: HomeImage;
  href: string;
}

export interface HomeRowSection {
  enabled: boolean;
  title: string;
}

export interface HomeSections {
  hero: {
    enabled: boolean;
    slides: HomeSlide[];
  };
  prices: {
    enabled: boolean;
    title: string;
    limits: number[];
  };
  categories: {
    enabled: boolean;
    title: string;
    promoText: string;
    offerLabel: string;
    offerHref?: string | null;
  };
  'new-arrival': HomeRowSection;
  'weekend-sale': HomeRowSection;
  regular: HomeRowSection;
  trending: HomeRowSection;
  bestseller: HomeRowSection;
  festive: HomeRowSection;
  story: {
    enabled: boolean;
    title: string;
    text: string;
    image?: HomeImage | null;
    steps: HomeStoryStep[];
  };
  social: {
    enabled: boolean;
    title: string;
    entries: HomeSocialEntry[];
  };
  values: {
    enabled: boolean;
    title: string;
    items: HomeValueItem[];
  };
  newsletter: {
    enabled: boolean;
    title: string;
    text: string;
  };
}

export interface AdminHomeResponse {
  sections: HomeSections;
  revision: number;
}

export interface AdminAboutPage {
  heroTitle: string;
  heroSubtitle: string;
  heritageTitle: string;
  heritageBodyHtml: string;
  artisanTitle: string;
  artisanBodyHtml: string;
  storyTitle: string;
  storyBodyHtml: string;
  footerNote: string;
  isPlaceholder: boolean;
  revision: number;
}

export type PolicySlug =
  | 'shipping'
  | 'returns'
  | 'fabric-care'
  | 'privacy-policy'
  | 'terms-conditions';

export interface AdminStaticPage {
  slug: PolicySlug;
  title: string;
  bodyHtml: string;
  isPlaceholder: boolean;
  revision: number;
  updatedAt: string | null;
}

export type BlogStatus = 'draft' | 'published';

export interface AdminBlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  tags: string[];
  coverImage: string | null;
  coverImagePublicId: string | null;
  status: BlogStatus;
  publishedAt: string | null;
  revision: number;
  updatedAt: string | null;
}

export interface AdminBlogListResponse {
  items: AdminBlogPost[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface AdminFaqItem {
  id: string;
  category: string;
  question: string;
  answerHtml: string;
  order: number;
  active: boolean;
  revision: number;
  updatedAt: string | null;
}

export interface AdminFaqListResponse {
  categories: string[];
  items: AdminFaqItem[];
}

export type SubscriberStatus = 'pending' | 'subscribed' | 'unsubscribed';

export interface AdminSubscriberItem {
  id: string;
  email: string;
  status: SubscriberStatus;
  subscribedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminSubscriberListResponse {
  items: AdminSubscriberItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

function readImage(raw: unknown): HomeImage {
  const r = new Reader(raw);
  const publicId = r.nullable('publicId', asString);
  return {
    url: r.string('url'),
    alt: r.nullable('alt', asString) ?? '',
    ...(publicId ? { publicId } : {}),
  };
}

function readRow(r: Reader, key: string): HomeRowSection {
  return r.object(key, (rowR) => ({
    enabled: rowR.boolean('enabled'),
    title: rowR.string('title'),
  }));
}

function readHomeSections(raw: unknown): HomeSections {
  const r = new Reader(raw);
  return {
    hero: r.object('hero', (heroR) => ({
      enabled: heroR.boolean('enabled'),
      slides: heroR.list('slides', (item) => {
        const s = new Reader(item);
        return {
          enabled: s.boolean('enabled'),
          tagline: s.nullable('tagline', asString) ?? '',
          headline: s.string('headline'),
          text: s.nullable('text', asString) ?? '',
          background: s.nullable('background', readImage),
          floating: s.list('floating', readImage),
          buttons: s.list('buttons', (b) => {
            const br = new Reader(b);
            return { label: br.string('label'), href: br.string('href') };
          }),
        };
      }),
    })),
    prices: r.object('prices', (pricesR) => ({
      enabled: pricesR.boolean('enabled'),
      title: pricesR.string('title'),
      limits: pricesR.list('limits', (v) => {
        if (typeof v !== 'number') throw unexpected();
        return v;
      }),
    })),
    categories: r.object('categories', (catR) => ({
      enabled: catR.boolean('enabled'),
      title: catR.string('title'),
      promoText: catR.nullable('promoText', asString) ?? '',
      offerLabel: catR.nullable('offerLabel', asString) ?? '',
      offerHref: catR.nullable('offerHref', asString),
    })),
    'new-arrival': readRow(r, 'new-arrival'),
    'weekend-sale': readRow(r, 'weekend-sale'),
    regular: readRow(r, 'regular'),
    trending: readRow(r, 'trending'),
    bestseller: readRow(r, 'bestseller'),
    festive: readRow(r, 'festive'),
    story: r.object('story', (storyR) => ({
      enabled: storyR.boolean('enabled'),
      title: storyR.nullable('title', asString) ?? '',
      text: storyR.nullable('text', asString) ?? '',
      image: storyR.nullable('image', readImage),
      steps: storyR.list('steps', (st) => {
        const sr = new Reader(st);
        return {
          title: sr.string('title'),
          text: sr.nullable('text', asString) ?? '',
        };
      }),
    })),
    social: r.object('social', (socialR) => ({
      enabled: socialR.boolean('enabled'),
      title: socialR.string('title'),
      entries: socialR.list('entries', (en) => {
        const er = new Reader(en);
        return {
          image: er.object('image', (imgR) => {
            const publicId = imgR.nullable('publicId', asString);
            return {
              url: imgR.string('url'),
              alt: imgR.nullable('alt', asString) ?? '',
              ...(publicId ? { publicId } : {}),
            };
          }),
          href: er.string('href'),
        };
      }),
    })),
    values: r.object('values', (valuesR) => ({
      enabled: valuesR.boolean('enabled'),
      title: valuesR.string('title'),
      items: valuesR.list('items', (va) => {
        const vr = new Reader(va);
        return {
          title: vr.string('title'),
          text: vr.nullable('text', asString) ?? '',
        };
      }),
    })),
    newsletter: r.object('newsletter', (newsR) => ({
      enabled: newsR.boolean('enabled'),
      title: newsR.string('title'),
      text: newsR.nullable('text', asString) ?? '',
    })),
  };
}

function readAbout(raw: unknown): AdminAboutPage {
  const r = new Reader(raw);
  return {
    heroTitle: r.string('heroTitle'),
    heroSubtitle: r.nullable('heroSubtitle', asString) ?? '',
    heritageTitle: r.nullable('heritageTitle', asString) ?? '',
    heritageBodyHtml: r.nullable('heritageBodyHtml', asString) ?? '',
    artisanTitle: r.nullable('artisanTitle', asString) ?? '',
    artisanBodyHtml: r.nullable('artisanBodyHtml', asString) ?? '',
    storyTitle: r.nullable('storyTitle', asString) ?? '',
    storyBodyHtml: r.nullable('storyBodyHtml', asString) ?? '',
    footerNote: r.nullable('footerNote', asString) ?? '',
    isPlaceholder: r.boolean('isPlaceholder'),
    revision: r.number('revision'),
  };
}

function readStaticPage(raw: unknown): AdminStaticPage {
  const r = new Reader(raw);
  return {
    slug: r.string('slug') as PolicySlug,
    title: r.string('title'),
    bodyHtml: r.nullable('bodyHtml', asString) ?? '',
    isPlaceholder: r.boolean('isPlaceholder'),
    revision: r.number('revision'),
    updatedAt: r.nullable('updatedAt', asString),
  };
}

function readBlog(raw: unknown): AdminBlogPost {
  const r = new Reader(raw);
  const status = r.string('status');
  if (status !== 'draft' && status !== 'published') throw unexpected();
  return {
    id: r.string('id'),
    title: r.string('title'),
    slug: r.string('slug'),
    excerpt: r.nullable('excerpt', asString) ?? '',
    bodyHtml: r.nullable('bodyHtml', asString) ?? '',
    author: r.nullable('author', asString) ?? '',
    tags: r.list('tags', asString),
    coverImage: r.nullable('coverImage', asString),
    coverImagePublicId: r.nullable('coverImagePublicId', asString),
    status,
    publishedAt: r.nullable('publishedAt', asString),
    revision: r.number('revision'),
    updatedAt: r.nullable('updatedAt', asString),
  };
}

function readFaq(raw: unknown): AdminFaqItem {
  const r = new Reader(raw);
  return {
    id: r.string('id'),
    category: r.string('category'),
    question: r.string('question'),
    answerHtml: r.nullable('answerHtml', asString) ?? '',
    order: r.number('order'),
    active: r.boolean('active'),
    revision: r.number('revision'),
    updatedAt: r.nullable('updatedAt', asString),
  };
}

function readSubscriber(raw: unknown): AdminSubscriberItem {
  const r = new Reader(raw);
  const status = r.string('status');
  if (status !== 'pending' && status !== 'subscribed' && status !== 'unsubscribed') {
    throw unexpected();
  }
  return {
    id: r.string('id'),
    email: r.string('email'),
    status,
    subscribedAt: r.nullable('subscribedAt', asString),
    createdAt: r.nullable('createdAt', asString),
    updatedAt: r.nullable('updatedAt', asString),
  };
}

export async function getAdminHome(): Promise<AdminHomeResponse> {
  return apiRequest('/admin/content/home', (raw) => {
    const r = new Reader(raw);
    return {
      sections: r.object('sections', () =>
        readHomeSections((raw as { sections: unknown }).sections),
      ),
      revision: r.number('revision'),
    };
  });
}

export async function saveAdminHome(sections: HomeSections, revision: number): Promise<AdminHomeResponse> {
  return apiRequest(
    '/admin/content/home',
    (raw) => {
      const r = new Reader(raw);
      return {
        sections: readHomeSections((raw as { sections: unknown }).sections),
        revision: r.number('revision'),
      };
    },
    {
      method: 'PUT',
      body: { ...sections, revision },
    },
  );
}

export async function getAdminAbout(): Promise<AdminAboutPage> {
  return apiRequest('/admin/content/about', readAbout);
}

export async function saveAdminAbout(payload: AdminAboutPage): Promise<AdminAboutPage> {
  return apiRequest('/admin/content/about', readAbout, {
    method: 'PUT',
    body: payload,
  });
}

export async function listAdminStaticPages(): Promise<AdminStaticPage[]> {
  return apiRequest('/admin/content/pages', (raw) => {
    const r = new Reader(raw);
    return r.list('items', readStaticPage);
  });
}

export async function saveAdminStaticPage(
  slug: PolicySlug,
  payload: { title: string; bodyHtml: string; isPlaceholder: boolean; revision: number },
): Promise<AdminStaticPage> {
  return apiRequest(`/admin/content/pages/${encodeURIComponent(slug)}`, readStaticPage, {
    method: 'PUT',
    body: payload,
  });
}

export async function listAdminBlogs(params: {
  status?: BlogStatus;
  search?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<AdminBlogListResponse> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/admin/content/blogs${suffix}`, (raw) => {
    const r = new Reader(raw);
    return {
      items: r.list('items', readBlog),
      page: r.number('page'),
      pageSize: r.number('pageSize'),
      total: r.number('total'),
      pageCount: r.number('pageCount'),
    };
  });
}

export interface BlogInputPayload {
  title: string;
  slug?: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  tags: string[];
  coverImage: string | null;
  coverImagePublicId: string | null;
  status: BlogStatus;
  publishedAt?: string | null;
}

export async function createAdminBlog(payload: BlogInputPayload): Promise<AdminBlogPost> {
  return apiRequest('/admin/content/blogs', readBlog, {
    method: 'POST',
    body: payload,
  });
}

export async function updateAdminBlog(
  id: string,
  payload: BlogInputPayload & { revision: number },
): Promise<AdminBlogPost> {
  return apiRequest(`/admin/content/blogs/${encodeURIComponent(id)}`, readBlog, {
    method: 'PUT',
    body: payload,
  });
}

export async function deleteAdminBlog(id: string): Promise<void> {
  return apiRequest(`/admin/content/blogs/${encodeURIComponent(id)}`, noContent, { method: 'DELETE' });
}

export async function listAdminFaqs(params: {
  category?: string;
  active?: 'true' | 'false';
} = {}): Promise<AdminFaqListResponse> {
  const qs = new URLSearchParams();
  if (params.category?.trim()) qs.set('category', params.category.trim());
  if (params.active) qs.set('active', params.active);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/admin/content/faqs${suffix}`, (raw) => {
    const r = new Reader(raw);
    return {
      categories: r.list('categories', asString),
      items: r.list('items', readFaq),
    };
  });
}

export interface FaqInputPayload {
  category: string;
  question: string;
  answerHtml: string;
  order: number;
  active: boolean;
}

export async function createAdminFaq(payload: FaqInputPayload): Promise<AdminFaqItem> {
  return apiRequest('/admin/content/faqs', readFaq, {
    method: 'POST',
    body: payload,
  });
}

export async function updateAdminFaq(
  id: string,
  payload: FaqInputPayload & { revision: number },
): Promise<AdminFaqItem> {
  return apiRequest(`/admin/content/faqs/${encodeURIComponent(id)}`, readFaq, {
    method: 'PUT',
    body: payload,
  });
}

export async function deleteAdminFaq(id: string): Promise<void> {
  return apiRequest(`/admin/content/faqs/${encodeURIComponent(id)}`, noContent, { method: 'DELETE' });
}

export async function listAdminSubscribers(params: {
  status?: SubscriberStatus;
  search?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<AdminSubscriberListResponse> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/admin/newsletter${suffix}`, (raw) => {
    const r = new Reader(raw);
    return {
      items: r.list('items', readSubscriber),
      page: r.number('page'),
      pageSize: r.number('pageSize'),
      total: r.number('total'),
      pageCount: r.number('pageCount'),
    };
  });
}

export function subscriberExportUrl(params: { status?: SubscriberStatus; search?: string } = {}): string {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return `/api/v1/admin/newsletter/export${suffix}`;
}
