import mongoose, { type ClientSession, type PipelineStage, type QueryFilter, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { noNote, type Note } from '../audit/audit.js';
import { removeUnreferencedMedia, verifyMediaRefs } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
import { CategoryModel } from './category.model.js';
import { categoryPath, claimCategory } from './category.service.js';
import { assetUrl, money, multilineText, objectId, requiredText, sku, slug, slugFrom, text } from './fields.js';
import { isProductInOrder } from './order-usage.js';
import { availableSlug } from './product.service.js';
import { ADD_ONS, FLAGS, type Product, ProductModel, SkuModel, STATUSES, type Variant, VariantModel } from './product.model.js';
import { StoreModel } from '../stores/store.model.js';

const optionalPublicId = text(200)
  .optional()
  .transform((value) => (value ? value : undefined));

const colourSchema = z.object({
  name: requiredText(60),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a colour such as #a1b2c3'),
});

const imageInput = z.object({
  url: assetUrl,
  alt: text(200).default(''),
  publicId: optionalPublicId,
});

const tagsInput = z
  .array(requiredText(40))
  .max(30)
  .default([])
  .transform((tags) => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const tag of tags) {
      const lower = tag.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        result.push(tag);
      }
    }
    return result;
  });

const createVariantInput = z
  .object({
    colour: colourSchema.optional(),
    size: text(40).default(''),
    sku,
    mrp: money.optional(),
    price: money.optional(),
    stock: z.number().int().min(0).max(1_000_000),
    image: assetUrl.optional(),
    imagePublicId: optionalPublicId,
  })
  .strict();

const existingVariantUpdateInput = z
  .object({
    id: objectId,
    colour: colourSchema.optional(),
    size: text(40).default(''),
    sku,
    mrp: money.optional(),
    price: money.optional(),
    stockDelta: z.number().int().min(-1_000_000).max(1_000_000).default(0),
    image: assetUrl.optional(),
    imagePublicId: optionalPublicId,
  })
  .strict();

const newVariantUpdateInput = z
  .object({
    colour: colourSchema.optional(),
    size: text(40).default(''),
    sku,
    mrp: money.optional(),
    price: money.optional(),
    initialStock: z.number().int().min(0).max(1_000_000).default(0),
    image: assetUrl.optional(),
    imagePublicId: optionalPublicId,
  })
  .strict();

const baseProductFields = {
  name: requiredText(160),
  slug: slug.optional(),
  sku,
  brand: text(80).default(''),
  description: multilineText(10_000).default(''),
  category: objectId.nullable().default(null),
  fabric: text(80).default(''),
  zariType: text(80).default(''),
  sareeLength: text(40).default(''),
  blouseLength: text(40).default(''),
  hasBlousePiece: z.boolean().default(false),
  images: z.array(imageInput).max(20).default([]),
  videoUrl: assetUrl.optional(),
  mrp: money,
  price: money,
  taxRate: z.number().min(0).max(28).default(0),
  flags: z.array(z.enum(FLAGS)).default([]).transform((flags) => [...new Set(flags)]),
  /** Left out, an update keeps the stored ones. */
  addOns: z.array(z.enum(ADD_ONS)).transform((list) => [...new Set(list)]).optional(),
  tags: tagsInput,
  seo: z
    .object({
      title: z.preprocess((v) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : v), text(120)).default(''),
      description: z
        .preprocess((v) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : v), text(320))
        .default(''),
    })
    .prefault({}),
  status: z.enum(STATUSES).default('draft'),
};

const createProductInput = z.object({
  ...baseProductFields,
  variants: z.array(createVariantInput).min(1).max(250),
});

const updateProductInput = z.object({
  ...baseProductFields,
  revision: z.number().int().min(0),
  variants: z.array(z.union([existingVariantUpdateInput, newVariantUpdateInput])).min(1).max(250),
});

const stockAdjustInput = z.object({
  delta: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((n) => n !== 0, 'must not be zero'),
});

const archiveInput = z
  .object({
    revision: z.number().int().min(0).optional(),
  })
  .prefault({});

const wholeNumber = z.string().regex(/^\d{1,10}$/, 'must be a whole number').transform(Number);

