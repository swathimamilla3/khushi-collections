import mongoose, { type ClientSession, model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { multilineText, requiredText, text } from '../../validation/text.js';
import { phoneNumber } from '../phone/phone.js';
import { CustomerModel } from './customer.model.js';

/** Also listed in the website's address form. */
export const STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;

const MAX_ADDRESSES = 20;

const addressInput = z.object({
  recipient: requiredText(80),
  phone: phoneNumber,
  address: multilineText(300).refine((value) => value.length > 0, 'is required'),
  city: requiredText(80),
  state: z.enum(STATES),
  pin: z.string().trim().regex(/^[1-9][0-9]{5}$/, 'must be a 6-digit PIN code'),
  label: text(30).default(''),
  isDefault: z.boolean().default(false),
});

interface Address extends z.infer<typeof addressInput> {
  _id: Types.ObjectId;
  customer: Types.ObjectId;
}

const string = { type: String, required: true };

const schema = new Schema<Address>(
  {
    customer: { type: Schema.Types.ObjectId, required: true },
    recipient: string,
    phone: string,
    address: string,
    city: string,
    state: string,
    pin: string,
    label: { type: String, default: '' },
    isDefault: { type: Boolean, required: true },
  },
  { timestamps: true },
);
schema.index({ customer: 1 }, { unique: true, partialFilterExpression: { isDefault: true }, name: 'one_default' });
schema.index({ customer: 1, createdAt: 1 });

export const AddressModel = model('Address', schema);

const toPublic = (a: Address) => ({
  id: a._id.toHexString(),
  recipient: a.recipient, phone: a.phone, address: a.address, city: a.city, state: a.state, pin: a.pin,
  label: a.label, isDefault: a.isDefault,
});

const missing = () => new AppError(404, 'ADDRESS_NOT_FOUND', 'The address does not exist');

const addressId = (id: unknown) => {
  if (typeof id !== 'string' || !/^[0-9a-f]{24}$/.test(id)) throw missing();
  return id;
};

/** Serialises the changes of one customer. Fails when the account no longer exists. */
function change<T>(customer: Types.ObjectId, work: (session: ClientSession) => Promise<T>): Promise<T> {
  return mongoose.connection.transaction(async (session) => {
    const own = await CustomerModel.updateOne({ _id: customer }, { $inc: { revision: 1 } }, { session });
    if (own.matchedCount === 0) throw new AppError(401, 'SIGNED_OUT', 'Please sign in');
    return work(session);
  });
}

export async function listAddresses(customer: Types.ObjectId) {
  const list = await AddressModel.find({ customer }).sort({ isDefault: -1, createdAt: 1, _id: 1 }).lean();
  return list.map(toPublic);
}

const clearDefault = (customer: Types.ObjectId, session: ClientSession) =>
  AddressModel.updateMany({ customer, isDefault: true }, { isDefault: false }, { session });

export async function addAddress(customer: Types.ObjectId, input: unknown) {
  const data = validate(addressInput, input);
  return change(customer, async (session) => {
    const count = await AddressModel.countDocuments({ customer }).session(session);
    if (count >= MAX_ADDRESSES) {
      throw new AppError(409, 'TOO_MANY_ADDRESSES', `You can keep up to ${MAX_ADDRESSES} addresses`);
    }
    const isDefault = data.isDefault || count === 0;
    if (isDefault) await clearDefault(customer, session);
    const [created] = await AddressModel.create([{ ...data, isDefault, customer }], { session });
    if (!created) throw new Error('Address was not created');
    return toPublic(created.toObject());
  });
}

export async function updateAddress(customer: Types.ObjectId, id: unknown, input: unknown) {
  const _id = addressId(id);
  const data = validate(addressInput, input);
  return change(customer, async (session) => {
    const address = await AddressModel.findOne({ _id, customer }).session(session);
    if (!address) throw missing();
    // There is always one default: it moves only by choosing another.
    const isDefault = data.isDefault || address.isDefault;
    if (isDefault && !address.isDefault) await clearDefault(customer, session);
    address.set({ ...data, isDefault });
    await address.save({ session });
    return toPublic(address.toObject());
  });
}

export async function removeAddress(customer: Types.ObjectId, id: unknown): Promise<void> {
  const _id = addressId(id);
  await change(customer, async (session) => {
    const address = await AddressModel.findOneAndDelete({ _id, customer }, { session }).lean();
    if (!address) throw missing();
    if (!address.isDefault) return;
    const next = await AddressModel.findOne({ customer }).sort({ createdAt: 1, _id: 1 }).session(session);
    if (next) await next.set({ isDefault: true }).save({ session });
  });
}
