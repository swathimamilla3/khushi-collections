import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export interface StaticPageData {
  slug: string;
  title: string;
  bodyHtml: string;
  isPlaceholder: boolean;
}

export interface AboutPageData {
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
}

export interface BlogSummary {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  author: string;
  tags: string[];
  coverImage: string | null;
  publishedAt: string;
}

export interface BlogListResponse {
  items: BlogSummary[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface BlogDetail extends BlogSummary {
  bodyHtml: string;
}

export interface FaqData {
  categories: string[];
  items: { id: string; category: string; question: string; answerHtml: string }[];
}

export interface ReviewItem {
  id: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  createdAt: string;
}

export interface ProductReviewsResponse {
  rating: { average: number; count: number };
  canReview: boolean;
  hasPurchased: boolean;
  myReview: {
    id: string;
    rating: number;
    title: string;
    comment: string;
    status: string;
    createdAt: string;
  } | null;
  items: ReviewItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

function parseStaticPage(data: unknown): StaticPageData {
  const r = new Reader(data);
  return {
    slug: r.string('slug'),
    title: r.string('title'),
    bodyHtml: r.string('bodyHtml'),
    isPlaceholder: r.boolean('isPlaceholder'),
  };
}

function parseAbout(data: unknown): AboutPageData {
  const r = new Reader(data);
  return {
    heroTitle: r.string('heroTitle'),
    heroSubtitle: r.string('heroSubtitle'),
    heritageTitle: r.string('heritageTitle'),
    heritageBodyHtml: r.string('heritageBodyHtml'),
    artisanTitle: r.string('artisanTitle'),
    artisanBodyHtml: r.string('artisanBodyHtml'),
    storyTitle: r.string('storyTitle'),
    storyBodyHtml: r.string('storyBodyHtml'),
    footerNote: r.string('footerNote'),
    isPlaceholder: r.boolean('isPlaceholder'),
  };
}

function parseBlogSummary(data: unknown): BlogSummary {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    title: r.string('title'),
    slug: r.string('slug'),
    excerpt: r.string('excerpt'),
    author: r.string('author'),
    tags: r.list('tags', asString),
    coverImage: r.nullable('coverImage', asString),
    publishedAt: r.string('publishedAt'),
  };
}

function parseBlogList(data: unknown): BlogListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', parseBlogSummary),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseBlogDetail(data: unknown): BlogDetail {
  const r = new Reader(data);
  return {
    ...parseBlogSummary(data),
    bodyHtml: r.string('bodyHtml'),
  };
}

function parseFaqs(data: unknown): FaqData {
  const r = new Reader(data);
  return {
    categories: r.list('categories', asString),
    items: r.list('items', (item) => {
      const ir = new Reader(item);
      return {
        id: ir.string('id'),
        category: ir.string('category'),
        question: ir.string('question'),
        answerHtml: ir.string('answerHtml'),
      };
    }),
  };
}

function parseReviews(data: unknown): ProductReviewsResponse {
  const r = new Reader(data);
  return {
    rating: r.object('rating', (rr) => ({ average: rr.number('average'), count: rr.number('count') })),
    canReview: r.boolean('canReview'),
    hasPurchased: r.boolean('hasPurchased'),
    myReview: r.nullable('myReview', (m) => {
      const mr = new Reader(m);
      return {
        id: mr.string('id'),
        rating: mr.number('rating'),
        title: mr.string('title'),
        comment: mr.string('comment'),
        status: mr.string('status'),
        createdAt: mr.string('createdAt'),
      };
    }),
    items: r.list('items', (item) => {
      const ir = new Reader(item);
      return {
        id: ir.string('id'),
        authorName: ir.string('authorName'),
        rating: ir.number('rating'),
        title: ir.string('title'),
        comment: ir.string('comment'),
        createdAt: ir.string('createdAt'),
      };
    }),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseMessage(data: unknown): string {
  return new Reader(data).string('message');
}

export const fetchAboutPage = (signal?: AbortSignal) =>
  apiRequest('/content/about', parseAbout, signal ? { signal } : {});

export const fetchStaticPage = (slug: string, signal?: AbortSignal) =>
  apiRequest(`/content/pages/${encodeURIComponent(slug)}`, parseStaticPage, signal ? { signal } : {});

export const fetchBlogs = (params: { tag?: string; page?: number }, signal?: AbortSignal) => {
  const sp = new URLSearchParams();
  if (params.tag) sp.set('tag', params.tag);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/content/blogs${qs ? `?${qs}` : ''}`, parseBlogList, signal ? { signal } : {});
};

export const fetchBlogDetail = (slug: string, signal?: AbortSignal) =>
  apiRequest(`/content/blogs/${encodeURIComponent(slug)}`, parseBlogDetail, signal ? { signal } : {});

export const fetchFaqs = (category?: string, signal?: AbortSignal) => {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return apiRequest(`/content/faqs${qs}`, parseFaqs, signal ? { signal } : {});
};

export const submitSupportTicket = (body: {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  website: string;
}) =>
  apiRequest(
    '/support/tickets',
    (data) => {
      const r = new Reader(data);
      return { ticketNumber: r.string('ticketNumber'), message: r.string('message') };
    },
    { method: 'POST', body },
  );

export const subscribeNewsletter = (email: string, website = '') =>
  apiRequest('/newsletter/subscribe', parseMessage, { method: 'POST', body: { email, website } });

export const confirmNewsletterToken = (token: string) =>
  apiRequest('/newsletter/confirm', parseMessage, { method: 'POST', body: { token } });

export const unsubscribeNewsletterToken = (token: string) =>
  apiRequest('/newsletter/unsubscribe', parseMessage, { method: 'POST', body: { token } });

export const fetchProductReviews = (slug: string, page = 1, signal?: AbortSignal) =>
  apiRequest(
    `/products/${encodeURIComponent(slug)}/reviews?page=${page}`,
    parseReviews,
    signal ? { signal } : {},
  );

export const submitProductReview = (
  slug: string,
  body: { rating: number; title: string; comment: string },
) =>
  apiRequest(
    `/products/${encodeURIComponent(slug)}/reviews`,
    (data) => {
      const r = new Reader(data);
      const status = r.string('status');
      if (status !== 'pending' && status !== 'approved' && status !== 'rejected') throw unexpected();
      return { id: r.string('id'), status };
    },
    { method: 'POST', body },
  );
