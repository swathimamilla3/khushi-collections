import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { assetUrl, objectId, requiredText, slug, slugFrom, text } from '../catalogue/fields.js';
import { removeUnreferencedMedia, verifyMediaRefs } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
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
  coverImage: assetUrl.nullable().optional(),
  coverImagePublicId: text(200).nullable().optional(),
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
        title: data.title,
        slug: resolvedSlug,
        excerpt: data.excerpt,
        bodyHtml: sanitiseHtml(data.bodyHtml),
        author: data.author,
        tags: data.tags,
        coverImage: data.coverImage ?? undefined,
        coverImagePublicId: data.coverImagePublicId ?? undefined,
        status: data.status,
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

const revisionField = z.number().int().min(0);

function requireId(rawId: unknown, code: string, message: string): string {
  const parsed = objectId.safeParse(rawId);
  if (!parsed.success) throw new AppError(404, code, message);
  return parsed.data;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getAdminAbout() {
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
      revision: 0,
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
    revision: about.revision ?? 0,
  };
}

const adminAboutInput = aboutInput.extend({ revision: revisionField });

export async function updateAdminAbout(input: unknown) {
  const { revision, ...data } = validate(adminAboutInput, input);
  const sanitised = {
    ...data,
    heritageBodyHtml: sanitiseHtml(data.heritageBodyHtml),
    artisanBodyHtml: sanitiseHtml(data.artisanBodyHtml),
    storyBodyHtml: sanitiseHtml(data.storyBodyHtml),
  };

  const existing = await AboutPageModel.findById('about').lean();
  let updated = null;
  if (!existing) {
    if (revision !== 0) {
      throw new AppError(409, 'CONFLICT', 'About page was changed by someone else. Reload and try again.');
    }
    try {
      const created = await AboutPageModel.create({ _id: 'about', ...sanitised, revision: 1 });
      updated = created.toObject();
    } catch (err) {
      const duplicate = err instanceof Error && 'code' in err && err.code === 11000;
      if (duplicate) {
        throw new AppError(409, 'CONFLICT', 'About page was changed by someone else. Reload and try again.');
      }
      throw err;
    }
  } else {
    updated = await AboutPageModel.findOneAndUpdate(
      { _id: 'about', revision },
      { $set: sanitised, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean();
  }

  if (!updated) {
    throw new AppError(409, 'CONFLICT', 'About page was changed by someone else. Reload and try again.');
  }

  return {
    heroTitle: updated.heroTitle,
    heroSubtitle: updated.heroSubtitle,
    heritageTitle: updated.heritageTitle,
    heritageBodyHtml: sanitiseHtml(updated.heritageBodyHtml),
    artisanTitle: updated.artisanTitle,
    artisanBodyHtml: sanitiseHtml(updated.artisanBodyHtml),
    storyTitle: updated.storyTitle,
    storyBodyHtml: sanitiseHtml(updated.storyBodyHtml),
    footerNote: updated.footerNote,
    isPlaceholder: updated.isPlaceholder,
    revision: updated.revision ?? 0,
  };
}

export async function listAdminStaticPages() {
  const docs = await StaticPageModel.find({ _id: { $in: POLICY_SLUGS } }).lean();
  const bySlug = new Map(docs.map((doc) => [doc.slug, doc]));
  return POLICY_SLUGS.map((policySlug) => {
    const doc = bySlug.get(policySlug);
    if (!doc) {
      return {
        slug: policySlug,
        title: PLACEHOLDER_POLICY_TITLES[policySlug],
        bodyHtml: '',
        isPlaceholder: true,
        revision: 0,
        updatedAt: null,
      };
    }
    const updatedAt = (doc as { updatedAt?: Date }).updatedAt;
    return {
      slug: doc.slug,
      title: doc.title,
      bodyHtml: sanitiseHtml(doc.bodyHtml),
      isPlaceholder: doc.isPlaceholder,
      revision: doc.revision ?? 0,
      updatedAt: updatedAt instanceof Date ? updatedAt.toISOString() : null,
    };
  });
}

const adminStaticPageInput = staticPageInput.omit({ slug: true }).extend({ revision: revisionField });

export async function updateAdminStaticPage(rawSlug: unknown, input: unknown) {
  const parsedSlug = z.enum(POLICY_SLUGS).safeParse(rawSlug);
  if (!parsedSlug.success) throw new AppError(404, 'PAGE_NOT_FOUND', 'This page does not exist');
  const policySlug = parsedSlug.data;
  const { revision, ...data } = validate(adminStaticPageInput, input);
  const sanitisedBody = sanitiseHtml(data.bodyHtml);

  const existing = await StaticPageModel.findById(policySlug).lean();
  let updated = null;
  if (!existing) {
    if (revision !== 0) {
      throw new AppError(409, 'CONFLICT', 'Policy page was changed by someone else. Reload and try again.');
    }
    try {
      const created = await StaticPageModel.create({
        _id: policySlug,
        slug: policySlug,
        title: data.title,
        bodyHtml: sanitisedBody,
        isPlaceholder: data.isPlaceholder,
        revision: 1,
      });
      updated = created.toObject();
    } catch (err) {
      const duplicate = err instanceof Error && 'code' in err && err.code === 11000;
      if (duplicate) {
        throw new AppError(409, 'CONFLICT', 'Policy page was changed by someone else. Reload and try again.');
      }
      throw err;
    }
  } else {
    updated = await StaticPageModel.findOneAndUpdate(
      { _id: policySlug, revision },
      {
        $set: {
          slug: policySlug,
          title: data.title,
          bodyHtml: sanitisedBody,
          isPlaceholder: data.isPlaceholder,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after' },
    ).lean();
  }

  if (!updated) {
    throw new AppError(409, 'CONFLICT', 'Policy page was changed by someone else. Reload and try again.');
  }

  const updatedAt = (updated as { updatedAt?: Date }).updatedAt;
  return {
    slug: updated.slug,
    title: updated.title,
    bodyHtml: sanitiseHtml(updated.bodyHtml),
    isPlaceholder: updated.isPlaceholder,
    revision: updated.revision ?? 0,
    updatedAt: updatedAt instanceof Date ? updatedAt.toISOString() : null,
  };
}

const adminBlogListQuery = z.object({
  status: z.enum(['draft', 'published']).optional(),
  search: text(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function toAdminBlogDto(blog: {
  _id: { toHexString(): string };
  title: string;
  slug: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  tags: string[];
  coverImage?: string | null;
  coverImagePublicId?: string | null;
  status: 'draft' | 'published';
  publishedAt?: Date | null;
  revision?: number;
  updatedAt?: Date;
}) {
  return {
    id: blog._id.toHexString(),
    title: blog.title,
    slug: blog.slug,
    excerpt: blog.excerpt,
    bodyHtml: sanitiseHtml(blog.bodyHtml),
    author: blog.author,
    tags: blog.tags,
    coverImage: blog.coverImage ?? null,
    coverImagePublicId: blog.coverImagePublicId ?? null,
    status: blog.status,
    publishedAt: blog.publishedAt ? blog.publishedAt.toISOString() : null,
    revision: blog.revision ?? 0,
    updatedAt: blog.updatedAt ? blog.updatedAt.toISOString() : null,
  };
}

export async function listAdminBlogs(query: unknown = {}) {
  const q = validate(adminBlogListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ title: pattern }, { slug: pattern }, { author: pattern }, { tags: pattern }];
  }

  const [items, total] = await Promise.all([
    BlogModel.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    BlogModel.countDocuments(filter),
  ]);

  return {
    items: items.map(toAdminBlogDto),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function getAdminBlog(rawId: unknown) {
  const id = requireId(rawId, 'BLOG_NOT_FOUND', 'This article does not exist');
  const blog = await BlogModel.findById(id).lean();
  if (!blog) throw new AppError(404, 'BLOG_NOT_FOUND', 'This article does not exist');
  return toAdminBlogDto(blog);
}

export async function createAdminBlog(input: unknown, storage?: StorageAdapter) {
  const data = validate(blogInput, input);
  await verifyMediaRefs(storage, [
    { url: data.coverImage ?? undefined, publicId: data.coverImagePublicId ?? undefined },
  ]);
  const resolvedSlug = data.slug ?? slugFrom(data.title);
  const publishedAt = data.status === 'published' ? (data.publishedAt ?? new Date()) : null;
  const created = await unique(
    'SLUG_TAKEN',
    'Another blog post already uses this slug',
    BlogModel.create({
      title: data.title,
      slug: resolvedSlug,
      excerpt: data.excerpt,
      bodyHtml: sanitiseHtml(data.bodyHtml),
      author: data.author,
      tags: data.tags,
      coverImage: data.coverImage ?? undefined,
      coverImagePublicId: data.coverImagePublicId ?? undefined,
      status: data.status,
      publishedAt,
      revision: 1,
    }),
  );
  return toAdminBlogDto(created.toObject());
}

const adminBlogUpdateInput = blogInput.extend({ revision: revisionField });

export async function updateAdminBlog(
  rawId: unknown,
  input: unknown,
  storage?: StorageAdapter,
  logger?: Logger,
) {
  const id = requireId(rawId, 'BLOG_NOT_FOUND', 'This article does not exist');
  const { revision, ...data } = validate(adminBlogUpdateInput, input);
  const existing = await BlogModel.findById(id).lean();
  if (!existing) throw new AppError(404, 'BLOG_NOT_FOUND', 'This article does not exist');

  await verifyMediaRefs(storage, [
    { url: data.coverImage ?? undefined, publicId: data.coverImagePublicId ?? undefined },
  ]);

  const resolvedSlug = data.slug ?? existing.slug ?? slugFrom(data.title);
  const publishedAt =
    data.status === 'published' ? (data.publishedAt ?? existing.publishedAt ?? new Date()) : null;

  const updated = await unique(
    'SLUG_TAKEN',
    'Another blog post already uses this slug',
    BlogModel.findOneAndUpdate(
      { _id: id, revision },
      {
        $set: {
          title: data.title,
          slug: resolvedSlug,
          excerpt: data.excerpt,
          bodyHtml: sanitiseHtml(data.bodyHtml),
          author: data.author,
          tags: data.tags,
          coverImage: data.coverImage ?? null,
          coverImagePublicId: data.coverImagePublicId ?? null,
          status: data.status,
          publishedAt,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after' },
    ).lean(),
  );

  if (!updated) {
    throw new AppError(409, 'CONFLICT', 'This blog post was changed by someone else. Reload and try again.');
  }

  const prevPublicId = existing.coverImagePublicId;
  const nextPublicId = data.coverImagePublicId ?? null;
  if (storage && prevPublicId && prevPublicId !== nextPublicId) {
    await removeUnreferencedMedia(storage, [prevPublicId], logger);
  }

  return toAdminBlogDto(updated);
}

const deleteInput = z.object({ revision: z.coerce.number().int().min(0) });

export async function deleteAdminBlog(rawId: unknown, query: unknown, storage?: StorageAdapter, logger?: Logger) {
  const id = requireId(rawId, 'BLOG_NOT_FOUND', 'This article does not exist');
  const { revision } = validate(deleteInput, query);
  const deleted = await BlogModel.findOneAndDelete({ _id: id, revision: revision }).lean();
  if (!deleted) {
    if (!(await BlogModel.exists({ _id: id }))) throw new AppError(404, 'BLOG_NOT_FOUND', 'This article does not exist');
    throw new AppError(409, 'CONFLICT', 'This blog post was changed by someone else. Reload and try again.');
  }
  if (storage && deleted.coverImagePublicId) {
    await removeUnreferencedMedia(storage, [deleted.coverImagePublicId], logger);
  }
}

const adminFaqListQuery = z.object({
  category: text(80).optional(),
  active: z.enum(['true', 'false']).optional(),
});

function toAdminFaqDto(faq: {
  _id: { toHexString(): string };
  category: string;
  question: string;
  answerHtml: string;
  order: number;
  active: boolean;
  revision?: number;
  updatedAt?: Date;
}) {
  return {
    id: faq._id.toHexString(),
    category: faq.category,
    question: faq.question,
    answerHtml: sanitiseHtml(faq.answerHtml),
    order: faq.order,
    active: faq.active,
    revision: faq.revision ?? 0,
    updatedAt: faq.updatedAt ? faq.updatedAt.toISOString() : null,
  };
}

export async function listAdminFaqs(query: unknown = {}) {
  const q = validate(adminFaqListQuery, query);
  const all = await FaqModel.find({}).sort({ category: 1, order: 1, _id: 1 }).lean();
  const categories = [...new Set(all.map((f) => f.category))];
  const filtered = all.filter((f) => {
    if (q.category && f.category !== q.category) return false;
    if (q.active === 'true' && !f.active) return false;
    if (q.active === 'false' && f.active) return false;
    return true;
  });
  return {
    categories,
    items: filtered.map(toAdminFaqDto),
  };
}

export async function createAdminFaq(input: unknown) {
  const data = validate(faqInput, input);
  const created = await FaqModel.create({
    ...data,
    answerHtml: sanitiseHtml(data.answerHtml),
    revision: 1,
  });
  return toAdminFaqDto(created.toObject());
}

const adminFaqUpdateInput = faqInput.extend({ revision: revisionField });

export async function updateAdminFaq(rawId: unknown, input: unknown) {
  const id = requireId(rawId, 'FAQ_NOT_FOUND', 'This FAQ does not exist');
  const { revision, ...data } = validate(adminFaqUpdateInput, input);
  const existing = await FaqModel.findById(id).lean();
  if (!existing) throw new AppError(404, 'FAQ_NOT_FOUND', 'This FAQ does not exist');

  const updated = await FaqModel.findOneAndUpdate(
    { _id: id, revision },
    {
      $set: {
        category: data.category,
        question: data.question,
        answerHtml: sanitiseHtml(data.answerHtml),
        order: data.order,
        active: data.active,
      },
      $inc: { revision: 1 },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError(409, 'CONFLICT', 'This FAQ was changed by someone else. Reload and try again.');
  }

  return toAdminFaqDto(updated);
}

export async function deleteAdminFaq(rawId: unknown, query: unknown) {
  const id = requireId(rawId, 'FAQ_NOT_FOUND', 'This FAQ does not exist');
  const { revision } = validate(deleteInput, query);
  const deleted = await FaqModel.findOneAndDelete({ _id: id, revision: revision }).lean();
  if (!deleted) {
    if (!(await FaqModel.exists({ _id: id }))) throw new AppError(404, 'FAQ_NOT_FOUND', 'This FAQ does not exist');
    throw new AppError(409, 'CONFLICT', 'This FAQ was changed by someone else. Reload and try again.');
  }
}
