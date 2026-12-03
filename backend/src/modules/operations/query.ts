import { z } from 'zod';

export const PAGE_SIZE = 20;

/** Days are India's. It has no daylight saving time. */
export const TIME_ZONE = '+05:30';
export const DAY = 24 * 3_600_000;

const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal('').transform(() => undefined), schema]).optional();
/** 1970 to 2099. */
export const day = z.iso.date().refine((d) => d >= '1970' && d < '2100', 'is not a usable date');

export const listInput = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  q: z.string().trim().max(80).default(''),
  from: optional(day),
  to: optional(day),
});

export const choice = <const T extends string>(values: readonly T[]) => optional(z.enum(values));

export const startOf = (date: string) => new Date(`${date}T00:00:00${TIME_ZONE}`);
export const endOf = (date: string) => new Date(startOf(date).getTime() + DAY);
/** The day in India, such as 2026-12-03. */
export const dayOf = (at: Date) => new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** From the start of one day to the end of another. */
export function between({ from, to }: { from?: string | undefined; to?: string | undefined }) {
  if (!from && !to) return null;
  return { ...(from ? { $gte: startOf(from) } : {}), ...(to ? { $lt: endOf(to) } : {}) };
}

export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const contains = (text: string) => new RegExp(escapeRegex(text), 'i');

/** The phone as it is stored, when the text is one. */
export function phoneIn(text: string): string | null {
  const digits = text.replace(/[\s()+-]/g, '');
  const local = /^(?:91|0)?([6-9]\d{9})$/.exec(digits)?.[1];
  return local ? `+91${local}` : null;
}

/** The order number as it is stored, when the text is one. Numbers are random, so nearly all hold a digit. */
export function orderNumberIn(text: string): string | null {
  if (!/\d/.test(text) && !/^\S{4}-\S{4}-\S{4}$/.test(text)) return null;
  const plain = text.toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9A-Z]{12}$/.test(plain) ? plain.replace(/(.{4})(?=.)/g, '$1-') : null;
}

export const pageCount = (total: number) => Math.ceil(total / PAGE_SIZE);
