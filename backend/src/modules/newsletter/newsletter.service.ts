import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import type { Logger } from '../../logger.js';
import { hashToken, randomToken } from '../auth/session.js';
import type { Mailer } from '../email/mailer.js';
import { enforce, HOUR } from '../rate-limit/rate-limit.js';
import { NewsletterSubscriberModel } from './newsletter.model.js';

const subscribeInput = z.object({
  email: z.email().max(254).transform((e) => e.trim().toLowerCase()),
  // Honeypot field: real visitors leave this empty.
  website: z.string().max(200).optional(),
});

const tokenInput = z.object({
  token: z.string().regex(/^[\w-]{43}$/, 'Invalid token'),
});

const UNIFORM_SUBSCRIBE_MESSAGE = 'If this email can receive messages, a confirmation link has been sent.';
const TOKEN_TTL_MS = 24 * HOUR;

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

  const confirmToken = randomToken();
  const unsubscribeToken = randomToken();
  const confirmTokenHash = hashToken(confirmToken);
  const confirmExpiresAt = new Date(Date.now() + UNIFORM_TTL());

  const existing = await NewsletterSubscriberModel.findOne({ email: data.email }).lean();
  let unsubLinkToken = unsubscribeToken;

  if (!existing) {
    await NewsletterSubscriberModel.create({
      email: data.email,
      status: 'pending',
      confirmTokenHash,
      confirmExpiresAt,
      unsubscribeTokenHash: hashToken(unsubscribeToken),
      subscribedAt: null,
    });
  } else {
    // Rotate unsubscribe token on re-request so the email always carries a valid working link.
    await NewsletterSubscriberModel.updateOne(
      { _id: existing._id },
      {
        $set: {
          confirmTokenHash,
          confirmExpiresAt,
          unsubscribeTokenHash: hashToken(unsubscribeToken),
        },
      },
    );
    unsubLinkToken = unsubscribeToken;
  }

  const confirmUrl = new URL('/newsletter/confirm', config.publicUrl);
  confirmUrl.searchParams.set('token', confirmToken);

  const unsubUrl = new URL('/newsletter/unsubscribe', config.publicUrl);
  unsubUrl.searchParams.set('token', unsubLinkToken);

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

function UNIFORM_TTL() {
  return TOKEN_TTL_MS;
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
  const updated = await NewsletterSubscriberModel.findOneAndUpdate(
    { unsubscribeTokenHash: hashToken(token) },
    {
      $set: {
        status: 'unsubscribed',
        confirmTokenHash: null,
        confirmExpiresAt: null,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError(400, 'INVALID_TOKEN', 'This unsubscribe link is invalid');
  }
  return { message: 'You have been unsubscribed from the newsletter.' };
}
