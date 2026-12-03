import { model, Schema, type Types } from 'mongoose';

export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface Review {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  customer: Types.ObjectId | null;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  status: ReviewStatus;
  createdAt: Date;
}

const schema = new Schema<Review>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    authorName: { type: String, required: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: 'must be a whole number from 1 to 5' },
    },
    title: { type: String, default: '' },
    comment: { type: String, required: true },
    status: { type: String, enum: REVIEW_STATUSES, required: true, default: 'pending' },
  },
  { timestamps: true },
);

schema.index(
  { product: 1, customer: 1 },
  { unique: true, partialFilterExpression: { customer: { $type: 'objectId' } } },
);
schema.index({ product: 1, status: 1, createdAt: -1 });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ status: 1, createdAt: -1, _id: -1 });

export const ReviewModel = model('Review', schema);
