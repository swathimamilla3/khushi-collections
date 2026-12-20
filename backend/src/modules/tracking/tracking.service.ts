import { randomInt } from 'node:crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { validate } from '../../http/errors.js';
import { TrackedLinkModel } from './tracking.model.js';

/** Unambiguous characters for ~8-char tracking codes. */
const CODE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;
const MAX_USER_AGENTS = 10;
const MAX_UA_LENGTH = 200;

/**
 * Matches link-preview fetchers, crawlers, and bots so WhatsApp's own preview
 * fetch does not inflate human open counts.
 */
const BOT_UA_PATTERN =
  /facebookexternalhit|whatsapp|bot\b|crawler|preview|spider|slurp|curl\/|wget\/|headlesschrome|lighthouse|telegrambot|discordbot|twitterbot|linkedinbot|embedly|quora link preview|pinterest|vkshare/i;

export function generateTrackingCode(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

export function isBotUserAgent(ua: string | undefined): boolean {
  if (!ua || !ua.trim()) return false;
  return BOT_UA_PATTERN.test(ua);
}

/** Keeps redirects strictly on-site: relative path starting with a single slash. */
export function safeDestinationPath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/';
  return trimmed;
}

export function buildRedirectUrl(destinationPath: string, campaign: string, code: string): string {
  const safePath = safeDestinationPath(destinationPath);
  const url = new URL(safePath, 'https://khushicollections.com');
  url.searchParams.set('utm_source', 'whatsapp');
  url.searchParams.set('utm_campaign', campaign);
  url.searchParams.set('utm_content', code);
  return `${url.pathname}${url.search}${url.hash}`;
}

export interface RedirectResolution {
  code: string;
  redirectUrl: string;
  isBot: boolean;
}

/**
 * Looks up a tracking code, atomically records the open (splitting bot UAs from human UAs),
 * and returns the UTM-tagged destination URL. Returns null when not found.
 */
export async function resolveAndTrackRedirect(
  rawCode: string,
  userAgent: string | undefined,
): Promise<RedirectResolution | null> {
  const code = rawCode.trim();
  if (!CODE_PATTERN.test(code)) return null;

  const link = await TrackedLinkModel.findOne({ code }, 'code campaign destinationPath').lean();
  if (!link) return null;

  const isBot = isBotUserAgent(userAgent);
  const now = new Date();
  const ua = (userAgent ?? '').trim().slice(0, MAX_UA_LENGTH);

  if (isBot) {
    await TrackedLinkModel.updateOne({ code }, { $inc: { botOpenCount: 1 } });
  } else {
    await TrackedLinkModel.updateOne(
      { code },
      {
        $inc: { openCount: 1 },
        $set: { lastOpenAt: now },
        ...(ua ? { $push: { userAgents: { $each: [ua], $slice: -MAX_USER_AGENTS } } } : {}),
      },
    );
    // Atomically set firstOpenAt only if not already set.
    await TrackedLinkModel.updateOne({ code, firstOpenAt: null }, { $set: { firstOpenAt: now } });
  }

  return {
    code: link.code,
    redirectUrl: buildRedirectUrl(link.destinationPath, link.campaign, link.code),
    isBot,
  };
}

/**
 * Best-effort conversion attribution at order creation.
 * Only converts an unconverted link; never throws to callers.
 */
