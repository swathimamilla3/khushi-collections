import mongoose, { type QueryFilter, Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { audit } from '../audit/audit.js';
import { between, choice, escapeRegex, listInput, PAGE_SIZE, pageCount } from '../operations/query.js';
import { type Coupon, CouponModel } from './coupon.model.js';
import { couponChange, createCoupon } from './coupon.service.js';

const STATES = ['working', 'disabled', 'scheduled', 'expired', 'used-up'] as const;

function stateOf(c: Coupon, now: Date): (typeof STATES)[number] {
  if (!c.active) return 'disabled';
  if (c.endsAt && c.endsAt <= now) return 'expired';
  if (c.startsAt > now) return 'scheduled';
  return c.maxUses !== null && c.uses >= c.maxUses ? 'used-up' : 'working';
}

/** The same rules for the database. */
function inState(state: (typeof STATES)[number], now: Date): QueryFilter<Coupon> {
  const current = { active: true, startsAt: { $lte: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] };
  switch (state) {
    case 'disabled': return { active: false };
    case 'expired': return { active: true, endsAt: { $lte: now } };
    case 'scheduled': return { active: true, startsAt: { $gt: now }, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] };
    case 'used-up': return { ...current, maxUses: { $ne: null }, $expr: { $gte: ['$uses', '$maxUses'] } };
    case 'working': return { ...current, $and: [{ $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] }] };
  }
}

const view = (c: Coupon, now = new Date()) => ({
  id: c._id.toHexString(), code: c.code, description: c.description, kind: c.kind, value: c.value, minOrder: c.minOrder, maxUses: c.maxUses,
  startsAt: c.startsAt.toISOString(), endsAt: c.endsAt?.toISOString() ?? null, active: c.active, audience: c.audience, listed: c.listed,
  uses: c.uses, revision: c.revision ?? 0, state: stateOf(c, now),
});

const query = listInput.extend({ state: choice(STATES) });

/** Newest start first. The dates are those of the start. */
export async function coupons(input: unknown) {
  const { q, state, page, ...days } = validate(query, input);
  const now = new Date();
  const startsAt = between(days);
  const filter: QueryFilter<Coupon> = {
    $and: [
      ...(q ? [{ code: new RegExp(`^${escapeRegex(q.toUpperCase())}`) }] : []),
      ...(startsAt ? [{ startsAt }] : []),
      ...(state ? [inState(state, now)] : []),
      {},
    ],
  };
  const [total, items] = await Promise.all([
    CouponModel.countDocuments(filter),
    CouponModel.find(filter).sort({ startsAt: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  return { items: items.map((c) => view(c, now)), total, page, pageCount: pageCount(total) };
}

const gone = () => new AppError(404, 'NOT_FOUND', 'The coupon does not exist');
const conflict = () => new AppError(409, 'CONFLICT', 'The coupon was changed by someone else. Reload and try again.');
const idOf = (id: string) => {
  if (!/^[0-9a-f]{24}$/.test(id)) throw gone();
  return new Types.ObjectId(id);
};
const seen = (_id: Types.ObjectId, revision: number) => ({ _id, revision: revision === 0 ? { $in: [null, 0] } : revision });
const details = ({ kind, value, active }: Coupon) => ({ kind, value, active });

export async function addCoupon(input: unknown, admin: Types.ObjectId) {
  return mongoose.connection.transaction(async (session) => {
    const made = await createCoupon(input, session);
    await audit(session, admin, 'coupon.create', made._id.toHexString(), details(made));
    return view(made);
  });
}

export async function getCoupon(id: string) {
  const coupon = await CouponModel.findById(idOf(id)).lean();
  if (!coupon) throw gone();
  return view(coupon);
}

/** Uses are counted by orders meanwhile and are not touched. */
export async function changeCoupon(id: string, input: unknown, admin: Types.ObjectId) {
  const _id = idOf(id);
  const { revision, ...data } = validate(couponChange, input);
  return mongoose.connection.transaction(async (session) => {
    const after = await CouponModel.findOneAndUpdate(
      seen(_id, revision), { $set: data, $inc: { revision: 1 } }, { session, returnDocument: 'after' },
    ).lean();
    if (!after) throw (await CouponModel.exists({ _id }).session(session)) ? conflict() : gone();
    await audit(session, admin, 'coupon.change', id, details(after));
    return view(after);
  });
}

/** Only while no order uses it. An order taking a use at the same moment conflicts with this. */
export async function deleteCoupon(id: string, input: unknown, admin: Types.ObjectId): Promise<void> {
  const _id = idOf(id);
  const { revision } = validate(z.object({ revision: z.coerce.number().int().min(0) }), input);
  await mongoose.connection.transaction(async (session) => {
    const found = await CouponModel.findOneAndDelete({ ...seen(_id, revision), uses: 0 }, { session }).lean();
    if (!found) {
      const now = await CouponModel.findById(_id).session(session).lean();
      if (!now) throw gone();
      if (now.uses > 0) throw new AppError(409, 'COUPON_USED', 'Orders use this coupon. Disable it instead.');
      throw conflict();
    }
    await audit(session, admin, 'coupon.delete', id, details(found));
  });
}