export const ADMIN_PRODUCT_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  updated: { updatedAt: -1, _id: -1 },
  'name-asc': { name: 1, _id: 1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: -1 },
  'stock-asc': { totalStock: 1, _id: 1 },
  'stock-desc': { totalStock: -1, _id: -1 },
} as const satisfies Record<string, Record<string, 1 | -1>>;

const adminListQuery = z
  .object({
    search: text(100).optional(),
    category: objectId.optional(),
    store: objectId.optional(),
    status: z.enum(STATUSES).optional(),
    flag: z
      .union([z.string(), z.array(z.string())])
      .transform((value) => [value].flat().flatMap((item) => item.split(',').filter(Boolean)))
      .pipe(z.array(z.enum(FLAGS)).min(1).max(FLAGS.length))
      .optional(),
    tag: text(40).optional(),
    image: z.enum(['with', 'missing']).optional(),
    minPrice: wholeNumber.optional(),
    maxPrice: wholeNumber.optional(),
    stock: z.enum(['in-stock', 'low-stock', 'out-of-stock']).optional(),
    sort: z.enum(Object.keys(ADMIN_PRODUCT_SORTS) as (keyof typeof ADMIN_PRODUCT_SORTS)[]).default('newest'),
    page: wholeNumber.pipe(z.number().min(1).max(10_000)).default(1),
    pageSize: wholeNumber
      .pipe(z.number().min(1))
      .transform((size) => Math.min(size, 48))
      .default(20),
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    path: ['minPrice'],
    message: 'must not exceed maxPrice',
  });

const normalise = (value: string) => value.normalize('NFKC').toLowerCase();
const escapeRegex = (value: string) => value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const LOW_STOCK_THRESHOLD = 5;

function buildSearchText(
  data: { name: string; brand: string; fabric: string; zariType: string; tags: string[] },
  skus: readonly string[],
) {
  return normalise([data.name, data.brand, data.fabric, data.zariType, ...data.tags, ...skus].join(' '));
}

async function allDescendantCategoryIds(rootId: string): Promise<Types.ObjectId[]> {
  const root = await CategoryModel.findById(rootId, '_id').lean();
  if (!root) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'The category does not exist');
  const ids = [root._id];
  let parents = [root._id];
  while (parents.length > 0) {
    const children = await CategoryModel.find({ parent: { $in: parents } }, '_id').lean();
    parents = children.map((child) => child._id);
    ids.push(...parents);
  }
  return ids;
}

