import type { Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { objectId, slug } from '../catalogue/fields.js';
import { ProductModel } from '../catalogue/product.model.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { enforce, HOUR } from '../rate-limit/rate-limit.js';
import { multilineText, text } from '../../validation/text.js';
import { hasCustomerPurchasedProduct } from './purchase-check.js';
import { REVIEW_STATUSES, ReviewModel } from './review.model.js';

const ratingQueues = new Map<string, Promise<void>>();

/**
 * Serialises rating recalculation per product so concurrent approve, reject and delete calls
 * always leave the product's rating summary equal to the final committed set of approved reviews.
 */
async function recalculateProductRating(productId: Types.ObjectId): Promise<void> {
  const key = productId.toHexString();
  const previous = ratingQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const [agg] = await ReviewModel.aggregate<{ count: number; avg: number }>([
        { $match: { product: productId, status: 'approved' } },
        { $group: { _id: null, count: { $sum: 1 }, avg: { $avg: '$rating' } } },
      ]);
      await ProductModel.updateOne(
        { _id: productId },
        {
          $set: {
            'rating.count': agg?.count ?? 0,
            'rating.average': agg ? Math.round(agg.avg * 10) / 10 : 0,
          },
        },
      );
    });
  ratingQueues.set(key, next);
  try {
    await next;
  } finally {
    if (ratingQueues.get(key) === next) ratingQueues.delete(key);
  }
}

onCustomerDeletion(async (customerId, session) => {
  await ReviewModel.updateMany(
    { customer: customerId },
    { $set: { customer: null, authorName: 'Former customer' } },
    { session },
  );
});

const createReviewInput = z.object({
  rating: z.number().int().min(1).max(5),
  title: text(120).default(''),
  comment: multilineText(2000).refine((s) => s.length >= 5, 'Review must be at least 5 characters'),
});

const publicListQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(10),
});

const adminListQuery = z.object({
  status: z.enum(REVIEW_STATUSES).optional(),
  search: text(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export async function listProductReviews(
  rawSlug: unknown,
  query: unknown,
  customerId: Types.ObjectId | null,
) {
  const parsedSlug = slug.safeParse(rawSlug);
  const product = parsedSlug.success
    ? await ProductModel.findOne({ slug: parsedSlug.data, status: 'active' }, '_id rating').lean()
    : null;
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');

  const q = validate(publicListQuery, query);
  const filter = { product: product._id, status: 'approved' as const };
  const [items, total, existingReview, purchased] = await Promise.all([
    ReviewModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    ReviewModel.countDocuments(filter),
    customerId
      ? ReviewModel.findOne({ product: product._id, customer: customerId }).lean()
      : null,
    customerId ? hasCustomerPurchasedProduct(customerId, product._id) : false,
  ]);

  return {
    rating: product.rating,
    canReview: Boolean(customerId && purchased && !existingReview),
    hasPurchased: purchased,
    myReview: existingReview
      ? {
          id: existingReview._id.toHexString(),
          rating: existingReview.rating,
          title: existingReview.title,
          comment: existingReview.comment,
          status: existingReview.status,
          createdAt: existingReview.createdAt.toISOString(),
        }
      : null,
    items: items.map((r) => ({
      id: r._id.toHexString(),
      authorName: r.authorName,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function createProductReview(
  rawSlug: unknown,
  input: unknown,
  customer: { _id: Types.ObjectId; name: string },
  ipKey: string,
) {
  await enforce(
    { key: `review-customer:${customer._id.toHexString()}`, max: 10, windowMs: HOUR },
    { key: `review-ip:${ipKey}`, max: 20, windowMs: HOUR },
  );

  const parsedSlug = slug.safeParse(rawSlug);
  const product = parsedSlug.success
    ? await ProductModel.findOne({ slug: parsedSlug.data, status: 'active' }, '_id').lean()
    : null;
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');

  if (!(await hasCustomerPurchasedProduct(customer._id, product._id))) {
    throw new AppError(403, 'PURCHASE_REQUIRED', 'Only customers who purchased this product can leave a review');
  }

  const data = validate(createReviewInput, input);
  const created = await unique(
    'REVIEW_EXISTS',
    'You have already reviewed this product',
    ReviewModel.create({
      product: product._id,
      customer: customer._id,
      authorName: customer.name.trim() || 'Verified buyer',
      rating: data.rating,
      title: data.title,
      comment: data.comment,
      status: 'pending',
    }),
  );

  return {
    id: created._id.toHexString(),
    rating: created.rating,
    title: created.title,
    comment: created.comment,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function listAdminReviews(query: unknown = {}) {
  const q = validate(adminListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    const escaped = q.search.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    filter.$or = [
      { authorName: { $regex: escaped, $options: 'i' } },
      { title: { $regex: escaped, $options: 'i' } },
      { comment: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [items, total] = await Promise.all([
    ReviewModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    ReviewModel.countDocuments(filter),
  ]);

  const productIds = [...new Set(items.map((r) => r.product))];
  const products =
    productIds.length > 0
      ? await ProductModel.find({ _id: { $in: productIds } }, 'name slug').lean()
      : [];
  const productMap = new Map(products.map((p) => [p._id.toHexString(), { name: p.name, slug: p.slug }]));

  return {
    items: items.map((r) => {
      const prod = productMap.get(r.product.toHexString());
      return {
        id: r._id.toHexString(),
        productId: r.product.toHexString(),
        productName: prod?.name ?? 'Unknown product',
        productSlug: prod?.slug ?? '',
        authorName: r.authorName,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      };
    }),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function moderateAdminReview(id: string, status: 'approved' | 'rejected') {
  const reviewId = validate(objectId, id);
  const updated = await ReviewModel.findByIdAndUpdate(
    reviewId,
    { $set: { status } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'The review does not exist');
  await recalculateProductRating(updated.product);
  return { id: updated._id.toHexString(), status: updated.status };
}

export async function deleteAdminReview(id: string): Promise<void> {
  const reviewId = validate(objectId, id);
  const deleted = await ReviewModel.findByIdAndDelete(reviewId).lean();
  if (!deleted) throw new AppError(404, 'NOT_FOUND', 'The review does not exist');
  await recalculateProductRating(deleted.product);
}
