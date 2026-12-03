import { model, Schema, type Types } from 'mongoose';
import { z } from 'zod';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { requiredText } from '../../validation/text.js';
import { hashPassword } from './password.js';

export interface Admin {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: 'super-admin' | 'staff';
  active: boolean;
  /** Written by every change of administrators, so concurrent changes conflict. */
  revision: number;
}

const schema = new Schema<Admin>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    // Never returned unless a query asks for it by name.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['super-admin', 'staff'], required: true },
    active: { type: Boolean, required: true, default: true },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ email: 1 }, { unique: true });

export const AdminModel = model('Admin', schema);

export const adminEmail = z.email().max(254).transform((email) => email.toLowerCase());
export const adminPassword = z.string().min(12, 'must have at least 12 characters').max(200);

const firstAdminInput = z.object({
  ADMIN_NAME: requiredText(80),
  ADMIN_EMAIL: adminEmail,
  ADMIN_PASSWORD: adminPassword,
});

/** Only creates the first administrator: it can never add or change one later. */
export async function createFirstAdmin(env: Record<string, string | undefined>): Promise<void> {
  const data = validate(firstAdminInput, env);
  if (await AdminModel.exists({})) {
    throw new AppError(409, 'ADMIN_EXISTS', 'An administrator already exists');
  }
  await unique(
    'ADMIN_EXISTS',
    'An administrator already exists',
    AdminModel.create({
      name: data.ADMIN_NAME,
      email: data.ADMIN_EMAIL,
      passwordHash: await hashPassword(data.ADMIN_PASSWORD),
      role: 'super-admin',
    }),
  );
}
