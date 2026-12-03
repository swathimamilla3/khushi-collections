import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { type Category, CategoryModel, LEVELS, type Level } from './category.model.js';
import { assetUrl, objectId, requiredText, slug, slugFrom } from './fields.js';

const categoryInput = z.object({
  name: requiredText(80),
  slug: slug.optional(),
  parent: objectId.nullable().default(null),
  level: z.enum(LEVELS),
  image: assetUrl.optional(),
  mobileBanner: assetUrl.optional(),
  order: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
});

const parentLevel: Record<Level, Level | null> = { main: null, sub: 'main', child: 'sub' };

const duplicateSlug = <T>(work: Promise<T>) =>
  unique('SLUG_TAKEN', 'Another category already uses this slug', work);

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

export async function createCategory(input: unknown): Promise<Category> {
  const data = validate(categoryInput, input);
  return mongoose.connection.transaction(async (session) => {
    await claimParent(data.parent, data.level, null, session);
    const [created] = await duplicateSlug(
      CategoryModel.create([{ ...data, slug: data.slug ?? slugFrom(data.name) }], { session }),
    );
    if (!created) throw new Error('Category was not created');
    return created.toObject();
  });
}

export async function updateCategory(id: string, input: unknown): Promise<Category> {
  const data = validate(categoryInput, input);
  const categoryId = validate(objectId, id);
  return mongoose.connection.transaction(async (session) => {
    const category = await CategoryModel.findById(categoryId).session(session);
    if (!category) throw new AppError(404, 'NOT_FOUND', 'The category does not exist');
    await claimParent(data.parent, data.level, category._id, session);
    if (
      data.level !== category.level &&
      (await CategoryModel.exists({ parent: category._id }).session(session))
    ) {
      throw new AppError(409, 'CATEGORY_HAS_CHILDREN', 'Move its subcategories first');
    }
    // Fields left out of the input are cleared.
    category.set({ image: undefined, mobileBanner: undefined, ...data, slug: data.slug ?? category.slug });
    category.revision += 1;
    await duplicateSlug(category.save({ session }));
    return category.toObject();
  });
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

export async function publicMainCategories(): Promise<{ name: string; slug: string; image: string | null }[]> {
  const main = await CategoryModel.find({ active: true, parent: null }).sort({ order: 1, name: 1, _id: 1 }).lean();
  return main.map(({ name, slug: s, image }) => ({ name, slug: s, image: image ?? null }));
}
