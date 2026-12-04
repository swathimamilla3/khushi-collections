import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { noNote, type Note } from '../audit/audit.js';
import { removeUnreferencedMedia, verifyMediaRefs } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
import { type Category, CategoryModel, LEVELS, type Level } from './category.model.js';
import { assetUrl, objectId, requiredText, slug, slugFrom, text } from './fields.js';
import { ProductModel } from './product.model.js';

const optionalPublicId = text(200)
  .optional()
  .transform((value) => (value ? value : undefined));

const categoryInput = z.object({
  name: requiredText(80),
  slug: slug.optional(),
  parent: objectId.nullable().default(null),
  level: z.enum(LEVELS),
  image: assetUrl.optional(),
  imagePublicId: optionalPublicId,
  mobileBanner: assetUrl.optional(),
  mobileBannerPublicId: optionalPublicId,
  badge: text(40).optional(),
  offerText: text(80).optional(),
  order: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
  revision: z.number().int().min(0).optional(),
});

const adminCategoryListQuery = z.object({
  level: z.enum(LEVELS).optional(),
  search: text(100).optional(),
});

const parentLevel: Record<Level, Level | null> = { main: null, sub: 'main', child: 'sub' };

const duplicateSlug = <T>(work: Promise<T>) =>
  unique('SLUG_TAKEN', 'Another category already uses this slug', work);

/**
 * Writes the category inside the caller's transaction. A concurrent delete or move of the same category
 * then conflicts with this transaction, so a product is never saved into a category that is going away.
 * Returns false when the category does not exist.
 */
export async function claimCategory(id: string | Types.ObjectId | null, session: ClientSession): Promise<boolean> {
  if (id === null) return true;
  const found = await CategoryModel.findByIdAndUpdate(id, { $inc: { claims: 1 } }, { session }).lean();
  return found !== null;
}

async function claimParent(
  parentId: string | null,
  level: Level,
  own: Types.ObjectId | null,
  session: ClientSession,
): Promise<void> {
  const needed = parentLevel[level];
  if (needed === null) {
    if (parentId !== null) {
      throw new AppError(400, 'INVALID_PARENT', 'A main category cannot have a parent');
    }
    return;
  }
  if (parentId === null) {
    throw new AppError(400, 'INVALID_PARENT', `A ${level} category needs a ${needed} category as parent`);
  }
  // Walk up the tree: a category may not be placed under itself or one of its descendants.
  for (let id: string | null = parentId; id !== null; ) {
    if (own?.equals(id)) {
      throw new AppError(400, 'CATEGORY_CYCLE', 'A category cannot be its own ancestor');
    }
    const ancestor: Pick<Category, 'parent'> | null = await CategoryModel.findById(id, 'parent')
      .session(session)
      .lean();
    id = ancestor?.parent?.toHexString() ?? null;
  }
  // Writing to the parent makes a concurrent change to it conflict with this one.
  const parent = await CategoryModel.findByIdAndUpdate(
    parentId,
    { $inc: { revision: 1 } },
    { session },
  ).lean();
  if (!parent) throw new AppError(400, 'INVALID_PARENT', 'The parent category does not exist');
  if (parent.level !== needed) {
    throw new AppError(400, 'INVALID_PARENT', `A ${level} category needs a ${needed} category as parent`);
  }
}

export async function createCategory(input: unknown, storage?: StorageAdapter, note: Note = noNote): Promise<Category> {
  const { revision: _ignored, ...data } = validate(categoryInput, input);
  void _ignored;
  await verifyMediaRefs(storage, [
    { url: data.image, publicId: data.imagePublicId },
    { url: data.mobileBanner, publicId: data.mobileBannerPublicId },
  ]);
  return mongoose.connection.transaction(async (session) => {
    await claimParent(data.parent, data.level, null, session);
    const [created] = await duplicateSlug(
      CategoryModel.create([{ ...data, slug: data.slug ?? slugFrom(data.name) }], { session }),
    );
    if (!created) throw new Error('Category was not created');
    await note(session, 'category.create', created._id.toHexString());
    return created.toObject();
  });
}

