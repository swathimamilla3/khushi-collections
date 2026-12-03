import { AppError } from '../http/errors.js';

export const isDuplicateKey = (err: unknown) =>
  err instanceof Error && 'code' in err && err.code === 11000;

/** Turns a unique index violation into a 409. Other errors, including retryable ones, pass through. */
export async function unique<T>(code: string, message: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (isDuplicateKey(err)) throw new AppError(409, code, message);
    throw err;
  }
}
