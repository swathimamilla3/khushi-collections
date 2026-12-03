import { model, Schema, type Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { CustomerModel } from './customer.model.js';

export const MAX_PHOTO_BYTES = 512 * 1024;

interface Photo {
  _id: Types.ObjectId;
  type: string;
  data: Buffer;
}

/** Private to the customer, so it is kept in the database and not in public image storage. */
const schema = new Schema<Photo>({
  _id: { type: Schema.Types.ObjectId, required: true },
  type: { type: String, required: true },
  data: { type: Buffer, required: true },
});

export const PhotoModel = model('CustomerPhoto', schema);

/** Decided by the content: what the sender calls the file does not matter. */
export function imageType(data: Buffer): string | null {
  if (data.length < 24) return null;
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function savePhoto(customer: Types.ObjectId, body: unknown): Promise<void> {
  const data = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  const type = imageType(data);
  if (!type) throw new AppError(400, 'INVALID_PHOTO', 'Choose a JPEG, PNG or WebP picture');
  await PhotoModel.replaceOne({ _id: customer }, { type, data }, { upsert: true });
  const updated = await CustomerModel.updateOne({ _id: customer }, { hasPhoto: true });
  // The account was deleted meanwhile.
  if (updated.matchedCount === 0) await PhotoModel.deleteOne({ _id: customer });
}

export async function removePhoto(customer: Types.ObjectId): Promise<void> {
  await PhotoModel.deleteOne({ _id: customer });
  await CustomerModel.updateOne({ _id: customer }, { hasPhoto: false });
}

export async function readPhoto(customer: Types.ObjectId) {
  const photo = await PhotoModel.findById(customer);
  if (!photo) throw new AppError(404, 'NOT_FOUND', 'There is no photo');
  return { type: photo.type, data: photo.data };
}