export async function recordConversion(
  rawRef: string | undefined,
  orderId: Types.ObjectId,
  orderNumber: string,
  orderAmount: number,
): Promise<boolean> {
  if (!rawRef) return false;
  const code = rawRef.trim();
  if (!CODE_PATTERN.test(code)) return false;
  try {
    const res = await TrackedLinkModel.updateOne(
      { code, convertedAt: null },
      { $set: { convertedAt: new Date(), orderId, orderNumber, orderAmount } },
    );
    return res.modifiedCount > 0;
  } catch {
    return false;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IST_OFFSET_MS = 5.5 * 3_600_000;

function istDayStart(day: string): Date {
  return new Date(new Date(`${day}T00:00:00.000Z`).getTime() - IST_OFFSET_MS);
}

function istDayEnd(day: string): Date {
  return new Date(new Date(`${day}T23:59:59.999Z`).getTime() - IST_OFFSET_MS);
}

const adminQuerySchema = z.object({
  campaign: z.string().trim().max(120).optional(),
  from: z.string().regex(DATE_RE, 'from must be YYYY-MM-DD').optional(),
  to: z.string().regex(DATE_RE, 'to must be YYYY-MM-DD').optional(),
});

export interface TrackingTotals {
  sent: number;
  opened: number;
  uniqueOpens: number;
  totalOpens: number;
  botOpens: number;
  conversions: number;
  /** Conversion rate as a percentage (0-100), rounded to 1 decimal place. */
  conversionRate: number;
  /** Total attributed revenue in paise. */
  revenue: number;
}

export interface TrackingRow {
  id: string;
  code: string;
  campaign: string;
  customerName: string;
  customerPhone: string;
  destinationPath: string;
  productSlug: string;
  openCount: number;
  botOpenCount: number;
  firstOpenAt: string | null;
  lastOpenAt: string | null;
  converted: boolean;
  convertedAt: string | null;
  orderId: string | null;
  orderNumber: string | null;
  orderAmount: number | null;
  createdAt: string;
}

export async function getAdminTrackingReport(rawQuery: Record<string, unknown>, currency: string) {
  const cleaned: Record<string, string | undefined> = {};
  for (const key of ['campaign', 'from', 'to'] as const) {
    const val = rawQuery[key];
    if (typeof val === 'string' && val.trim()) cleaned[key] = val.trim();
  }
  const query = validate(adminQuerySchema, cleaned);

  const filter: Record<string, unknown> = {};
  if (query.campaign) filter.campaign = query.campaign;
  if (query.from || query.to) {
    const range: Record<string, Date> = {};
    if (query.from) range.$gte = istDayStart(query.from);
    if (query.to) range.$lte = istDayEnd(query.to);
    filter.createdAt = range;
  }

  const [docs, campaigns] = await Promise.all([
    TrackedLinkModel.find(filter).sort({ createdAt: -1 }).lean(),
    TrackedLinkModel.distinct('campaign'),
  ]);

  let opened = 0;
  let totalOpens = 0;
  let botOpens = 0;
  let conversions = 0;
  let revenue = 0;

  const items: TrackingRow[] = docs.map((doc) => {
    const isOpened = doc.openCount > 0;
    const isConverted = doc.convertedAt !== null;
    if (isOpened) opened += 1;
    totalOpens += doc.openCount;
    botOpens += doc.botOpenCount ?? 0;
    if (isConverted) {
      conversions += 1;
      revenue += doc.orderAmount ?? 0;
    }
    return {
      id: doc._id.toHexString(),
      code: doc.code,
      campaign: doc.campaign,
      customerName: doc.customerName,
      customerPhone: doc.customerPhone,
      destinationPath: doc.destinationPath,
      productSlug: doc.productSlug,
      openCount: doc.openCount,
      botOpenCount: doc.botOpenCount ?? 0,
      firstOpenAt: doc.firstOpenAt ? doc.firstOpenAt.toISOString() : null,
      lastOpenAt: doc.lastOpenAt ? doc.lastOpenAt.toISOString() : null,
      converted: isConverted,
      convertedAt: doc.convertedAt ? doc.convertedAt.toISOString() : null,
      orderId: doc.orderId ? doc.orderId.toHexString() : null,
      orderNumber: doc.orderNumber ?? null,
      orderAmount: doc.orderAmount ?? null,
      createdAt: doc.createdAt.toISOString(),
    };
  });

  const sent = items.length;
  const conversionRate = sent > 0 ? Number(((conversions / sent) * 100).toFixed(1)) : 0;

  const totals: TrackingTotals = {
    sent,
    opened,
    uniqueOpens: opened,
    totalOpens,
    botOpens,
    conversions,
    conversionRate,
    revenue,
  };

  return {
    currency,
    campaigns: (campaigns as string[]).filter(Boolean).sort(),
    totals,
    items,
  };
}
