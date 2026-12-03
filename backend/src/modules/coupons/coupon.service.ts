import { scrypt } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { text } from '../../validation/text.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { countHit, HOUR, takeBackHit } from '../rate-limit/rate-limit.js';
import { AUDIENCES, type Coupon, CouponModel, CouponUseModel, KINDS, WelcomeMemoryModel } from './coupon.model.js';

/** Upper case, so codes are the same however they are typed. */
export const couponCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,29}$/, 'is not a coupon code');

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const couponFields = z.object({
  code: couponCode,
  description: text(160).default(''),
  kind: z.enum(KINDS),
  value: z.number().int().min(1).max(1_000_000_000),
  minOrder: z.number().int().min(0).max(1_000_000_000).default(0),
  maxUses: z.number().int().min(1).max(1_000_000_000).nullable().default(null),
  startsAt: instant,
  endsAt: instant.nullable().default(null),
  active: z.boolean().default(true),
  audience: z.enum(AUDIENCES).default('regular'),
  listed: z.boolean().default(false),
});

const possible = <T extends z.ZodType<{ kind: Coupon['kind']; value: number; startsAt: Date; endsAt: Date | null }>>(schema: T) =>
  schema
    .refine((c) => c.kind === 'fixed' || c.value <= 10_000, { path: ['value'], message: 'must not exceed 100 percent' })
    .refine((c) => c.endsAt === null || c.endsAt > c.startsAt, { path: ['endsAt'], message: 'must be after the start' });

const couponInput = possible(couponFields);
/** Orders and customers' first uses hold the code and the audience, so these stay as they were made. */
export const couponChange = possible(
  z.object({
    description: text(160), kind: z.enum(KINDS), value: couponFields.shape.value, minOrder: z.number().int().min(0).max(1_000_000_000),
    maxUses: z.number().int().min(1).max(1_000_000_000).nullable(), startsAt: instant, endsAt: instant.nullable(),
    active: z.boolean(), listed: z.boolean(), revision: z.number().int().min(0),
  }),
);

export async function createCoupon(input: unknown, session: ClientSession | null = null): Promise<Coupon> {
  const data = validate(couponInput, input);
  const creating = CouponModel.create([data], session ? { session } : {});
  const [created] = await unique('COUPON_TAKEN', 'Another coupon already uses this code', creating);
  if (!created) throw new Error('not created');
  return created.toObject();
}

/** What customers read when a coupon gives nothing. */
export const PROBLEMS = {
  INVALID: 'This code is not valid',
  EXPIRED: 'This code has expired',
  USED_UP: 'This code has been used up',
  MINIMUM: 'The order is too small for this code',
  SIGN_IN: 'Sign in to use this code',
  WELCOME_USED: 'You have already used this code',
  LIMITED: 'Too many attempts. Please try again later',
} as const;
export type CouponProblem = keyof typeof PROBLEMS;

export interface Buyer {
  _id: Types.ObjectId;
  phone: string;
}

export type CouponCheck = { coupon: Coupon; problem: null } | { coupon: Coupon | null; problem: CouponProblem };

interface CheckInput {
  code: string;
  subtotal: number;
  buyer: Buyer | null;
  session?: ClientSession;
  now?: Date;
  /** What the customer's own unpaid orders reserve is still theirs. Not when a use is taken. */
  ownReserved?: boolean;
}

/** Slow, because phone numbers can be guessed. The coupon is the salt. */
function memoryId(coupon: Types.ObjectId, phone: string): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(phone, `welcome:${coupon.toHexString()}`, 32, { N: 2 ** 14, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(`${coupon.toHexString()}:${key.toString('base64url')}`);
    });
  });
}

const welcomeKey = (coupon: Types.ObjectId, customer: Types.ObjectId) =>
  `${coupon.toHexString()}:${customer.toHexString()}`;

async function welcomeUsed(coupon: Coupon, buyer: Buyer, ownReserved: boolean, session: ClientSession | null): Promise<boolean> {
  const state = ownReserved ? { state: 'committed' as const } : {};
  if (await CouponUseModel.exists({ welcome: welcomeKey(coupon._id, buyer._id), ...state }).session(session)) return true;
  if (!(await WelcomeMemoryModel.exists({ coupon: coupon._id }).session(session))) return false;
  const memory = await memoryId(coupon._id, buyer.phone);
  return (await WelcomeMemoryModel.exists({ _id: memory }).session(session)) !== null;
}

/** Uses nothing up. */
export async function checkCoupon(input: CheckInput): Promise<CouponCheck> {
  const { code, subtotal, buyer, session, now = new Date(), ownReserved = true } = input;
  const db = session ?? null;
  const coupon = await CouponModel.findOne({ code }).session(db).lean();
  // Coupons that are not public yet look like codes that do not exist.
  if (!coupon?.active || coupon.startsAt > now) return { coupon: null, problem: 'INVALID' };
  if (coupon.endsAt && coupon.endsAt <= now) return { coupon, problem: 'EXPIRED' };
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) {
    const own = buyer && ownReserved ? { customer: buyer._id, coupon: coupon._id, state: 'reserved' as const } : null;
    const reserved = own ? await CouponUseModel.countDocuments(own).session(db) : 0;
    if (coupon.uses - reserved >= coupon.maxUses) return { coupon, problem: 'USED_UP' };
  }
  if (coupon.audience === 'welcome') {
    if (!buyer) return { coupon, problem: 'SIGN_IN' };
    if (await welcomeUsed(coupon, buyer, ownReserved, db)) return { coupon, problem: 'WELCOME_USED' };
  }
  if (subtotal < coupon.minOrder) return { coupon, problem: 'MINIMUM' };
  return { coupon, problem: null };
}

