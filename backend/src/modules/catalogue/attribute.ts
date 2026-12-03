import { model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { objectId, requiredText, text } from './fields.js';

export interface Attribute {
  _id: Types.ObjectId;
  name: string;
  values: string[];
  revision: number;
}

const schema = new Schema<Attribute>(
  {
    name: { type: String, required: true },
    values: { type: [String], required: true },
    revision: { type: Number, required: true, default: 0 },
  },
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

const attributeUpdateInput = attributeInput.extend({
  revision: z.number().int().min(0).optional(),
});

const listQuery = z.object({
  search: text(100).optional(),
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

export async function listAdminAttributes(query: unknown = {}) {
  const q = validate(listQuery, query);
  const filter = q.search
    ? { name: { $regex: q.search.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), $options: 'i' } }
    : {};
  const items = await AttributeModel.find(filter).sort({ name: 1, _id: 1 }).lean();
  return {
    items: items.map((item) => ({
      id: item._id.toHexString(),
      name: item.name,
      values: item.values,
      revision: item.revision,
    })),
  };
}

export async function updateAttribute(
  id: string,
  input: unknown,
  options: { requireRevision?: boolean } = {},
) {
  const attributeId = validate(objectId, id);
  const data = validate(attributeUpdateInput, input);
  if (options.requireRevision && data.revision === undefined) {
    throw new AppError(400, 'VALIDATION_FAILED', 'The request is not valid', [
      { path: 'revision', message: 'Required' },
    ]);
  }
  const filter =
    data.revision === undefined ? { _id: attributeId } : { _id: attributeId, revision: data.revision };
  const updated = await unique(
    'ATTRIBUTE_TAKEN',
    'An attribute with this name already exists',
    AttributeModel.findOneAndUpdate(
      filter,
      { $set: { name: data.name, values: data.values }, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean(),
  );
  if (!updated) {
    if (data.revision !== undefined && (await AttributeModel.exists({ _id: attributeId }))) {
      throw new AppError(409, 'CONFLICT', 'This attribute was changed by someone else. Reload and try again.');
    }
    throw new AppError(404, 'NOT_FOUND', 'The attribute does not exist');
  }
  return {
    id: updated._id.toHexString(),
    name: updated.name,
    values: updated.values,
    revision: updated.revision,
  };
}

export async function deleteAttribute(id: string): Promise<void> {
  const attributeId = validate(objectId, id);
  const deleted = await AttributeModel.findByIdAndDelete(attributeId).lean();
  if (!deleted) throw new AppError(404, 'NOT_FOUND', 'The attribute does not exist');
}
