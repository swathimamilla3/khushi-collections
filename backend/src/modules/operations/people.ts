import mongoose, { type ClientSession, type QueryFilter, Types } from 'mongoose';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { unique } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { requiredText } from '../../validation/text.js';
import { type Admin, adminEmail, AdminModel } from '../admins/admin.js';
import { hashPassword } from '../admins/password.js';
import { ResetModel, sendReset } from '../admins/password-reset.js';
import { audit } from '../audit/audit.js';
import { endAllSessions, randomToken } from '../auth/session.js';
import { type Customer, CustomerModel } from '../customers/customer.model.js';
import type { Mailer } from '../email/mailer.js';
import { orderCounts } from './orders.js';
import { between, choice, contains, listInput, PAGE_SIZE, pageCount, phoneIn } from './query.js';

function idOf(value: string): Types.ObjectId {
  if (!/^[0-9a-f]{24}$/.test(value)) throw new AppError(404, 'NOT_FOUND', 'This does not exist');
  return new Types.ObjectId(value);
}

// --- Customers ---

const customersInput = listInput.extend({ blocked: choice(['yes', 'no']) });

export async function customers(query: unknown) {
  const input = validate(customersInput, query);
  const { q, blocked, page } = input;
  const joined = between(input);
  const phone = phoneIn(q);
  const filter: QueryFilter<Customer> = {
    ...(blocked ? { blocked: blocked === 'yes' } : {}),
    ...(joined ? { createdAt: joined } : {}),
    ...(phone ? { phone } : q ? { name: contains(q) } : {}),
  };
  const [total, items] = await Promise.all([
    CustomerModel.countDocuments(filter),
    CustomerModel.find(filter, 'name phone blocked createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean<(Customer & { createdAt: Date })[]>(),
  ]);
  const orders = await orderCounts(items.map((c) => c._id));
  return {
    items: items.map((c) => ({
      id: c._id.toHexString(), name: c.name, phone: c.phone, blocked: c.blocked, joined: c.createdAt.toISOString(),
      orders: orders.get(c._id.toHexString()) ?? 0,
    })),
    total,
    page,
    pageCount: pageCount(total),
  };
}

/** Safe to repeat. Sessions end at once, and one that is just being created is refused at its first request. */
export async function blockCustomer(id: string, input: unknown, admin: Types.ObjectId): Promise<void> {
  const { blocked } = validate(z.object({ blocked: z.boolean() }), input);
  const _id = idOf(id);
  await mongoose.connection.transaction(async (session) => {
    const before = await CustomerModel.findOneAndUpdate({ _id }, { blocked }, { session }).lean();
    if (!before) throw new AppError(404, 'NOT_FOUND', 'The customer does not exist');
    await endAllSessions('customer', _id, session);
    if (before.blocked !== blocked) await audit(session, admin, blocked ? 'customer.block' : 'customer.unblock', id);
  });
}

// --- Administrators ---

const adminView = ({ _id, name, email, role, active }: Admin) => ({ id: _id.toHexString(), name, email, role, active });

export async function administrators() {
  const admins = await AdminModel.find().sort({ role: -1, name: 1, _id: 1 }).limit(500).lean();
  return { items: admins.map(adminView) };
}

/** Whoever acts may have lost the right to while the request was on its way. */
async function requireActing(session: ClientSession, by: Types.ObjectId): Promise<void> {
  // Written by every change of administrators, so two at once conflict and the second sees what the first did.
  await AdminModel.updateMany({ role: 'super-admin', active: true }, { $inc: { revision: 1 } }, { session });
  if (!(await AdminModel.exists({ _id: by, role: 'super-admin', active: true }).session(session))) {
    throw new AppError(403, 'FORBIDDEN', 'You are not allowed to do this');
  }
}

const role = z.enum(['super-admin', 'staff']);
const newAdmin = z.object({ name: requiredText(80), email: adminEmail, role });

/** Nobody knows the first password: the new administrator chooses one through the link. */
export async function createAdministrator(config: Config, mailer: Mailer, input: unknown, by: Types.ObjectId) {
  const data = validate(newAdmin, input);
  if (!mailer.available) throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Email is not set up, so nobody can be invited');
  const passwordHash = await hashPassword(randomToken());
  const admin = await unique(
    'ADMIN_EXISTS',
    'An administrator with this email already exists',
    mongoose.connection.transaction(async (session) => {
      await requireActing(session, by);
      const [created] = await AdminModel.create([{ ...data, passwordHash }], { session });
      if (!created) throw new Error('The administrator was not created');
      await audit(session, by, 'admin.create', created._id.toHexString(), { role: data.role });
      return created.toObject();
    }),
  );
  // Without the mail they can still ask for a link themselves.
  const invited = await sendReset(mailer, config.publicUrl, admin.email).then(() => true, () => false);
  return { ...adminView(admin), invited };
}

const state = z.object({ role, active: z.boolean() });
const adminChange = z.object({ to: state, seen: state });

/** `seen` is what the page showed: somebody else's change is never overwritten unseen. */
export async function changeAdministrator(id: string, input: unknown, by: Types.ObjectId) {
  const { to, seen } = validate(adminChange, input);
  const _id = idOf(id);
  return mongoose.connection.transaction(async (session) => {
    await requireActing(session, by);
    const admin = await AdminModel.findById(_id).session(session).lean();
    if (!admin) throw new AppError(404, 'NOT_FOUND', 'The administrator does not exist');
    if (admin.role === to.role && admin.active === to.active) return adminView(admin);
    if (admin.role !== seen.role || admin.active !== seen.active) {
      throw new AppError(409, 'ADMIN_CHANGED', 'Somebody else changed this administrator. Please check and try again');
    }
    const loses = admin.role === 'super-admin' && admin.active && !(to.role === 'super-admin' && to.active);
    if (loses && !(await AdminModel.exists({ _id: { $ne: _id }, role: 'super-admin', active: true }).session(session))) {
      throw new AppError(409, 'LAST_SUPER_ADMIN', 'The last super-admin cannot be removed');
    }
    await AdminModel.updateOne({ _id }, { $set: to }, { session });
    if (admin.active !== to.active) {
      await endAllSessions('admin', _id, session);
      await ResetModel.deleteOne({ _id }, { session });
    }
    const details = { fromRole: admin.role, toRole: to.role, fromActive: admin.active, toActive: to.active };
    await audit(session, by, 'admin.change', id, details);
    return adminView({ ...admin, ...to });
  });
}
