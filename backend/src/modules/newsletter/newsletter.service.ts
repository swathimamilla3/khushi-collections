import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { hashToken, randomToken } from '../auth/session.js';
import type { Mailer } from '../email/mailer.js';
import type { Cell } from '../operations/csv.js';
import { between, choice, dayOf, escapeRegex, listInput, PAGE_SIZE, pageCount } from '../operations/query.js';
import { countHit, enforce, HOUR } from '../rate-limit/rate-limit.js';
import { NewsletterKeyModel, type NewsletterSubscriber, NewsletterSubscriberModel, SUBSCRIBER_STATUSES } from './newsletter.model.js';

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

const subscriberQuery = listInput.extend({ status: choice(SUBSCRIBER_STATUSES) });

function subscriberFilter(query: unknown) {
  const { q, status, from, to, page } = validate(subscriberQuery, query);
  const createdAt = between({ from, to });
  const filter: QueryFilter<NewsletterSubscriber & { createdAt: Date }> = {
    ...(status ? { status } : {}),
    ...(createdAt ? { createdAt } : {}),
    // From the start, so that the index of the addresses serves it.
    ...(q ? { email: { $regex: `^${escapeRegex(q.toLowerCase())}` } } : {}),
  };
  return { filter, page, searched: q !== '', status: status ?? null, from: from ?? null, to: to ?? null };
}

const NEWEST = { createdAt: -1, _id: -1 } as const;
type Stored = NewsletterSubscriber & { createdAt?: Date };
const time = (at: Date | null | undefined) => at?.toISOString() ?? null;

export async function listAdminSubscribers(query: unknown = {}) {
  const { filter, page } = subscriberFilter(query);
  const [items, total] = await Promise.all([
    NewsletterSubscriberModel.find(filter).sort(NEWEST).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean<Stored[]>(),
    NewsletterSubscriberModel.countDocuments(filter),
  ]);
  return {
    items: items.map((s) => ({
      id: s._id.toHexString(), email: s.email, status: s.status, subscribedAt: time(s.subscribedAt), createdAt: time(s.createdAt),
    })),
    page, total, pageCount: pageCount(total),
  };
}

export const SUBSCRIBER_HEAD = ['Email', 'Status', 'Confirmed (India)', 'Created (India)'] as const;

/** What the audit log keeps of an export: never what was searched. */
export function subscriberExport(query: unknown) {
  const { searched, status, from, to } = subscriberFilter(query);
  return { searched, status, from, to };
}

export async function* subscriberRows(query: unknown): AsyncGenerator<Cell[]> {
  const cursor = NewsletterSubscriberModel.find(subscriberFilter(query).filter).sort(NEWEST).lean<Stored[]>().cursor();
  for await (const found of cursor) {
    const s = found;
    yield [s.email, s.status, s.subscribedAt ? dayOf(s.subscribedAt) : null, s.createdAt ? dayOf(s.createdAt) : null];
  }
}
