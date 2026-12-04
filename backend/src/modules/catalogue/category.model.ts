import { model, Schema, type Types } from 'mongoose';

export const LEVELS = ['main', 'sub', 'child'] as const;
export type Level = (typeof LEVELS)[number];

export interface Category {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  parent: Types.ObjectId | null;
  level: Level;
  image?: string;
  imagePublicId?: string;
  mobileBanner?: string;
  mobileBannerPublicId?: string;
  badge?: string;
  offerText?: string;
  order: number;
  active: boolean;
  /** Written by every change to this category or its children, so concurrent changes conflict. */
  revision: number;
  /** Written by every product saved into this category, so a concurrent delete or move conflicts with it. */
  claims: number;
}

const schema = new Schema<Category>(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    parent: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    level: { type: String, enum: LEVELS, required: true },
    image: String,
    imagePublicId: String,
    mobileBanner: String,
    mobileBannerPublicId: String,
    badge: String,
    offerText: String,
    order: { type: Number, required: true, default: 0 },
    active: { type: Boolean, required: true, default: true },
    revision: { type: Number, required: true, default: 0 },
    claims: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
schema.index({ slug: 1 }, { unique: true });
schema.index({ parent: 1, order: 1 });

export const CategoryModel = model('Category', schema);
