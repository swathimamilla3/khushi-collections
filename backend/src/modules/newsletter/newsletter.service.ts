import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { hashToken, randomToken } from '../auth/session.js';
import { text } from '../catalogue/fields.js';
import type { Mailer } from '../email/mailer.js';
import { countHit, enforce, HOUR } from '../rate-limit/rate-limit.js';
import { NewsletterKeyModel, type NewsletterSubscriber, NewsletterSubscriberModel } from './newsletter.model.js';

const subscribeInput = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  // Honeypot field: real visitors leave this empty.
  website: z.string().max(200).optional(),
});

const tokenInput = z.object({
  token: z.string().min(10).max(500),
});

const UNIFORM_SUBSCRIBE_MESSAGE = 'If this email can receive messages, a confirmation link has been sent.';
const TOKEN_TTL_MS = 24 * HOUR;

async function getSigningSecret(): Promise<string> {
  const existing = await NewsletterKeyModel.findById('newsletter-hmac').lean();
  if (existing) return existing.secret;
  const generated = randomBytes(32).toString('hex');
  try {
    const doc = await NewsletterKeyModel.findOneAndUpdate(
      { _id: 'newsletter-hmac' },
      { $setOnInsert: { secret: generated } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return doc?.secret ?? generated;
  } catch {
    const fallback = await NewsletterKeyModel.findById('newsletter-hmac').lean();
    return fallback?.secret ?? generated;
  }
}

/** Signs an email into a stateless unsubscribe token that stays valid across later sign-ups and mailings. */
export async function signUnsubscribeToken(email: string): Promise<string> {
  const secret = await getSigningSecret();
  const payload = Buffer.from(JSON.stringify({ e: email.trim().toLowerCase() }), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export async function verifyUnsubscribeToken(token: string): Promise<string | null> {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payload = token.slice(0, dot);
  const sentSig = token.slice(dot + 1);
  if (!payload || !sentSig) return null;

  const secret = await getSigningSecret();
  const expectedSig = createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sentSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { e?: unknown };
    return typeof parsed.e === 'string' && parsed.e.length > 0 ? parsed.e.toLowerCase() : null;
  } catch {
    return null;
  }
}

async function findOrCreateSubscriber(email: string): Promise<NewsletterSubscriber> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const doc = await NewsletterSubscriberModel.findOneAndUpdate(
        { email },
        { $setOnInsert: { email, status: 'pending' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      ).lean();
      if (doc) return doc;
    } catch (err) {
      const duplicate = err instanceof Error && 'code' in err && err.code === 11000;
      if (!duplicate || attempt >= 3) throw err;
    }
  }
}

export async function subscribeNewsletter(
  input: unknown,
  ipKey: string,
  mailer: Mailer,
  config: Config,
  logger?: Logger,
) {
  await enforce(
    { key: `newsletter-ip:${ipKey}`, max: 10, windowMs: HOUR },
    { key: 'newsletter-global', max: 200, windowMs: HOUR },
  );

  const data = validate(subscribeInput, input);
  if (data.website && data.website.trim().length > 0) {
    return { message: UNIFORM_SUBSCRIBE_MESSAGE };
  }
  if (!mailer.available) {
    throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Newsletter sign-up is temporarily unavailable');
  }

  const subscriber = await findOrCreateSubscriber(data.email);
  // Confirmed addresses are never altered or re-emailed on duplicate subscribe attempts.
  if (subscriber.status === 'subscribed') {
    return { message: UNIFORM_SUBSCRIBE_MESSAGE };
  }

  // Per-recipient cap prevents mail bombing one inbox while returning the same uniform response.
  const recipientAllowed = await countHit({
    key: `newsletter-email:${data.email}`,
    max: 2,
    windowMs: HOUR,
  });
  if (!recipientAllowed) {
    return { message: UNIFORM_SUBSCRIBE_MESSAGE };
  }

  const confirmToken = randomToken();
  const confirmTokenHash = hashToken(confirmToken);
  const confirmExpiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await NewsletterSubscriberModel.updateOne(
    { _id: subscriber._id, status: { $ne: 'subscribed' } },
    { $set: { confirmTokenHash, confirmExpiresAt } },
  );

  const unsubToken = await signUnsubscribeToken(data.email);

  const confirmUrl = new URL('/newsletter/confirm', config.publicUrl);
  confirmUrl.hash = `token=${confirmToken}`;

  const unsubUrl = new URL('/newsletter/unsubscribe', config.publicUrl);
  unsubUrl.hash = `token=${unsubToken}`;

  try {
    await mailer.send({
      to: data.email,
      subject: `Confirm your ${config.store.name} newsletter subscription`,
      text: [
        `Thank you for signing up for ${config.store.name} updates.`,
        '',
        `Confirm your subscription: ${confirmUrl.href}`,
        '',
        `If you did not request this, you can unsubscribe here: ${unsubUrl.href}`,
      ].join('\n'),
    });
  } catch (err) {
    logger?.error({ error: err instanceof Error ? err.name : 'unknown' }, 'newsletter email failed');
  }

  return { message: UNIFORM_SUBSCRIBE_MESSAGE };
}

export async function confirmNewsletter(input: unknown) {
  const { token } = validate(tokenInput, input);
  const updated = await NewsletterSubscriberModel.findOneAndUpdate(
    {
      confirmTokenHash: hashToken(token),
      confirmExpiresAt: { $gt: new Date() },
    },
    {
      $set: {
        status: 'subscribed',
        subscribedAt: new Date(),
        confirmTokenHash: null,
        confirmExpiresAt: null,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError(400, 'INVALID_TOKEN', 'This confirmation link is invalid or has expired');
  }
  return { message: 'Your newsletter subscription is confirmed.' };
}

export async function unsubscribeNewsletter(input: unknown) {
  const { token } = validate(tokenInput, input);
  const email = await verifyUnsubscribeToken(token);
  if (!email) {
    throw new AppError(400, 'INVALID_TOKEN', 'This unsubscribe link is invalid');
  }

  await NewsletterSubscriberModel.findOneAndUpdate(
    { email },
    {
      $set: {
        status: 'unsubscribed',
        confirmTokenHash: null,
        confirmExpiresAt: null,
      },
    },
  ).lean();

  return { message: 'You have been unsubscribed from the newsletter.' };
}

const adminSubscriberFilter = z.object({
  status: z.enum(['pending', 'subscribed', 'unsubscribed']).optional(),
  search: text(160).optional(),
});

const adminSubscriberQuery = adminSubscriberFilter.extend({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

function buildSubscriberFilter(q: { status?: 'pending' | 'subscribed' | 'unsubscribed'; search?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.search) {
    const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.email = new RegExp(escaped, 'i');
  }
  return filter;
}

export async function listAdminSubscribers(query: unknown = {}) {
  const q = validate(adminSubscriberQuery, query);
  const filter = buildSubscriberFilter(q);
  const [items, total] = await Promise.all([
    NewsletterSubscriberModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize)
      .lean(),
    NewsletterSubscriberModel.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => {
      const timestamps = doc as NewsletterSubscriber & { createdAt?: Date; updatedAt?: Date };
      return {
        id: doc._id.toHexString(),
        email: doc.email,
        status: doc.status,
        subscribedAt: doc.subscribedAt ? doc.subscribedAt.toISOString() : null,
        createdAt: timestamps.createdAt ? timestamps.createdAt.toISOString() : null,
        updatedAt: timestamps.updatedAt ? timestamps.updatedAt.toISOString() : null,
      };
    }),
    page: q.page,
    pageSize: q.pageSize,
    total,
    pageCount: Math.ceil(total / q.pageSize),
  };
}

/** Escapes a CSV cell and neutralises spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR). */
export function formatCsvCell(raw: string): string {
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function streamSubscribersCsv(query: unknown, res: Response): Promise<void> {
  const q = validate(adminSubscriberFilter, query);
  const filter = buildSubscriberFilter(q);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="newsletter-subscribers.csv"');
  res.setHeader('Cache-Control', 'no-store');
  res.write('email,status,subscribedAt,createdAt\r\n');

  const cursor = NewsletterSubscriberModel.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .lean()
    .cursor();

  try {
    for await (const doc of cursor) {
      const timestamps = doc as NewsletterSubscriber & { createdAt?: Date };
      const row = [
        formatCsvCell(doc.email),
        formatCsvCell(doc.status),
        formatCsvCell(doc.subscribedAt ? doc.subscribedAt.toISOString() : ''),
        formatCsvCell(timestamps.createdAt ? timestamps.createdAt.toISOString() : ''),
      ].join(',');
      res.write(`${row}\r\n`);
    }
  } finally {
    await cursor.close();
  }
  res.end();
}
