import { model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { validate } from '../../http/errors.js';
import { requiredText } from './fields.js';

export interface Attribute {
  _id: Types.ObjectId;
  name: string;
  values: string[];
}

const schema = new Schema<Attribute>(
  { name: { type: String, required: true }, values: { type: [String], required: true } },
  { timestamps: true },
);
// Case-insensitive: "Colour" and "colour" are the same attribute.
schema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const AttributeModel = model('Attribute', schema);

const attributeInput = z.object({
  name: requiredText(60),
  values: z
    .array(requiredText(60))
    .max(200)
    .refine((v) => new Set(v.map((x) => x.toLowerCase())).size === v.length, 'must not repeat a value'),
});

export async function createAttribute(input: unknown): Promise<Attribute> {
  const data = validate(attributeInput, input);
  const created = await unique(
    'ATTRIBUTE_TAKEN',
    'An attribute with this name already exists',
    AttributeModel.create(data),
  );
  return created.toObject();
}
