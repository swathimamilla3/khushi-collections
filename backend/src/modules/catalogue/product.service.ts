import mongoose, { type PipelineStage, type QueryFilter, type SortOrder } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { categoryPath, claimCategory, publicCategoryIds } from './category.service.js';
import { assetUrl, money, multilineText, objectId, requiredText, sku, slug, slugFrom, text } from './fields.js';
import { pricingSettings } from '../settings/settings.js';
import { offeredAddOns } from './add-ons.js';
import { ADD_ONS, FLAGS, type Product, ProductModel, SkuModel, STATUSES, VariantModel } from './product.model.js';
import { approvedStoreMatch } from './store-visibility.js';
import { approvedStoreIdBySlug, houseStoreId } from './public-stores.service.js';

const variantInput = z.object({
  colour: z
    .object({
      name: requiredText(60),
      hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a colour such as #a1b2c3'),
    })
    .optional(),
  size: text(40).default(''),
  sku,
  mrp: money.optional(),
  price: money.optional(),
  stock: z.number().int().min(0).max(1_000_000),
  image: assetUrl.optional(),
});

const productInput = z.object({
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
  images: z.array(z.object({ url: assetUrl, alt: text(200).default('') })).max(20).default([]),
  videoUrl: assetUrl.optional(),
  mrp: money,
  price: money,
  flags: z.array(z.enum(FLAGS)).default([]).transform((flags) => [...new Set(flags)]),
  addOns: z.array(z.enum(ADD_ONS)).default([]).transform((ids) => [...new Set(ids)]),
  seo: z
    .object({
      title: z.preprocess((v) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : v), text(120)).default(''),
      description: z
        .preprocess((v) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : v), text(320))
        .default(''),
    })
    .prefault({}),
  status: z.enum(STATUSES).default('draft'),
  variants: z.array(variantInput).min(1).max(250),
});

const normalise = (value: string) => value.normalize('NFKC').toLowerCase();

/**
 * Finds a free slug for an auto-derived base, so two products with the same
 * name don't collide: returns `base` if unused, otherwise `base-2`, `base-3`, …
 * (A race can still leave the chosen slug taken by the time we save; the
 * SLUG_TAKEN guard on save remains the final backstop.)
 */
export async function availableSlug(base: string): Promise<string> {
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const taken = new Set(
    (await ProductModel.find({ slug: new RegExp(`^${escaped}(-\\d+)?$`) }, 'slug').lean()).map(
      (p) => p.slug,
    ),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Creates a product with its variants. A variant without its own prices takes the product's. */
export async function createProduct(input: unknown): Promise<Product> {
  const { variants: rawVariants, ...data } = validate(productInput, input);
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
  const cheapest = variants.reduce((best, v) => (v.price < best.price ? v : best));
  const skus = [...new Set([data.sku, ...variants.map((v) => v.sku)])];
  const searchText = normalise(
    [data.name, data.brand, data.fabric, data.zariType, ...skus].join(' '),
  );
  // An explicit slug is honoured as-is (and still errors if taken); an
  // auto-derived one is numbered so duplicate names don't collide.
  const slugValue = data.slug ?? (await availableSlug(slugFrom(data.name)));

  return mongoose.connection.transaction(async (session) => {
    if (!(await claimCategory(data.category, session))) {
      throw new AppError(400, 'INVALID_CATEGORY', 'The category does not exist');
    }
    const product = new ProductModel({
      ...data,
      slug: slugValue,
      price: cheapest.price,
      mrp: cheapest.mrp,
      searchText,
    });
    const skuTaken = <T>(work: Promise<T>) =>
      unique('SKU_TAKEN', 'A SKU is repeated or already in use', work);
    await skuTaken(SkuModel.insertMany(skus.map((s) => ({ _id: s, product: product._id })), { session }));
    await unique('SLUG_TAKEN', 'Another product already uses this slug', product.save({ session }));
    const keys = variants.map((v) => JSON.stringify([v.colour.name, v.size]));
    if (new Set(keys).size !== keys.length) {
      throw new AppError(400, 'DUPLICATE_VARIANT', 'Two variants have the same colour and size');
    }
    await skuTaken(
      VariantModel.insertMany(variants.map((v) => ({ ...v, product: product._id })), { session }),
    );
    return product.toObject();
  });
}

export const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: -1 },
  popularity: { salesCount: -1, 'rating.count': -1, _id: -1 },
} as const satisfies Record<string, Record<string, SortOrder>>;

export const MAX_PAGE_SIZE = 48;

const wholeNumber = z.string().regex(/^\d{1,10}$/, 'must be a whole number').transform(Number);

const listQuery = z
  .object({
    search: text(100).optional(),
    category: slug.optional(),
    store: slug.optional(),
    minPrice: wholeNumber.optional(),
    maxPrice: wholeNumber.optional(),
    flag: z
      .union([z.string(), z.array(z.string())])
      .transform((value) => [value].flat().flatMap((item) => item.split(',')))
      .pipe(z.array(z.enum(FLAGS)).min(1).max(FLAGS.length))
      .optional(),
    sort: z.enum(Object.keys(SORTS) as (keyof typeof SORTS)[]).default('newest'),
    page: wholeNumber.pipe(z.number().min(1).max(10_000)).default(1),
    pageSize: wholeNumber
      .pipe(z.number().min(1))
      .transform((size) => Math.min(size, MAX_PAGE_SIZE))
      .default(20),
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    path: ['minPrice'],
    message: 'must not exceed maxPrice',
  });

const escapeRegex = (value: string) => value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

const CARD_FIELDS = 'name slug fabric price mrp flags rating images createdAt';
const CARD_PROJECTION = {
  name: 1, slug: 1, fabric: 1, price: 1, mrp: 1, flags: 1, rating: 1, images: 1, createdAt: 1,
} as const;
type CardField = '_id' | 'name' | 'slug' | 'fabric' | 'price' | 'mrp' | 'flags' | 'rating' | 'images';

