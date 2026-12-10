import type { Response } from 'express';
import { type ClientSession, model, Schema, type Types } from 'mongoose';
import { signedInAdmin } from '../auth/guards.js';

export const ACTIONS = [
  'admin.sign-in', 'admin.password-reset', 'admin.create', 'admin.change', 'customer.block', 'customer.unblock',
  'order.status', 'order.tracking', 'payment.refund', 'export.orders', 'export.transactions',
  'product.create', 'product.change', 'product.duplicate', 'product.archive', 'product.delete', 'product.stock',
  'category.create', 'category.change', 'category.delete', 'attribute.create', 'attribute.change', 'attribute.delete',
  'media.upload', 'media.delete', 'media.cleanup', 'review.approve', 'review.reject', 'review.delete', 'ticket.change',
  'home.change', 'about.change', 'page.change', 'blog.create', 'blog.change', 'blog.delete', 'faq.create', 'faq.change', 'faq.delete',
  'export.newsletter',
  'settings.general', 'settings.fees', 'settings.tax', 'settings.cities',
  'shipping.create', 'shipping.change', 'shipping.order', 'shipping.delete', 'coupon.create', 'coupon.change', 'coupon.delete',
  'store.create', 'store.status', 'store.commission', 'store.banner', 'store.password', 'store.login',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Ids, states, amounts and dates. Never names, phones, addresses, emails, free text or secrets. */
type Details = Record<string, string | number | boolean | null>;

export interface AuditEntry {
  _id: Types.ObjectId;
  at: Date;
  admin: Types.ObjectId;
  action: Action;
  /** The id of what was changed: an order number, a payment, a product, a page. */
  target: string | null;
  details: Details;
}

const schema = new Schema<AuditEntry>(
  {
    at: { type: Date, required: true },
    admin: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, enum: ACTIONS, required: true },
    target: { type: String, default: null },
    details: { type: Schema.Types.Mixed, default: {} },
  },
  { versionKey: false, minimize: false },
);
schema.index({ at: -1, _id: -1 });
schema.index({ action: 1, at: -1, _id: -1 });
schema.index({ target: 1, at: -1, _id: -1 });

// Entries are added and read. Nothing in this code base can change or remove one.
const CHANGES = [
  'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany',
] as const;
const refuse = () => {
  throw new Error('The audit log is append-only');
};
for (const change of CHANGES) schema.pre(change, refuse);
schema.pre('bulkWrite', refuse);
schema.pre('save', function () {
  if (!this.isNew) refuse();
});

export const AuditModel = model('AuditEntry', schema);

/** Written in the transaction of the change, so that neither exists without the other. */
export async function audit(
  session: ClientSession | null,
  admin: Types.ObjectId,
  action: Action,
  target: string | null,
  details: Details = {},
): Promise<void> {
  await AuditModel.create([{ at: new Date(), admin, action, target, details }], session ? { session } : {});
}

/** Writes the entry of a change in the change's own transaction. */
export type Note = (session: ClientSession, action: Action, target: string, details?: Details) => Promise<void>;
export const noNote: Note = () => Promise.resolve();
export const noteBy = (res: Response): Note => (session, action, target, details) =>
  audit(session, signedInAdmin(res).admin._id, action, target, details);

/** For changes without a transaction of their own: written after the change, before the answer. */
export function record(res: Response, action: Action, target: string | null, details: Details = {}): Promise<void> {
  return audit(null, signedInAdmin(res).admin._id, action, target, details);
}
