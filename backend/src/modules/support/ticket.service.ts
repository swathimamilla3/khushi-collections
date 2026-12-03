import { randomBytes } from 'node:crypto';
import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { objectId } from '../catalogue/fields.js';
import { CustomerModel } from '../customers/customer.model.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import type { Mailer } from '../email/mailer.js';
import { enforce, HOUR } from '../rate-limit/rate-limit.js';
import { contains, escapeRegex } from '../operations/query.js';
import { multilineText, requiredText, text } from '../../validation/text.js';
import { TICKET_STATUSES, TicketModel } from './ticket.model.js';

onCustomerDeletion(async ({ _id }, session) => {
  await TicketModel.updateMany(
    { customer: _id },
    {
      $set: {
        customer: null,
        name: 'Former customer',
        email: '',
        phone: '',
        subject: '[Removed]',
        message: '[Removed]',
        adminNote: '',
      },
    },
    { session },
  );
});

const createTicketInput = z.object({
  name: requiredText(80),
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  phone: text(20).default(''),
  subject: requiredText(140),
  message: multilineText(2000).refine((s) => s.length >= 5, 'Message must be at least 5 characters'),
  // Honeypot field: real visitors leave this empty.
  website: z.string().max(200).optional(),
});

const adminUpdateInput = z.object({
  status: z.enum(TICKET_STATUSES),
  adminNote: multilineText(1000).default(''),
});

const adminListQuery = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  search: text(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/** Strips CR/LF/control chars so email subjects/headers can never be injected. */
export const safeHeaderText = (value: string) => value.replace(/[\r\n\p{Cc}\p{Cs}]+/gu, ' ').trim();

export async function createSupportTicket(
  input: unknown,
  ipKey: string,
  customerId: Types.ObjectId | null,
  mailer?: Mailer,
  storeName?: string,
  logger?: Logger,
) {
  await enforce(
    { key: `support-ip:${ipKey}`, max: 5, windowMs: HOUR },
    { key: 'support-global', max: 100, windowMs: HOUR },
  );

  const data = validate(createTicketInput, input);
  const ticketNumber = `TKT-${randomBytes(4).toString('hex').toUpperCase()}`;
  if (data.website && data.website.trim().length > 0) {
    return { ticketNumber, message: 'Thank you. Your support request has been received.' };
  }

  await mongoose.connection.transaction(async (session) => {
    // A write, so that a deletion of the account at the same moment conflicts with it.
    const own = customerId && (await CustomerModel.updateOne({ _id: customerId }, { $inc: { revision: 1 } }, { session }));
    const ticket = {
      ticketNumber,
      customer: own && own.matchedCount > 0 ? customerId : null,
      name: data.name,
      email: data.email,
      phone: data.phone,
      subject: data.subject,
      message: data.message,
      status: 'open',
    } as const;
    await TicketModel.create([ticket], { session });
  });

  if (mailer?.available) {
    const safeStore = safeHeaderText(storeName ?? 'Support');
    // Fixed text and ticket number only — never echo visitor name, subject or message to an unproved address.
    mailer
      .send({
        to: data.email,
        subject: `Support request received (${ticketNumber})`,
        text: [
          `Thank you for contacting ${safeStore}.`,
          '',
          `Your support ticket number is ${ticketNumber}.`,
          'Our support team will review your request and respond as soon as possible.',
        ].join('\n'),
      })
      .catch((err: unknown) => {
        logger?.warn({ error: err instanceof Error ? err.name : 'unknown' }, 'support ack email failed');
      });
  }

  return {
    ticketNumber,
    message: 'Thank you. Your support request has been received.',
  };
}

export async function listAdminTickets(query: unknown = {}) {
  const q = validate(adminListQuery, query);
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    // A number or an address is found through its index; words need a look at all tickets.
    if (/^tkt-[0-9a-f]{8}$/i.test(q.search)) filter.ticketNumber = q.search.toUpperCase();
    else if (q.search.includes('@')) filter.email = { $regex: `^${escapeRegex(q.search.toLowerCase())}` };
    else filter.$or = [{ name: contains(q.search) }, { subject: contains(q.search) }, { ticketNumber: contains(q.search) }, { email: contains(q.search) }];
  }

  const [items, total] = await Promise.all([
    TicketModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    TicketModel.countDocuments(filter),
  ]);

  return {
    items: items.map((t) => ({
      id: t._id.toHexString(),
      ticketNumber: t.ticketNumber,
      name: t.name,
      email: t.email,
      phone: t.phone,
      subject: t.subject,
      message: t.message,
      status: t.status,
      adminNote: t.adminNote,
      createdAt: t.createdAt.toISOString(),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

export async function updateAdminTicket(id: string, input: unknown) {
  const ticketId = validate(objectId, id);
  const data = validate(adminUpdateInput, input);
  const updated = await TicketModel.findByIdAndUpdate(
    ticketId,
    { $set: { status: data.status, adminNote: data.adminNote } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'The support ticket does not exist');
  return {
    id: updated._id.toHexString(),
    ticketNumber: updated.ticketNumber,
    name: updated.name,
    email: updated.email,
    phone: updated.phone,
    subject: updated.subject,
    message: updated.message,
    status: updated.status,
    adminNote: updated.adminNote,
    createdAt: updated.createdAt.toISOString(),
  };
}