/** For codes that come from outside. Counted before the check, and only unknown codes stay counted. */
export async function tryCoupon(input: CheckInput, guesser: string): Promise<CouponCheck> {
  const key = `coupon-guess:${guesser}`;
  if (!(await countHit({ key, max: 20, windowMs: HOUR }))) return { coupon: null, problem: 'LIMITED' };
  const check = await checkCoupon(input);
  if (check.coupon) await takeBackHit(key);
  return check;
}

const refuse = (problem: CouponProblem) => new AppError(409, `COUPON_${problem}`, PROBLEMS[problem]);

interface Reservation {
  order: Types.ObjectId;
  code: string;
  subtotal: number;
  buyer: Buyer;
  now?: Date;
}

/**
 * Takes one use for an order, inside the transaction that creates it. Throws when the coupon gives nothing:
 * what the customer's replaced orders reserved must be released before.
 * Asking again for the same order changes nothing.
 */
export async function reserveCoupon(session: ClientSession, reservation: Reservation): Promise<Coupon> {
  const { order, code, subtotal, buyer, now = new Date() } = reservation;
  const before = await CouponUseModel.findById(order).session(session).lean();
  if (before) {
    const coupon = await CouponModel.findById(before.coupon).session(session).lean();
    if (coupon?.code !== code) throw new AppError(409, 'COUPON_CHANGED', 'This order already uses another code');
    return coupon;
  }
  const check = await checkCoupon({ code, subtotal, buyer, session, now, ownReserved: false });
  if (check.problem !== null) throw refuse(check.problem);
  const { coupon } = check;
  const taken = await CouponModel.updateOne(
    { _id: coupon._id, active: true, $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] },
    { $inc: { uses: 1 } },
    { session },
  );
  if (taken.modifiedCount !== 1) throw refuse('USED_UP');
  const welcome = coupon.audience === 'welcome' ? { welcome: welcomeKey(coupon._id, buyer._id) } : {};
  await CouponUseModel.create(
    [{ _id: order, coupon: coupon._id, state: 'reserved', customer: buyer._id, ...welcome }],
    { session },
  );
  return coupon;
}

/** The order was paid. Safe to repeat. False when there is no reservation any more. */
export async function commitCoupon(session: ClientSession, order: Types.ObjectId): Promise<boolean> {
  const result = await CouponUseModel.updateOne(
    { _id: order },
    { $set: { state: 'committed' }, $unset: { memory: 1 } },
    { session },
  );
  return result.matchedCount === 1;
}

/** Other orders of this customer that reserve a use this order needs, and whether one used up its welcome. */
export async function otherUses(session: ClientSession, order: Types.ObjectId, code: string, customer: Types.ObjectId) {
  const coupon = await CouponModel.findOne({ code }).session(session).lean();
  const others = { _id: { $ne: order }, customer, coupon: coupon?._id ?? order };
  const reserved = await CouponUseModel.find({ ...others, state: 'reserved' }).session(session).lean();
  const used = await CouponUseModel.exists({ ...others, state: 'committed', welcome: { $exists: true } }).session(session);
  const scarce = coupon && (coupon.audience === 'welcome' || (coupon.maxUses !== null && coupon.uses >= coupon.maxUses));
  return { reservedBy: scarce ? reserved.map((u) => u._id) : [], welcomeUsed: used !== null };
}

/** The order was paid with this discount after its reservation ended: counted, even if the coupon ended or is used up. */
export async function recordUse(session: ClientSession, order: Types.ObjectId, code: string, customer: Types.ObjectId): Promise<void> {
  const coupon = await CouponModel.findOneAndUpdate({ code }, { $inc: { uses: 1 } }, { session, returnDocument: 'after' }).lean();
  if (!coupon) return;
  const welcome = coupon.audience === 'welcome' ? { welcome: welcomeKey(coupon._id, customer) } : {};
  await CouponUseModel.create([{ _id: order, coupon: coupon._id, state: 'committed', customer, ...welcome }], { session });
}

/** The order will not be paid. A committed use stays. Safe to repeat. False when nothing was released. */
export async function releaseCoupon(session: ClientSession, order: Types.ObjectId): Promise<boolean> {
  const use = await CouponUseModel.findOneAndDelete({ _id: order, state: 'reserved' }, { session }).lean();
  if (!use) return false;
  await CouponModel.updateOne({ _id: use.coupon, uses: { $gt: 0 } }, { $inc: { uses: -1 } }, { session });
  if (use.memory) await WelcomeMemoryModel.deleteOne({ _id: use.memory }, { session });
  return true;
}

onCustomerDeletion(async ({ _id, phone }, session) => {
  const uses = await CouponUseModel.find({ customer: _id }).session(session).lean();
  for (const use of uses) {
    const memory = use.welcome ? await memoryId(use.coupon, phone) : null;
    if (memory) await WelcomeMemoryModel.updateOne({ _id: memory }, { coupon: use.coupon }, { upsert: true, session });
    await CouponUseModel.updateOne(
      { _id: use._id },
      { $unset: { customer: 1, welcome: 1 }, ...(memory && use.state === 'reserved' ? { $set: { memory } } : {}) },
      { session },
    );
  }
});

/** Only coupons meant to be seen, and only while they work. */
export async function publicCoupons(now = new Date()) {
  const coupons = await CouponModel.find({
    listed: true,
    active: true,
    startsAt: { $lte: now },
    $and: [
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      { $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] },
    ],
  })
    .sort({ code: 1 })
    .limit(50)
    .lean();
  return coupons.map(({ code, description, kind, value, minOrder, endsAt, audience }) => ({
    code, description, kind, value, minOrder, endsAt: endsAt?.toISOString() ?? null, audience,
  }));
}
