import { z } from 'zod';
import { AppError } from '../../http/errors.js';

const MAX_MONEY = 1_000_000_000; // paise: one crore rupees

export const text = (max: number) => z.string().trim().max(max);
export const requiredText = (max: number) => text(max).min(1);
export const money = z.number().int().min(1).max(MAX_MONEY);
export const objectId = z.string().regex(/^[0-9a-f]{24}$/, 'must be an id');
export const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lower case words joined by hyphens');
export const sku = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/, 'must be letters, digits, dots, dashes or underscores');
/** An https address, or a file served by this site. */
export const assetUrl = z
  .string()
  .max(500)
  .regex(/^(https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>\\]*)$/, 'must be an https URL or a site path');

/** For Mongoose: the schema is a second line of defence behind the services. */
export const moneyField = {
  type: Number,
  required: true,
  min: 1,
  max: MAX_MONEY,
  validate: { validator: Number.isInteger, message: 'must be a whole number of paise' },
};

export function slugFrom(name: string): string {
  const result = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/, '');
  if (!result) throw new AppError(400, 'SLUG_REQUIRED', 'Enter a slug: none can be made from the name');
  return result;
}
