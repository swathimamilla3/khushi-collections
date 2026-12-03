import { type ClientSession, model, Schema, type Types } from 'mongoose';

export const ACTIONS = [
  'admin.sign-in', 'admin.password-reset', 'admin.create', 'admin.change', 'customer.block', 'customer.unblock',
  'order.status', 'order.tracking', 'payment.refund', 'export.orders', 'export.transactions',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Ids, states, amounts and dates. Never names, phones, addresses, emails, free text or secrets. */
type Details = Record<string, string | number | boolean | null>;

export interface AuditEntry {
  _id: Types.ObjectId;
  at: Date;
  admin: Types.ObjectId;
  action: Action;
  /** The id of what was changed: an order number, a payment, a customer or an administrator. */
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
