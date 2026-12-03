import { z } from 'zod';

/** Control characters and lone surrogates: never valid in text, and some break the database. */
const FORBIDDEN = /[\p{Cc}\p{Cs}]/u;
const FORBIDDEN_MULTILINE = /[^\P{Cc}\n\r\t]|\p{Cs}/u;

const clean = (forbidden: RegExp) => (value: string) => !forbidden.test(value);
const message = 'must not contain control characters';

/** Trims the ends, so checks apply to what is stored. */
export const text = (max: number) => z.string().trim().max(max).refine(clean(FORBIDDEN), message);

export const requiredText = (max: number) =>
  z.string().trim().min(1).max(max).refine(clean(FORBIDDEN), message);

/** Allows newline, carriage return and tab. */
export const multilineText = (max: number) =>
  z.string().trim().max(max).refine(clean(FORBIDDEN_MULTILINE), message);
