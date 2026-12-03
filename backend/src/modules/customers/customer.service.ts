import mongoose, { type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { requiredText } from '../../validation/text.js';
import { endAllSessions } from '../auth/session.js';
import { AddressModel } from './address.js';
import { type Customer, CustomerModel, GENDERS } from './customer.model.js';
import { forgetOtps } from './otp.js';
import { PhotoModel } from './photo.js';

const profileInput = z.object({
  name: requiredText(80),
  email: z.union([z.literal(''), z.email().max(254)]).default('').transform((email) => email.toLowerCase()),
  age: z.number().int().min(13).max(120).nullable().default(null),
  gender: z.enum(GENDERS).nullable().default(null),
});

/** The phone is read only: it is not part of the input. */
export async function updateProfile(id: Types.ObjectId, input: unknown) {
  const data = validate(profileInput, input);
  const customer = await CustomerModel.findByIdAndUpdate(id, data, { returnDocument: 'after' }).lean();
  if (!customer) throw new AppError(401, 'SIGNED_OUT', 'Please sign in');
  return publicCustomer(customer);
}

export const publicCustomer = (c: Customer) => ({
  phone: c.phone, name: c.name, email: c.email, age: c.age, gender: c.gender, hasPhoto: c.hasPhoto,
});

/** Finds or creates the customer of a phone number that was just proved. */
export async function customerForPhone(phone: string): Promise<Customer> {
  const customer = await CustomerModel.findOneAndUpdate(
    { phone },
    { $setOnInsert: { phone } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  if (customer.blocked) {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account is blocked. Please contact us');
  }
  return customer;
}

export async function setBlocked(id: string, blocked: boolean): Promise<void> {
  const customer = /^[0-9a-f]{24}$/.test(id) ? await CustomerModel.findByIdAndUpdate(id, { blocked }).lean() : null;
  if (!customer) throw new AppError(404, 'NOT_FOUND', 'The customer does not exist');
  if (blocked) await endAllSessions('customer', customer._id);
}

type DeletionStep = (customer: Pick<Customer, '_id' | 'phone'>, session: ClientSession) => Promise<void>;
const deletionSteps: DeletionStep[] = [];

/** Other modules remove or anonymise what they hold. Orders (S07) keep legally needed records without personal data. */
export function onCustomerDeletion(step: DeletionStep): () => void {
  deletionSteps.push(step);
  return () => void deletionSteps.splice(deletionSteps.indexOf(step), 1);
}

export async function deleteCustomer({ _id, phone }: Pick<Customer, '_id' | 'phone'>): Promise<void> {
  await mongoose.connection.transaction(async (session) => {
    // First, so that a concurrent address change conflicts with it.
    await CustomerModel.deleteOne({ _id }, { session });
    for (const step of deletionSteps) await step({ _id, phone }, session);
    await AddressModel.deleteMany({ customer: _id }, { session });
    await PhotoModel.deleteOne({ _id }, { session });
    await endAllSessions('customer', _id, session);
  });
  await forgetOtps(phone);
}
