import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { objectId, slug } from '../catalogue/fields.js';
import { ProductModel } from '../catalogue/product.model.js';
import { approvedStoreMatch } from '../catalogue/store-visibility.js';
import { CustomerModel } from '../customers/customer.model.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { enforce, HOUR } from '../rate-limit/rate-limit.js';
import { multilineText, text } from '../../validation/text.js';
import { noNote, type Note } from '../audit/audit.js';
import { hasCustomerPurchasedProduct } from './purchase-check.js';
import { REVIEW_STATUSES, ReviewModel } from './review.model.js';

onCustomerDeletion(async ({ _id }, session) => {
  await ReviewModel.updateMany(
    { customer: _id },
    { $set: { customer: null, authorName: 'Former customer' } },
    { session },
  );
});

function isTransientConflict(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const labels = (err as { errorLabels?: string[] }).errorLabels;
  if (Array.isArray(labels) && labels.includes('TransientTransactionError')) return true;
  return 'code' in err && (err as { code?: number }).code === 112;
}

async function runWithRetry<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await mongoose.connection.transaction(work);
    } catch (err) {
      if (!isTransientConflict(err) || attempt >= 6) throw err;
    }
  }
}

async function recomputeRatingInSession(productId: Types.ObjectId, session: ClientSession): Promise<void> {
  const [agg] = await ReviewModel.aggregate<{ count: number; avg: number }>([
    { $match: { product: productId, status: 'approved' } },
    { $group: { _id: null, count: { $sum: 1 }, avg: { $avg: '$rating' } } },
  ]).session(session);

  await ProductModel.updateOne(
    { _id: productId },
    {
      $set: {
        'rating.count': agg?.count ?? 0,
        'rating.average': agg ? Math.round(agg.avg * 10) / 10 : 0,
      },
    },
    { session },
  );
}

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
  rating: z.coerce.number().int().min(1).max(5).optional(),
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
  const storeMatch = parsedSlug.success ? await approvedStoreMatch() : null;
  const product =
    parsedSlug.success && storeMatch
      ? await ProductModel.findOne({ slug: parsedSlug.data, status: 'active', ...storeMatch }, '_id rating').lean()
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
  const storeMatch = parsedSlug.success ? await approvedStoreMatch() : null;
  const product =
    parsedSlug.success && storeMatch
      ? await ProductModel.findOne({ slug: parsedSlug.data, status: 'active', ...storeMatch }, '_id').lean()
      : null;
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The product does not exist');

  if (!(await hasCustomerPurchasedProduct(customer._id, product._id))) {
    throw new AppError(403, 'PURCHASE_REQUIRED', 'Only customers who purchased this product can leave a review');
  }

  const data = validate(createReviewInput, input);

  // Check inside transaction that the customer was not deleted meanwhile.
  return runWithRetry(async (session) => {
    // A write, so that a deletion at the same moment conflicts with it.
    const active = await CustomerModel.updateOne({ _id: customer._id, blocked: false }, { $inc: { revision: 1 } }, { session });
    if (active.matchedCount === 0) {
      throw new AppError(401, 'SIGNED_OUT', 'Please sign in');
    }
    const [created] = await unique(
      'REVIEW_EXISTS',
      'You have already reviewed this product',
      ReviewModel.create(
        [
          {
            product: product._id,
            customer: customer._id,
            authorName: customer.name.trim() || 'Verified buyer',
            rating: data.rating,
            title: data.title,
            comment: data.comment,
            status: 'pending',
          },
        ],
        { session },
      ),
    );
    if (!created) throw new Error('Review was not created');
    return {
      id: created._id.toHexString(),
      rating: created.rating,
      title: created.title,
      comment: created.comment,
      status: created.status,
      createdAt: created.createdAt.toISOString(),
    };
  });
}

export async function listAdminReviews(query: unknown = {}) {
  const q = validate(adminListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.rating) filter.rating = q.rating;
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

export async function moderateAdminReview(id: string, status: 'approved' | 'rejected', note: Note = noNote) {
  const reviewId = validate(objectId, id);
  return runWithRetry(async (session) => {
    const updated = await ReviewModel.findByIdAndUpdate(
      reviewId,
      { $set: { status } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new AppError(404, 'NOT_FOUND', 'The review does not exist');
    await recomputeRatingInSession(updated.product, session);
    await note(session, status === 'approved' ? 'review.approve' : 'review.reject', reviewId);
    return { id: updated._id.toHexString(), status: updated.status };
  });
}

export async function deleteAdminReview(id: string, note: Note = noNote): Promise<void> {
  const reviewId = validate(objectId, id);
  await runWithRetry(async (session) => {
    const deleted = await ReviewModel.findByIdAndDelete(reviewId, { session }).lean();
    if (!deleted) throw new AppError(404, 'NOT_FOUND', 'The review does not exist');
    await recomputeRatingInSession(deleted.product, session);
    await note(session, 'review.delete', reviewId);
  });
}