async function toCards(products: readonly Pick<Product, CardField>[]) {
  const available = await VariantModel.distinct('product', {
    product: { $in: products.map((p) => p._id) },
    stock: { $gt: 0 },
  });
  const inStock = new Set(available.map(String));
  return products.map((p) => ({
    id: p._id.toHexString(),
    name: p.name,
    slug: p.slug,
    fabric: p.fabric,
    price: p.price,
    mrp: p.mrp,
    flags: p.flags,
    rating: p.rating,
    image: p.images[0] ? { url: p.images[0].url, alt: p.images[0].alt } : null,
    inStock: inStock.has(p._id.toHexString()),
  }));
}

export async function cardsFor(ids: readonly string[]) {
  const storeMatch = await approvedStoreMatch();
  return toCards(await ProductModel.find({ _id: { $in: ids }, status: 'active', ...storeMatch }, CARD_FIELDS).lean());
}

export async function listProducts(query: unknown) {
  const q = validate(listQuery, query);
  const storeMatch = await approvedStoreMatch();
  const filter: QueryFilter<Product> = { status: 'active', ...storeMatch };
  if (q.category) {
    const ids = await publicCategoryIds(q.category);
    if (!ids) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'The category does not exist');
    filter.category = { $in: ids };
  }
  if (q.store) {
    filter.store = await approvedStoreIdBySlug(q.store);
  }
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    filter.price = {
      ...(q.minPrice === undefined ? {} : { $gte: q.minPrice }),
      ...(q.maxPrice === undefined ? {} : { $lte: q.maxPrice }),
    };
  }
  if (q.flag) filter.flags = { $in: q.flag };
  // Every word must appear, as literal text.
  const words = q.search ? [...new Set(normalise(q.search).split(/\s+/))] : [];
  if (words.length > 0) {
    filter.$and = words.map((word) => ({ searchText: { $regex: escapeRegex(word) } }));
  }

  // The marketplace's own "house" store (Khushi Collections) is ranked first in
  // every listing/filter, then the shopper's chosen sort applies within each group.
  // Fold inStock into the same aggregation via $lookup to avoid a separate VariantModel.distinct() round-trip.
  const houseId = q.store ? null : await houseStoreId();
  type CardWithStock = Pick<Product, CardField> & { inStock: boolean };
  const inStockLookup: PipelineStage[] = [
    {
      $lookup: {
        from: VariantModel.collection.name,
        let: { pid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$product', '$$pid'] }, stock: { $gt: 0 } } },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: '_inStock',
      },
    },
    {
      $project: {
        ...CARD_PROJECTION,
        inStock: { $gt: [{ $size: '$_inStock' }, 0] },
      },
    },
  ];
  const sortPipeline: PipelineStage[] = houseId
    ? [
        { $match: filter },
        { $addFields: { housePriority: { $cond: [{ $eq: ['$store', houseId] }, 0, 1] } } },
        { $sort: { housePriority: 1, ...SORTS[q.sort] } },
        { $skip: (q.page - 1) * q.pageSize },
        { $limit: q.pageSize },
        ...inStockLookup,
      ]
    : [
        { $match: filter },
        { $sort: SORTS[q.sort] },
        { $skip: (q.page - 1) * q.pageSize },
        { $limit: q.pageSize },
        ...inStockLookup,
      ];

  const [products, total] = await Promise.all([
    ProductModel.aggregate<CardWithStock>(sortPipeline),
    ProductModel.countDocuments(filter),
  ]);
  return {
    items: products.map((p) => ({
      id: p._id.toHexString(),
      name: p.name,
      slug: p.slug,
      fabric: p.fabric,
      price: p.price,
      mrp: p.mrp,
      flags: p.flags,
      rating: p.rating,
      image: p.images[0] ? { url: p.images[0].url, alt: p.images[0].alt } : null,
      inStock: Boolean(p.inStock),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function getProduct(productSlug: unknown) {
  const parsed = slug.safeParse(productSlug);
  const storeMatch = parsed.success ? await approvedStoreMatch() : null;
  const product =
    parsed.success && storeMatch
      ? await ProductModel.findOne({ slug: parsed.data, status: 'active', ...storeMatch }).lean()
      : null;
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');
  const [variants, path, { addOnFees }] = await Promise.all([
    VariantModel.find({ product: product._id }).sort({ position: 1, _id: 1 }).lean(),
    product.category ? categoryPath(product.category) : [],
    pricingSettings(),
  ]);
  return {
    id: product._id.toHexString(),
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    brand: product.brand,
    description: product.description,
    // An inactive category hides its link and everything below it.
    categories: path
      .slice(0, path.every((c) => c.active) ? undefined : path.findIndex((c) => !c.active))
      .map(({ name, slug: s, level }) => ({ name, slug: s, level })),
    fabric: product.fabric,
    zariType: product.zariType,
    sareeLength: product.sareeLength,
    blouseLength: product.blouseLength,
    hasBlousePiece: product.hasBlousePiece,
    images: product.images.map(({ url, alt }) => ({ url, alt })),
    videoUrl: product.videoUrl ?? null,
    price: product.price,
    mrp: product.mrp,
    flags: product.flags,
    addOns: offeredAddOns(product, addOnFees),
    seo: product.seo,
    rating: product.rating,
    variants: variants.map((v) => ({
      id: v._id.toHexString(),
      colour: v.colour.name ? v.colour : null,
      size: v.size,
      sku: v.sku,
      price: v.price,
      mrp: v.mrp,
      stock: v.stock,
      image: v.image ?? null,
    })),
  };
}
