import type { QueryFilter } from 'mongoose';
import { validate } from '../../http/errors.js';
import { AdminModel } from '../admins/admin.js';
import { ACTIONS, type AuditEntry, AuditModel } from '../audit/audit.js';
import { between, choice, listInput, orderNumberIn, PAGE_SIZE, pageCount } from './query.js';

const auditInput = listInput.extend({ action: choice(ACTIONS) });

export async function auditLog(query: unknown) {
  const input = validate(auditInput, query);
  const { q, action, page } = input;
  const at = between(input);
  const filter: QueryFilter<AuditEntry> = {
    ...(action ? { action } : {}),
    ...(at ? { at } : {}),
    ...(q ? { target: orderNumberIn(q) ?? q } : {}),
  };
  const [total, entries] = await Promise.all([
    AuditModel.countDocuments(filter),
    AuditModel.find(filter).sort({ at: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
  ]);
  // Names are looked up when it is read, so the log itself holds ids only.
  const people = await AdminModel.find({ _id: { $in: entries.map((e) => e.admin) } }, 'name').lean();
  const nameOf = new Map(people.map((p) => [p._id.toHexString(), p.name]));
  return {
    items: entries.map((e) => ({
      id: e._id.toHexString(),
      at: e.at.toISOString(),
      admin: nameOf.get(e.admin.toHexString()) ?? e.admin.toHexString(),
      action: e.action,
      target: e.target,
      details: Object.entries(e.details).flatMap(([name, value]) => (value === null ? [] : [{ name, value: String(value) }])),
    })),
    total,
    page,
    pageCount: pageCount(total),
  };
}
