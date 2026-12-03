import { model, Schema, type Types } from 'mongoose';

export const POLICY_SLUGS = [
  'shipping',
  'returns',
  'fabric-care',
  'privacy-policy',
  'terms-conditions',
] as const;

export type PolicySlug = (typeof POLICY_SLUGS)[number];

export interface StaticPage {
  _id: string;
  slug: PolicySlug;
  title: string;
  bodyHtml: string;
  isPlaceholder: boolean;
  revision: number;
}

const staticPageSchema = new Schema<StaticPage>(
  {
    _id: { type: String, required: true },
    slug: { type: String, enum: POLICY_SLUGS, required: true },
    title: { type: String, required: true },
    bodyHtml: { type: String, required: true },
    isPlaceholder: { type: Boolean, required: true, default: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export const StaticPageModel = model('StaticPage', staticPageSchema);

export interface AboutPage {
  _id: string;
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

const string = { type: String, default: '' };

const aboutSchema = new Schema<AboutPage>(
  {
    _id: { type: String, required: true },
    heroTitle: string,
    heroSubtitle: string,
    heritageTitle: string,
    heritageBodyHtml: string,
    artisanTitle: string,
    artisanBodyHtml: string,
    storyTitle: string,
    storyBodyHtml: string,
    footerNote: string,
    isPlaceholder: { type: Boolean, required: true, default: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export const AboutPageModel = model('AboutPage', aboutSchema);

export interface BlogPost {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  tags: string[];
  coverImage?: string;
  coverImagePublicId?: string;
  status: 'draft' | 'published';
  publishedAt: Date | null;
  revision: number;
}

const blogSchema = new Schema<BlogPost>(
  {
    title: { type: String, required: true },
    slug: { type: String, required: true },
    excerpt: string,
    bodyHtml: { type: String, required: true },
    author: string,
    tags: { type: [String], default: [] },
    coverImage: String,
    coverImagePublicId: String,
    status: { type: String, enum: ['draft', 'published'], required: true, default: 'draft' },
    publishedAt: { type: Date, default: null },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
blogSchema.index({ slug: 1 }, { unique: true });
blogSchema.index({ status: 1, publishedAt: -1, _id: -1 });

export const BlogModel = model('BlogPost', blogSchema);

export interface FaqItem {
  _id: Types.ObjectId;
  category: string;
  question: string;
  answerHtml: string;
  order: number;
  active: boolean;
  revision: number;
}

const faqSchema = new Schema<FaqItem>(
  {
    category: { type: String, required: true },
    question: { type: String, required: true },
    answerHtml: { type: String, required: true },
    order: { type: Number, required: true, default: 0 },
    active: { type: Boolean, required: true, default: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
faqSchema.index({ active: 1, category: 1, order: 1 });

export const FaqModel = model('FaqItem', faqSchema);