export async function updateCategory(
  id: string,
  input: unknown,
  storage?: StorageAdapter,
  logger?: Logger,
  options: { requireRevision?: boolean } = {},
  note: Note = noNote,
): Promise<Category> {
  const { revision, ...data } = validate(categoryInput, input);
  const categoryId = validate(objectId, id);
  if (options.requireRevision && revision === undefined) {
    throw new AppError(400, 'VALIDATION_FAILED', 'The request is not valid', [
      { path: 'revision', message: 'Required' },
    ]);
  }
  await verifyMediaRefs(storage, [
    { url: data.image, publicId: data.imagePublicId },
    { url: data.mobileBanner, publicId: data.mobileBannerPublicId },
  ]);
  const { updated, removedMedia } = await mongoose.connection.transaction(async (session) => {
    const category = await CategoryModel.findById(categoryId).session(session);
    if (!category) throw new AppError(404, 'NOT_FOUND', 'The category does not exist');
    if (revision !== undefined && category.revision !== revision) {
      throw new AppError(409, 'CONFLICT', 'This category was changed by someone else. Reload and try again.');
    }
    await claimParent(data.parent, data.level, category._id, session);
    if (
      data.level !== category.level &&
      (await CategoryModel.exists({ parent: category._id }).session(session))
    ) {
      throw new AppError(409, 'CATEGORY_HAS_CHILDREN', 'Move its subcategories first');
    }
    const previousMedia = [category.imagePublicId, category.mobileBannerPublicId];
    const nextMedia = new Set([data.imagePublicId, data.mobileBannerPublicId].filter(Boolean));
    const { image, imagePublicId, mobileBanner, mobileBannerPublicId, badge, offerText, slug: nextSlug, ...rest } = data;
    // Fields left out of the input are cleared.
    category.set({
      ...rest,
      image,
      imagePublicId,
      mobileBanner,
      mobileBannerPublicId,
      badge: badge || undefined,
      offerText: offerText || undefined,
      slug: nextSlug ?? category.slug,
    });
    category.revision += 1;
    await duplicateSlug(category.save({ session }));
    await note(session, 'category.change', categoryId, { active: category.active });
    return {
      updated: category.toObject(),
      removedMedia: previousMedia.filter((publicId): publicId is string => Boolean(publicId && !nextMedia.has(publicId))),
    };
  });
  if (storage && removedMedia.length > 0) {
    await removeUnreferencedMedia(storage, removedMedia, logger);
  }
  return updated;
}

export async function listAdminCategories(query: unknown = {}) {
  const q = validate(adminCategoryListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.level) filter.level = q.level;
  if (q.search) {
    const escaped = q.search.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { slug: { $regex: escaped, $options: 'i' } },
    ];
  }

  const categories = await CategoryModel.find(filter).sort({ order: 1, name: 1, _id: 1 }).lean();
  const ids = categories.map((c) => c._id);
  const parentIds = [...new Set(categories.map((c) => c.parent).filter((p): p is Types.ObjectId => p !== null))];

  const [parents, childCounts, productCounts] = await Promise.all([
    parentIds.length > 0 ? CategoryModel.find({ _id: { $in: parentIds } }, 'name').lean() : [],
    ids.length > 0
      ? CategoryModel.aggregate<{ _id: Types.ObjectId; count: number }>([
          { $match: { parent: { $in: ids } } },
          { $group: { _id: '$parent', count: { $sum: 1 } } },
        ])
      : [],
    ids.length > 0
      ? ProductModel.aggregate<{ _id: Types.ObjectId; count: number }>([
          { $match: { category: { $in: ids } } },
          { $group: { _id: '$category', count: { $sum: 1 } } },
        ])
      : [],
  ]);

  const parentMap = new Map(parents.map((p) => [p._id.toHexString(), p.name]));
  const childMap = new Map(childCounts.map((c) => [c._id.toHexString(), c.count]));
  const productMap = new Map(productCounts.map((p) => [p._id.toHexString(), p.count]));

  return {
    items: categories.map((c) => {
      const id = c._id.toHexString();
      const parentId = c.parent?.toHexString() ?? null;
      return {
        id,
        name: c.name,
        slug: c.slug,
        level: c.level,
        parent: parentId,
        parentName: parentId ? (parentMap.get(parentId) ?? null) : null,
        image: c.image ?? null,
        imagePublicId: c.imagePublicId ?? null,
        mobileBanner: c.mobileBanner ?? null,
        mobileBannerPublicId: c.mobileBannerPublicId ?? null,
        badge: c.badge ?? null,
        offerText: c.offerText ?? null,
        order: c.order,
        active: c.active,
        revision: c.revision,
        childCount: childMap.get(id) ?? 0,
        productCount: productMap.get(id) ?? 0,
      };
    }),
  };
}

