import mongoose, { type ClientSession, model, Schema, Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { requiredText, text } from '../../validation/text.js';
import { audit } from '../audit/audit.js';

const methodInput = z.object({
  name: requiredText(60),
  /** In paise, for every item. */
  cost: z.number().int().min(0).max(100_000_000),
  time: text(60).default(''),
  description: text(200).default(''),
  active: z.boolean().default(true),
  position: z.number().int().min(0).max(10_000).default(0),
});

export interface ShippingMethod extends z.infer<typeof methodInput> {
  _id: Types.ObjectId;
  revision?: number;
}

const string = { type: String, default: '' };

const schema = new Schema<ShippingMethod>(
  {
    name: { type: String, required: true },
    cost: { type: Number, required: true, min: 0 },
    time: string,
    description: string,
    active: { type: Boolean, required: true },
    position: { type: Number, required: true },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ active: 1, position: 1 });

export const ShippingMethodModel = model('ShippingMethod', schema);

export async function createShippingMethod(input: unknown): Promise<ShippingMethod> {
  return (await ShippingMethodModel.create(validate(methodInput, input))).toObject();
}

export async function activeMethods() {
  const methods = await ShippingMethodModel.find({ active: true }).sort({ position: 1, _id: 1 }).limit(50).lean();
  return methods.map(({ _id, name, cost, time, description }) => ({ id: _id.toHexString(), name, cost, time, description }));
}

export const activeMethod = (id: string, session: ClientSession | null) =>
  ShippingMethodModel.findOne({ _id: id, active: true }).session(session).lean();

// --- For administrators ---

/** What customers can be offered at once. */
const MAX_METHODS = 50;
const order = { position: 1, _id: 1 } as const;
const view = (m: ShippingMethod) => ({
  id: m._id.toHexString(), name: m.name, cost: m.cost, time: m.time, description: m.description, active: m.active, revision: m.revision ?? 0,
});
const gone = () => new AppError(404, 'NOT_FOUND', 'The shipping method does not exist');
const conflict = () => new AppError(409, 'CONFLICT', 'The shipping method was changed by someone else. Reload and try again.');
const idOf = (id: string) => {
  if (!/^[0-9a-f]{24}$/.test(id)) throw gone();
  return new Types.ObjectId(id);
};
const seen = (id: Types.ObjectId, revision: number) => ({ _id: id, revision: revision === 0 ? { $in: [null, 0] } : revision });
const fields = z.object({
  name: requiredText(60), cost: methodInput.shape.cost, time: text(60), description: text(200), active: z.boolean(),
});

export async function shippingMethods() {
  return { items: (await ShippingMethodModel.find().sort(order).limit(200).lean()).map(view) };
}

export async function addShippingMethod(input: unknown, admin: Types.ObjectId) {
  const data = validate(fields, input);
  return mongoose.connection.transaction(async (session) => {
    const last = await ShippingMethodModel.find().sort({ position: -1 }).session(session).lean();
    if (last.length >= MAX_METHODS) throw new AppError(409, 'TOO_MANY', `There can be ${MAX_METHODS} shipping methods`);
    const [made] = await ShippingMethodModel.create([{ ...data, position: (last[0]?.position ?? -1) + 1 }], { session });
    if (!made) throw new Error('not created');
    await audit(session, admin, 'shipping.create', made._id.toHexString(), { cost: data.cost, active: data.active });
    return view(made.toObject());
  });
}

export async function changeShippingMethod(id: string, input: unknown, admin: Types.ObjectId) {
  const _id = idOf(id);
  const { revision, ...data } = validate(fields.extend({ revision: z.number().int().min(0) }), input);
  return mongoose.connection.transaction(async (session) => {
    const after = await ShippingMethodModel.findOneAndUpdate(
      seen(_id, revision), { $set: data, $inc: { revision: 1 } }, { session, returnDocument: 'after' },
    ).lean();
    if (!after) throw (await ShippingMethodModel.exists({ _id }).session(session)) ? conflict() : gone();
    await audit(session, admin, 'shipping.change', id, { cost: data.cost, active: data.active });
    return view(after);
  });
}

/** Orders keep the name and cost they were placed with. */
export async function deleteShippingMethod(id: string, query: unknown, admin: Types.ObjectId): Promise<void> {
  const _id = idOf(id);
  const { revision } = validate(z.object({ revision: z.coerce.number().int().min(0) }), query);
  await mongoose.connection.transaction(async (session) => {
    const removed = await ShippingMethodModel.deleteOne(seen(_id, revision), { session });
    if (removed.deletedCount !== 1) throw (await ShippingMethodModel.exists({ _id }).session(session)) ? conflict() : gone();
    await audit(session, admin, 'shipping.delete', id);
  });
}

/** All of them, in the new order. */
export async function orderShippingMethods(input: unknown, admin: Types.ObjectId) {
  const { ids } = validate(z.object({ ids: z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(200) }), input);
  await mongoose.connection.transaction(async (session) => {
    const known = await ShippingMethodModel.find({}, '_id').session(session).lean();
    const given = new Set(ids);
    if (given.size !== ids.length || known.length !== ids.length || !known.every((m) => given.has(m._id.toHexString()))) throw conflict();
    for (const [position, id] of ids.entries()) await ShippingMethodModel.updateOne({ _id: id }, { position }, { session });
    await audit(session, admin, 'shipping.order', null);
  });
  return shippingMethods();
}