export async function listAdminProducts(query: unknown = {}) {
  const q = validate(adminListQuery, query);
  const match: QueryFilter<Product> = {};
  // Archived products are hidden from the default list; they appear only when the
  // Archived status filter is selected explicitly.
  if (q.status) match.status = q.status;
  else match.status = { $ne: 'archived' };
  if (q.category) {
    match.category = { $in: await allDescendantCategoryIds(q.category) };
  }
  if (q.store) match.store = new mongoose.Types.ObjectId(q.store);
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    match.price = {
      ...(q.minPrice === undefined ? {} : { $gte: q.minPrice }),
      ...(q.maxPrice === undefined ? {} : { $lte: q.maxPrice }),
    };
  }
  if (q.flag) match.flags = { $in: q.flag };
  if (q.image === 'with') match['images.0'] = { $exists: true };
  else if (q.image === 'missing') match['images.0'] = { $exists: false };
  if (q.tag) {
    match.tags = { $regex: `^${escapeRegex(q.tag)}$`, $options: 'i' };
  }
  const words = q.search ? [...new Set(normalise(q.search).split(/\s+/).filter(Boolean))] : [];
  if (words.length > 0) {
    match.$and = words.map((word) => ({ searchText: { $regex: escapeRegex(word) } }));
  }

  // Every product's stock is counted only when it decides what is listed.
  const stockDecides = q.stock !== undefined || q.sort === 'stock-asc' || q.sort === 'stock-desc';
  const withStock = [
    {
      $lookup: {
        from: VariantModel.collection.name,
        localField: '_id',
        foreignField: 'product',
        as: 'variants',
      },
    },
    {
      $addFields: {
        totalStock: { $sum: '$variants.stock' },
        variantCount: { $size: '$variants' },
      },
    },
  ];
  const pipeline: PipelineStage[] = [{ $match: match }, ...(stockDecides ? withStock : [])];

  if (q.stock === 'out-of-stock') {
    pipeline.push({ $match: { totalStock: 0 } });
  } else if (q.stock === 'low-stock') {
    pipeline.push({ $match: { totalStock: { $gt: 0, $lte: LOW_STOCK_THRESHOLD } } });
  } else if (q.stock === 'in-stock') {
    pipeline.push({ $match: { totalStock: { $gt: 0 } } });
  }

  pipeline.push({
    $facet: {
      total: [{ $count: 'count' }],
      items: [
        { $sort: ADMIN_PRODUCT_SORTS[q.sort] },
        { $skip: (q.page - 1) * q.pageSize },
        { $limit: q.pageSize },
        ...(stockDecides ? [] : withStock),
        {
          $project: {
            name: 1,
            slug: 1,
            sku: 1,
            category: 1,
            store: 1,
            price: 1,
            mrp: 1,
            status: 1,
            flags: 1,
            tags: 1,
            images: { $slice: ['$images', 1] },
            totalStock: 1,
            variantCount: 1,
            revision: 1,
            updatedAt: 1,
            createdAt: 1,
          },
        },
      ],
    },
  });

  interface AggregatedProduct {
    _id: Types.ObjectId;
    name: string;
    slug: string;
    sku: string;
    category: Types.ObjectId | null;
    store: Types.ObjectId | null;
    price: number;
    mrp: number;
    status: (typeof STATUSES)[number];
    flags: Product['flags'];
    tags: string[];
    images: Product['images'];
    totalStock: number;
    variantCount: number;
    revision: number;
    updatedAt?: Date;
    createdAt: Date;
  }

  const [agg] = await ProductModel.aggregate<{
    total: { count: number }[];
    items: AggregatedProduct[];
  }>(pipeline);

  const rawItems = agg?.items ?? [];
  const total = agg?.total[0]?.count ?? 0;

  const categoryIds = [
    ...new Set(rawItems.map((p) => p.category).filter((id): id is Types.ObjectId => id !== null)),
  ];
  const categories =
    categoryIds.length > 0 ? await CategoryModel.find({ _id: { $in: categoryIds } }, 'name').lean() : [];
  const categoryMap = new Map(categories.map((c) => [c._id.toHexString(), c.name]));

  const storeIds = [...new Set(rawItems.map((p) => p.store).filter((id): id is Types.ObjectId => id !== null))];
  const stores = storeIds.length > 0 ? await StoreModel.find({ _id: { $in: storeIds } }, 'name slug').lean() : [];
  const storeMap = new Map(stores.map((s) => [s._id.toHexString(), { name: s.name, slug: s.slug }]));

  return {
    items: rawItems.map((p) => ({
      id: p._id.toHexString(),
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      category: p.category?.toHexString() ?? null,
      categoryName: p.category ? (categoryMap.get(p.category.toHexString()) ?? null) : null,
      store: p.store?.toHexString() ?? null,
      storeName: p.store ? (storeMap.get(p.store.toHexString())?.name ?? null) : null,
      storeSlug: p.store ? (storeMap.get(p.store.toHexString())?.slug ?? null) : null,
      price: p.price,
      mrp: p.mrp,
      status: p.status,
      flags: p.flags,
      tags: p.tags ?? [],
      image: p.images[0] ? { url: p.images[0].url, alt: p.images[0].alt } : null,
      totalStock: p.totalStock,
      variantCount: p.variantCount,
      revision: p.revision,
      updatedAt: (p.updatedAt ?? p.createdAt).toISOString(),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function getAdminProduct(id: string) {
  const productId = validate(objectId, id);
  const product = await ProductModel.findById(productId).lean();
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  const [variants, path, inOrders] = await Promise.all([
    VariantModel.find({ product: product._id }).sort({ position: 1, _id: 1 }).lean(),
    product.category ? categoryPath(product.category) : [],
    isProductInOrder(product._id),
  ]);
  return {
    id: product._id.toHexString(),
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    brand: product.brand,
    description: product.description,
    category: product.category?.toHexString() ?? null,
    categories: path.map((c) => ({
      id: c._id.toHexString(),
      name: c.name,
      slug: c.slug,
      level: c.level,
    })),
    fabric: product.fabric,
    zariType: product.zariType,
    sareeLength: product.sareeLength,
    blouseLength: product.blouseLength,
    hasBlousePiece: product.hasBlousePiece,
    taxRate: product.taxRate ?? 0,
    images: product.images.map((img) => ({
      url: img.url,
      alt: img.alt,
      ...(img.publicId ? { publicId: img.publicId } : {}),
    })),
    videoUrl: product.videoUrl ?? null,
    price: product.price,
    mrp: product.mrp,
    flags: product.flags,
    addOns: product.addOns ?? [],
    tags: product.tags ?? [],
    seo: product.seo,
    status: product.status,
    revision: product.revision,
    inOrders,
    variants: variants.map((v) => ({
      id: v._id.toHexString(),
      colour: v.colour.name ? v.colour : null,
      size: v.size,
      sku: v.sku,
      price: v.price,
      mrp: v.mrp,
      stock: v.stock,
      image: v.image ?? null,
      imagePublicId: v.imagePublicId ?? null,
      position: v.position,
    })),
  };
}

/**
 * The product's price is the lowest variant price, and its MRP is the MRP of that variant. A product
 * price or MRP typed that says otherwise is refused, never silently replaced.
 */
function listingVariant<V extends { price: number; mrp: number }>(
  data: { price: number; mrp: number },
  variants: readonly V[],
): V {
  const lowest = Math.min(...variants.map((v) => v.price));
  if (data.price !== lowest) {
    throw new AppError(
      400,
      'PRICE_MISMATCH',
      `The product price is the lowest variant price (₹${(lowest / 100).toFixed(2)}). Change the variant prices to change it.`,
    );
  }
  const match = variants.find((v) => v.price === lowest && v.mrp === data.mrp);
  if (!match) {
    throw new AppError(
      400,
      'PRICE_MISMATCH',
      'The product MRP is the MRP of the variant with the lowest price. Change the variant MRP to change it.',
    );
  }
  return match;
}

export async function createAdminProduct(
  input: unknown,
  storage?: StorageAdapter,
  note: Note = noNote,
  store?: Types.ObjectId | string | null,
) {
  const { variants: rawVariants, ...data } = validate(createProductInput, input);
  await verifyMediaRefs(storage, [
    ...data.images.map((image) => ({ url: image.url, publicId: image.publicId })),
    ...rawVariants.map((variant) => ({ url: variant.image, publicId: variant.imagePublicId })),
  ]);
  const variants = rawVariants.map((variant, position) => ({
    ...variant,
    colour: variant.colour ?? { name: '', hex: '' },
    price: variant.price ?? data.price,
    mrp: variant.mrp ?? data.mrp,
    position,
  }));
  if (data.price > data.mrp || variants.some((v) => v.price > v.mrp)) {
    throw new AppError(400, 'PRICE_ABOVE_MRP', 'The selling price cannot exceed the MRP');
  }
  const variantSkuSet = new Set(variants.map((v) => v.sku));
  if (variantSkuSet.size !== variants.length) {
    throw new AppError(409, 'SKU_TAKEN', 'A SKU is repeated or already in use');
  }
  const keys = variants.map((v) => JSON.stringify([v.colour.name, v.size]));
  if (new Set(keys).size !== keys.length) {
    throw new AppError(400, 'DUPLICATE_VARIANT', 'Two variants have the same colour and size');
  }

  const cheapest = listingVariant(data, variants);
  const skus = [...new Set([data.sku, ...variants.map((v) => v.sku)])];
  const searchText = buildSearchText(data, skus);
  // An explicit slug is honoured as-is (and still errors if taken); an
  // auto-derived one is numbered so duplicate names don't collide.
  const slugValue = data.slug ?? (await availableSlug(slugFrom(data.name)));

  const createdId = await mongoose.connection.transaction(async (session) => {
    if (!(await claimCategory(data.category, session))) {
      throw new AppError(400, 'INVALID_CATEGORY', 'The category does not exist');
    }
    const product = new ProductModel({
      ...data,
      store: store ?? null,
      slug: slugValue,
      price: cheapest.price,
      mrp: cheapest.mrp,
      searchText,
      revision: 0,
    });
    const skuTaken = <T>(work: Promise<T>) =>
      unique('SKU_TAKEN', 'A SKU is repeated or already in use', work);
    await skuTaken(SkuModel.insertMany(skus.map((s) => ({ _id: s, product: product._id })), { session }));
    await unique('SLUG_TAKEN', 'Another product already uses this slug', product.save({ session }));
    await skuTaken(
      VariantModel.insertMany(variants.map((v) => ({ ...v, product: product._id })), { session }),
    );
    await note(session, 'product.create', product._id.toHexString());
    return product._id.toHexString();
  });

  return getAdminProduct(createdId);
}

export async function updateAdminProduct(
  id: string,
  input: unknown,
  storage?: StorageAdapter,
  logger?: Logger,
  note: Note = noNote,
) {
  const productId = validate(objectId, id);
  const { variants: rawVariants, revision, ...data } = validate(updateProductInput, input);

  const variants = rawVariants.map((variant, position) => ({
    ...variant,
    colour: variant.colour ?? { name: '', hex: '' },
    price: variant.price ?? data.price,
    mrp: variant.mrp ?? data.mrp,
    position,
  }));

  if (data.price > data.mrp || variants.some((v) => v.price > v.mrp)) {
    throw new AppError(400, 'PRICE_ABOVE_MRP', 'The selling price cannot exceed the MRP');
  }
  const variantSkuSet = new Set(variants.map((v) => v.sku));
  if (variantSkuSet.size !== variants.length) {
    throw new AppError(409, 'SKU_TAKEN', 'A SKU is repeated or already in use');
  }
  const keys = variants.map((v) => JSON.stringify([v.colour.name, v.size]));
  if (new Set(keys).size !== keys.length) {
    throw new AppError(400, 'DUPLICATE_VARIANT', 'Two variants have the same colour and size');
  }

  const keptIds = new Set<string>();
  for (const v of variants) {
    if ('id' in v) {
      if (keptIds.has(v.id)) {
        throw new AppError(400, 'DUPLICATE_VARIANT', 'Duplicate variant id in update');
      }
      keptIds.add(v.id);
    }
  }

  const cheapest = listingVariant(data, variants);
  const skus = [...new Set([data.sku, ...variants.map((v) => v.sku)])];
  const searchText = buildSearchText(data, skus);

  const removedMedia = await mongoose.connection.transaction(async (session) => {
    const existing = await ProductModel.findById(productId).session(session).lean();
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
    if (existing.revision !== revision) {
      throw new AppError(409, 'CONFLICT', 'This product was changed by someone else. Reload and try again.');
    }
    if (!(await claimCategory(data.category, session))) {
      throw new AppError(400, 'INVALID_CATEGORY', 'The category does not exist');
    }

    const existingVariants = await VariantModel.find({ product: existing._id }).session(session).lean();
    const existingVariantMap = new Map(existingVariants.map((v) => [v._id.toHexString(), v]));
    for (const variantId of keptIds) {
      if (!existingVariantMap.has(variantId)) {
        throw new AppError(400, 'INVALID_VARIANT', 'The variant does not belong to this product');
      }
    }

    // Images already stored on this product (e.g. from the original import) are kept as-is; only
    // newly added images must have been uploaded through this store.
    const mediaKey = (publicId: string, url: string) => `${publicId}\u0000${url}`;
    const knownMedia = new Set<string>();
    for (const image of existing.images ?? []) {
      if (image.publicId) knownMedia.add(mediaKey(image.publicId, image.url));
    }
    for (const v of existingVariants) {
      if (v.imagePublicId && v.image) knownMedia.add(mediaKey(v.imagePublicId, v.image));
    }
    const newMediaRefs = [
      ...data.images.map((image) => ({ url: image.url, publicId: image.publicId })),
      ...rawVariants.map((variant) => ({ url: variant.image, publicId: variant.imagePublicId })),
    ].filter((ref) => !(ref.publicId && ref.url && knownMedia.has(mediaKey(ref.publicId, ref.url))));
    await verifyMediaRefs(storage, newMediaRefs);

    const oldSkus = new Set([existing.sku, ...existingVariants.map((v) => v.sku)]);
    const newSkus = new Set(skus);
    const removedSkus = [...oldSkus].filter((s) => !newSkus.has(s));
    const addedSkus = [...newSkus].filter((s) => !oldSkus.has(s));

    if (removedSkus.length > 0) {
      await SkuModel.deleteMany({ _id: { $in: removedSkus }, product: existing._id }).session(session);
    }
    if (addedSkus.length > 0) {
      await unique(
        'SKU_TAKEN',
        'A SKU is repeated or already in use',
        SkuModel.insertMany(
          addedSkus.map((s) => ({ _id: s, product: existing._id })),
          { session },
        ),
      );
    }

    const removedVariantIds = existingVariants
      .filter((v) => !keptIds.has(v._id.toHexString()))
      .map((v) => v._id);
    if (removedVariantIds.length > 0) {
      await VariantModel.deleteMany({ _id: { $in: removedVariantIds }, product: existing._id }).session(session);
    }

    // Temporarily park kept variants' unique fields so swaps within the product cannot collide mid-update.
    const keptUpdates = variants.filter(
      (v): v is Extract<(typeof variants)[number], { id: string }> => 'id' in v,
    );
    if (keptUpdates.length > 1) {
      await VariantModel.bulkWrite(
        keptUpdates.map((v) => ({
          updateOne: {
            filter: { _id: new mongoose.Types.ObjectId(v.id), product: existing._id },
            update: { $set: { sku: `__TMP_${v.id}`, size: `__TMP_${v.id}` } },
          },
        })),
        { session },
      );
    }

    for (const v of keptUpdates) {
      const unset: Record<string, 1> = {};
      if (!v.image) unset.image = 1;
      if (!v.imagePublicId) unset.imagePublicId = 1;

      const filter: QueryFilter<Variant> = {
        _id: new mongoose.Types.ObjectId(v.id),
        product: existing._id,
        ...(v.stockDelta < 0 ? { stock: { $gte: -v.stockDelta } } : {}),
      };
      const update: Record<string, unknown> = {
        $set: {
          colour: v.colour,
          size: v.size,
          sku: v.sku,
          price: v.price,
          mrp: v.mrp,
          position: v.position,
          ...(v.image ? { image: v.image } : {}),
          ...(v.imagePublicId ? { imagePublicId: v.imagePublicId } : {}),
        },
        ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
        ...(v.stockDelta !== 0 ? { $inc: { stock: v.stockDelta } } : {}),
      };
      const updatedVariant = await unique(
        'SKU_TAKEN',
        'A SKU is repeated or already in use',
        VariantModel.findOneAndUpdate(filter, update, { session }).lean(),
      );
      if (!updatedVariant) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock cannot go below zero');
      }
    }

    const newVariants = variants.filter(
      (v): v is Extract<(typeof variants)[number], { initialStock: number }> => !('id' in v),
    );
    if (newVariants.length > 0) {
      await unique(
        'SKU_TAKEN',
        'A SKU is repeated or already in use',
        VariantModel.insertMany(
          newVariants.map(({ initialStock, ...rest }) => ({
            ...rest,
            stock: initialStock,
            product: existing._id,
          })),
          { session },
        ),
      );
    }

    const nextSlug = data.slug ?? existing.slug;
    const { videoUrl, addOns, ...restProduct } = data;
    const updatedProduct = await unique(
      'SLUG_TAKEN',
      'Another product already uses this slug',
      ProductModel.findOneAndUpdate(
        { _id: existing._id, revision },
        {
          $set: {
            ...restProduct,
            slug: nextSlug,
            price: cheapest.price,
            mrp: cheapest.mrp,
            searchText,
            ...(addOns ? { addOns } : {}),
            ...(videoUrl ? { videoUrl } : {}),
          },
          ...(videoUrl ? {} : { $unset: { videoUrl: 1 } }),
          $inc: { revision: 1 },
        },
        { session },
      ).lean(),
    );
    if (!updatedProduct) {
      throw new AppError(409, 'CONFLICT', 'This product was changed by someone else. Reload and try again.');
    }

    await note(session, 'product.change', productId, { status: data.status });
    const previousPublicIds = [
      ...existing.images.map((i) => i.publicId),
      ...existingVariants.map((v) => v.imagePublicId),
    ];
    const nextPublicIds = new Set([
      ...data.images.map((i) => i.publicId),
      ...variants.map((v) => v.imagePublicId),
    ]);
    return previousPublicIds.filter((pid): pid is string => Boolean(pid && !nextPublicIds.has(pid)));
  });

  if (storage && removedMedia.length > 0) {
    await removeUnreferencedMedia(storage, removedMedia, logger);
  }
  return getAdminProduct(productId);
}

export async function adjustVariantStock(productIdRaw: string, variantIdRaw: string, input: unknown, note: Note = noNote) {
  const productId = validate(objectId, productIdRaw);
  const variantId = validate(objectId, variantIdRaw);
  const { delta } = validate(stockAdjustInput, input);

  const filter: QueryFilter<Variant> = {
    _id: new mongoose.Types.ObjectId(variantId),
    product: new mongoose.Types.ObjectId(productId),
    ...(delta < 0 ? { stock: { $gte: -delta } } : {}),
  };
  return mongoose.connection.transaction(async (session) => {
    const updated = await VariantModel.findOneAndUpdate(filter, { $inc: { stock: delta } }, { returnDocument: 'after', session }).lean();
    if (!updated) {
      if (await VariantModel.exists({ _id: variantId, product: productId }).session(session)) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock cannot go below zero');
      }
      throw new AppError(404, 'NOT_FOUND', 'The variant does not exist');
    }
    await note(session, 'product.stock', productId, { variant: variantId, delta, stock: updated.stock });
    return { id: updated._id.toHexString(), stock: updated.stock };
  });
}

async function allocateCopySlug(baseSlug: string, session: ClientSession): Promise<string> {
  const trimmed = baseSlug.slice(0, 110).replace(/-+$/, '') || 'product';
  for (let n = 1; n <= 1000; n += 1) {
    const candidate = n === 1 ? `${trimmed}-copy` : `${trimmed}-copy-${n}`;
    if (!(await ProductModel.exists({ slug: candidate }).session(session))) {
      return candidate;
    }
  }
  return `${trimmed}-${Date.now()}`;
}

async function allocateCopySku(
  baseSku: string,
  claimed: Set<string>,
  session: ClientSession,
): Promise<string> {
  const trimmed = baseSku.slice(0, 54);
  for (let n = 1; n <= 1000; n += 1) {
    const candidate = n === 1 ? `${trimmed}-COPY` : `${trimmed}-COPY-${n}`;
    if (!claimed.has(candidate) && !(await SkuModel.exists({ _id: candidate }).session(session))) {
      claimed.add(candidate);
      return candidate;
    }
  }
  const fallback = `${trimmed}-${Date.now()}`.slice(0, 64);
  claimed.add(fallback);
  return fallback;
}

export async function duplicateAdminProduct(id: string, note: Note = noNote) {
  const sourceId = validate(objectId, id);
  const createdId = await mongoose.connection.transaction(async (session) => {
    const source = await ProductModel.findById(sourceId).session(session).lean();
    if (!source) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
    const sourceVariants = await VariantModel.find({ product: source._id })
      .sort({ position: 1, _id: 1 })
      .session(session)
      .lean();

    const claimedCategory = (await claimCategory(source.category, session)) ? source.category : null;
    const claimedSkus = new Set<string>();
    const copySlug = await allocateCopySlug(source.slug, session);
    const copySku = await allocateCopySku(source.sku, claimedSkus, session);
    const copyVariants = [];
    for (const v of sourceVariants) {
      copyVariants.push({
        colour: v.colour,
        size: v.size,
        sku: await allocateCopySku(v.sku, claimedSkus, session),
        price: v.price,
        mrp: v.mrp,
        stock: 0,
        ...(v.image ? { image: v.image } : {}),
        ...(v.imagePublicId ? { imagePublicId: v.imagePublicId } : {}),
        position: v.position,
      });
    }
    const copyName = `${source.name.slice(0, 153)} (Copy)`;
    const skus = [...new Set([copySku, ...copyVariants.map((v) => v.sku)])];
    const searchText = buildSearchText(
      { name: copyName, brand: source.brand, fabric: source.fabric, zariType: source.zariType, tags: source.tags ?? [] },
      skus,
    );

    const copy = new ProductModel({
      name: copyName,
      slug: copySlug,
      sku: copySku,
      brand: source.brand,
      description: source.description,
      category: claimedCategory,
      fabric: source.fabric,
      zariType: source.zariType,
      sareeLength: source.sareeLength,
      blouseLength: source.blouseLength,
      hasBlousePiece: source.hasBlousePiece,
      taxRate: source.taxRate ?? 0,
      images: source.images,
      ...(source.videoUrl ? { videoUrl: source.videoUrl } : {}),
      price: source.price,
      mrp: source.mrp,
      flags: source.flags,
      addOns: source.addOns ?? [],
      tags: source.tags ?? [],
      seo: source.seo,
      status: 'draft',
      salesCount: 0,
      rating: { average: 0, count: 0 },
      searchText,
      revision: 0,
    });

    await SkuModel.insertMany(
      skus.map((s) => ({ _id: s, product: copy._id })),
      { session },
    );
    await copy.save({ session });
    if (copyVariants.length > 0) {
      await VariantModel.insertMany(
        copyVariants.map((v) => ({ ...v, product: copy._id })),
        { session },
      );
    }
    await note(session, 'product.duplicate', copy._id.toHexString(), { of: sourceId });
    return copy._id.toHexString();
  });

  return getAdminProduct(createdId);
}

const productStatusInput = z.object({
  status: z.enum(STATUSES),
  revision: z.number().int().min(0).optional(),
});

/** Set only a product's status (e.g. draft → active) without sending the whole product. */
export async function setAdminProductStatus(id: string, input: unknown) {
  const productId = validate(objectId, id);
  const { status, revision } = validate(productStatusInput, input);
  const filter = revision === undefined ? { _id: productId } : { _id: productId, revision };
  const changed = await ProductModel.updateOne(filter, { $set: { status }, $inc: { revision: 1 } });
  if (changed.matchedCount !== 1) {
    if (revision !== undefined && (await ProductModel.exists({ _id: productId }))) {
      throw new AppError(409, 'CONFLICT', 'This product was changed by someone else. Reload and try again.');
    }
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  }
  return getAdminProduct(productId);
}

export async function archiveAdminProduct(id: string, input: unknown = {}, note: Note = noNote) {
  const productId = validate(objectId, id);
  const { revision } = validate(archiveInput, input);
  const filter = revision === undefined ? { _id: productId } : { _id: productId, revision };
  await mongoose.connection.transaction(async (session) => {
    const changed = await ProductModel.updateOne(filter, { $set: { status: 'archived' }, $inc: { revision: 1 } }, { session });
    if (changed.matchedCount !== 1) {
      if (revision !== undefined && (await ProductModel.exists({ _id: productId }).session(session))) {
        throw new AppError(409, 'CONFLICT', 'This product was changed by someone else. Reload and try again.');
      }
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
    }
    await note(session, 'product.archive', productId);
  });
  return getAdminProduct(productId);
}

export async function deleteOrArchiveAdminProduct(
  id: string,
  storage?: StorageAdapter,
  logger?: Logger,
  note: Note = noNote,
): Promise<{ action: 'archived' | 'deleted'; id: string }> {
  const productId = validate(objectId, id);
  const result = await mongoose.connection.transaction(async (session) => {
    const product = await ProductModel.findById(productId).session(session).lean();
    if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
    if (await isProductInOrder(product._id, session)) {
      await ProductModel.updateOne(
        { _id: product._id },
        { $set: { status: 'archived' }, $inc: { revision: 1 } },
        { session },
      );
      await note(session, 'product.archive', productId);
      return { action: 'archived' as const, id: productId, publicIds: [] as string[] };
    }
    const variants = await VariantModel.find({ product: product._id }, 'imagePublicId').session(session).lean();
    const publicIds = [
      ...product.images.map((i) => i.publicId),
      ...variants.map((v) => v.imagePublicId),
    ].filter((pid): pid is string => Boolean(pid));

    await VariantModel.deleteMany({ product: product._id }).session(session);
    await SkuModel.deleteMany({ product: product._id }).session(session);
    await ProductModel.deleteOne({ _id: product._id }).session(session);
    await note(session, 'product.delete', productId);
    return { action: 'deleted' as const, id: productId, publicIds };
  });

  if (result.action === 'deleted' && storage && result.publicIds.length > 0) {
    await removeUnreferencedMedia(storage, result.publicIds, logger);
  }
  return { action: result.action, id: result.id };
}