export async function deleteCategory(id: string, storage?: StorageAdapter, logger?: Logger, note: Note = noNote): Promise<void> {
  const categoryId = validate(objectId, id);
  const removedMedia = await mongoose.connection.transaction(async (session) => {
    const category = await CategoryModel.findById(categoryId).session(session).lean();
    if (!category) throw new AppError(404, 'NOT_FOUND', 'The category does not exist');
    if (await CategoryModel.exists({ parent: category._id }).session(session)) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'This category has subcategories. Move or delete them first.');
    }
    if (await ProductModel.exists({ category: category._id }).session(session)) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'This category is used by products. Reassign them first.');
    }
    await CategoryModel.deleteOne({ _id: category._id }).session(session);
    await note(session, 'category.delete', categoryId);
    return [category.imagePublicId, category.mobileBannerPublicId];
  });
  if (storage) {
    await removeUnreferencedMedia(storage, removedMedia, logger);
  }
}

export interface CategoryNode {
  name: string;
  slug: string;
  image?: string;
  mobileBanner?: string;
  children: CategoryNode[];
}

/** Active categories whose ancestors are all active. */
export async function publicCategoryTree(): Promise<CategoryNode[]> {
  const all = await CategoryModel.find({ active: true }).sort({ order: 1, name: 1, _id: 1 }).lean();
  const byParent = Map.groupBy(all, (category) => category.parent?.toHexString() ?? null);
  const build = (parent: string | null): CategoryNode[] =>
    (byParent.get(parent) ?? []).map((category) => ({
      name: category.name,
      slug: category.slug,
      ...(category.image ? { image: category.image } : {}),
      ...(category.mobileBanner ? { mobileBanner: category.mobileBanner } : {}),
      children: build(category._id.toHexString()),
    }));
  return build(null);
}

/** From the main category down to the given one. */
export async function categoryPath(id: Types.ObjectId): Promise<Category[]> {
  const path: Category[] = [];
  let next: Types.ObjectId | null = id;
  while (next && path.length < LEVELS.length) {
    const category: Category | null = await CategoryModel.findById(next).lean();
    if (!category) break;
    path.unshift(category);
    next = category.parent;
  }
  return path;
}

/** The category and everything below it, or null when it or an ancestor is not public. */
export async function publicCategoryIds(categorySlug: string): Promise<Types.ObjectId[] | null> {
  const category = await CategoryModel.findOne({ slug: categorySlug }).lean();
  if (!category) return null;
  if ((await categoryPath(category._id)).some((part) => !part.active)) return null;
  const ids = [category._id];
  let parents = [category._id];
  while (parents.length > 0) {
    const children = await CategoryModel.find({ parent: { $in: parents } }, '_id').lean();
    parents = children.map((child) => child._id);
    ids.push(...parents);
  }
  return ids;
}

export async function publicMainCategories(): Promise<{
  name: string;
  slug: string;
  image: string | null;
  badge: string | null;
  offerText: string | null;
}[]> {
  const main = await CategoryModel.find({ active: true, parent: null }).sort({ order: 1, name: 1, _id: 1 }).lean();
  return main.map(({ name, slug: s, image, badge, offerText }) => ({
    name,
    slug: s,
    image: image ?? null,
    badge: badge ?? null,
    offerText: offerText ?? null,
  }));
}
