import { type ClientSession, model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';
import { requiredText, text } from '../../validation/text.js';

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
