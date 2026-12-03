import { model, Schema, type Types } from 'mongoose';

export const KINDS = ['percentage', 'fixed'] as const;
export const AUDIENCES = ['regular', 'welcome'] as const;

export interface Coupon {
  _id: Types.ObjectId;
  /** Upper case. */
  code: string;
  description: string;
  kind: (typeof KINDS)[number];
  /** Hundredths of a percent, or paise. */
  value: number;
  /** In paise, compared with the subtotal. */
  minOrder: number;
  maxUses: number | null;
  startsAt: Date;
  endsAt: Date | null;
  active: boolean;
  /** "welcome" works once per customer. */
  audience: (typeof AUDIENCES)[number];
  /** Shown in the public list. */
  listed: boolean;
  /** Reserved and committed uses together. */
  uses: number;
  revision?: number;
}

const whole = { validator: Number.isInteger, message: 'must be a whole number' };

const schema = new Schema<Coupon>(
  {
    code: { type: String, required: true },
    description: { type: String, default: '' },
    kind: { type: String, enum: KINDS, required: true },
    value: { type: Number, required: true, min: 1, validate: whole },
    minOrder: { type: Number, required: true, min: 0, validate: whole },
    maxUses: { type: Number, default: null, min: 1 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, required: true },
    audience: { type: String, enum: AUDIENCES, required: true },
    listed: { type: Boolean, required: true },
    uses: { type: Number, required: true, default: 0, min: 0 },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ code: 1 }, { unique: true });
schema.index({ listed: 1, active: 1 });

export const CouponModel = model('Coupon', schema);

/** One order's use of one coupon. */
export interface CouponUse {
  /** The order: it can use one coupon. */
  _id: Types.ObjectId;
  coupon: Types.ObjectId;
  state: 'reserved' | 'committed';
  /** Removed when the customer deletes the account. */
  customer?: Types.ObjectId;
  /** Coupon and customer of a welcome coupon, so that the database refuses a second use. */
  welcome?: string;
  /** What replaced the customer, removed again if the use is released. */
  memory?: string;
}

const useSchema = new Schema<CouponUse>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    coupon: { type: Schema.Types.ObjectId, required: true },
    state: { type: String, enum: ['reserved', 'committed'], required: true },
    customer: Schema.Types.ObjectId,
    welcome: String,
    memory: String,
  },
  { timestamps: true },
);
useSchema.index({ welcome: 1 }, { unique: true, partialFilterExpression: { welcome: { $exists: true } } });
useSchema.index({ customer: 1 });

export const CouponUseModel = model('CouponUse', useSchema);

/**
 * Remembers, after an account was deleted, that its phone had used one welcome coupon. Holds only a slow hash that is
 * different for every coupon: no customer, order or date, and nothing that links two coupons.
 */
export interface WelcomeMemory {
  _id: string;
  coupon: Types.ObjectId;
}

const memorySchema = new Schema<WelcomeMemory>({
  _id: { type: String, required: true },
  coupon: { type: Schema.Types.ObjectId, required: true, index: true },
});

export const WelcomeMemoryModel = model('WelcomeMemory', memorySchema);
