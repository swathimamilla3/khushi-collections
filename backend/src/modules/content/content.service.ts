import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { assetUrl, requiredText, slug, slugFrom, text } from '../catalogue/fields.js';
import { multilineText } from '../../validation/text.js';
import {
  AboutPageModel,
  BlogModel,
  FaqModel,
  POLICY_SLUGS,
  type PolicySlug,
  StaticPageModel,
} from './content.model.js';
import { sanitiseHtml } from './sanitise.js';

const staticPageInput = z.object({
  slug: z.enum(POLICY_SLUGS),
  title: requiredText(140),
  bodyHtml: multilineText(30_000),
  isPlaceholder: z.boolean().default(false),
});

const aboutInput = z.object({
  heroTitle: requiredText(140),
  heroSubtitle: text(300).default(''),
  heritageTitle: text(140).default(''),
  heritageBodyHtml: multilineText(10_000).default(''),
  artisanTitle: text(140).default(''),
  artisanBodyHtml: multilineText(10_000).default(''),
  storyTitle: text(140).default(''),
  storyBodyHtml: multilineText(10_000).default(''),
  footerNote: text(300).default(''),
  isPlaceholder: z.boolean().default(false),
});

const blogInput = z.object({
  title: requiredText(160),
  slug: slug.optional(),
  excerpt: text(400).default(''),
  bodyHtml: multilineText(50_000),
  author: text(80).default(''),
  tags: z.array(requiredText(40)).max(20).default([]),
  coverImage: assetUrl.optional(),
  status: z.enum(['draft', 'published']).default('draft'),
  publishedAt: z.coerce.date().nullable().optional(),
});

const faqInput = z.object({
  category: requiredText(80),
  question: requiredText(240),
  answerHtml: multilineText(10_000),
  order: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
});

export async function saveStaticPage(input: unknown): Promise<void> {
  const data = validate(staticPageInput, input);
  await StaticPageModel.updateOne(
    { _id: data.slug },
    {
      $set: {
        slug: data.slug,
        title: data.title,
        bodyHtml: sanitiseHtml(data.bodyHtml),
        isPlaceholder: data.isPlaceholder,
      },
    },
    { upsert: true },
  );
}

export async function getStaticPage(rawSlug: unknown) {
  const parsed = z.enum(POLICY_SLUGS).safeParse(rawSlug);
  if (!parsed.success) throw new AppError(404, 'PAGE_NOT_FOUND', 'This page does not exist');
  const page = await StaticPageModel.findById(parsed.data).lean();
  if (!page) throw new AppError(404, 'PAGE_NOT_FOUND', 'This page does not exist');
  return {
    slug: page.slug,
    title: page.title,
    bodyHtml: sanitiseHtml(page.bodyHtml),
    isPlaceholder: page.isPlaceholder,
  };
}

export async function saveAboutPage(input: unknown): Promise<void> {
  const data = validate(aboutInput, input);
  await AboutPageModel.updateOne(
    { _id: 'about' },
    {
      $set: {
        ...data,
        heritageBodyHtml: sanitiseHtml(data.heritageBodyHtml),
        artisanBodyHtml: sanitiseHtml(data.artisanBodyHtml),
        storyBodyHtml: sanitiseHtml(data.storyBodyHtml),
      },
    },
    { upsert: true },
  );
}

export async function getAboutPage() {
  const about = await AboutPageModel.findById('about').lean();
  if (!about) {
    return {
      heroTitle: 'About Us',
      heroSubtitle: '',
      heritageTitle: '',
      heritageBodyHtml: '',
      artisanTitle: '',
      artisanBodyHtml: '',
      storyTitle: '',
      storyBodyHtml: '',
      footerNote: '',
      isPlaceholder: true,
    };
  }
  return {
    heroTitle: about.heroTitle,
    heroSubtitle: about.heroSubtitle,
    heritageTitle: about.heritageTitle,
    heritageBodyHtml: sanitiseHtml(about.heritageBodyHtml),
    artisanTitle: about.artisanTitle,
    artisanBodyHtml: sanitiseHtml(about.artisanBodyHtml),
    storyTitle: about.storyTitle,
    storyBodyHtml: sanitiseHtml(about.storyBodyHtml),
    footerNote: about.footerNote,
    isPlaceholder: about.isPlaceholder,
  };
}

export async function createBlogPost(input: unknown) {
  const data = validate(blogInput, input);
  const resolvedSlug = data.slug ?? slugFrom(data.title);
  const publishedAt = data.status === 'published' ? (data.publishedAt ?? new Date()) : null;
  const created = await unique(
    'SLUG_TAKEN',
    'Another blog post already uses this slug',
    BlogModel.create({
      ...data,
      slug: resolvedSlug,
      bodyHtml: sanitiseHtml(data.bodyHtml),
      publishedAt,
    }),
  );
  return created.toObject();
}

const blogListQuery = z.object({
  tag: text(40).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(12),
});

const faqListQuery = z.object({
  category: text(80).optional(),
});

export async function listPublishedBlogs(query: unknown = {}) {
  const q = validate(blogListQuery, query);
  const filter: Record<string, unknown> = { status: 'published', publishedAt: { $lte: new Date() } };
  if (q.tag) filter.tags = q.tag;

  const [items, total] = await Promise.all([
    BlogModel.find(filter)
      .sort({ publishedAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    BlogModel.countDocuments(filter),
  ]);

  return {
    items: items.map((b) => ({
      id: b._id.toHexString(),
      title: b.title,
      slug: b.slug,
      excerpt: b.excerpt,
      author: b.author,
      tags: b.tags,
      coverImage: b.coverImage ?? null,
      publishedAt: (b.publishedAt ?? new Date()).toISOString(),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function getPublishedBlog(rawSlug: unknown) {
  const parsed = slug.safeParse(rawSlug);
  const blog = parsed.success
    ? await BlogModel.findOne({ slug: parsed.data, status: 'published', publishedAt: { $lte: new Date() } }).lean()
    : null;
  if (!blog) throw new AppError(404, 'BLOG_NOT_FOUND', 'This article does not exist');
  return {
    id: blog._id.toHexString(),
    title: blog.title,
    slug: blog.slug,
    excerpt: blog.excerpt,
    bodyHtml: sanitiseHtml(blog.bodyHtml),
    author: blog.author,
    tags: blog.tags,
    coverImage: blog.coverImage ?? null,
    publishedAt: (blog.publishedAt ?? new Date()).toISOString(),
  };
}

export async function createFaq(input: unknown) {
  const data = validate(faqInput, input);
  const created = await FaqModel.create({
    ...data,
    answerHtml: sanitiseHtml(data.answerHtml),
  });
  return created.toObject();
}

export async function listActiveFaqs(query: unknown = {}) {
  const { category: cat } = validate(faqListQuery, query);
  const all = await FaqModel.find({ active: true }).sort({ category: 1, order: 1, _id: 1 }).lean();
  const categories = [...new Set(all.map((f) => f.category))];
  const filtered = cat ? all.filter((f) => f.category === cat) : all;
  return {
    categories,
    items: filtered.map((f) => ({
      id: f._id.toHexString(),
      category: f.category,
      question: f.question,
      answerHtml: sanitiseHtml(f.answerHtml),
    })),
  };
}

export const PLACEHOLDER_POLICY_TITLES: Record<PolicySlug, string> = {
  shipping: 'Shipping Policy',
  returns: 'Returns & Exchanges',
  'fabric-care': 'Fabric Care Guide',
  'privacy-policy': 'Privacy Policy',
  'terms-conditions': 'Terms & Conditions',
};
