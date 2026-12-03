import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { model, Schema } from 'mongoose';
import { AppError } from '../../http/errors.js';

interface Counter {
  _id: string;
  count: number;
  expiresAt: Date;
}

const schema = new Schema<Counter>({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
});
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateModel = model('RateLimit', schema);

export interface Limit {
  /** Names what is counted. Hashed, so no phone number or address is stored. */
  key: string;
  max: number;
  windowMs: number;
}

const idOf = (key: string) => createHash('sha256').update(key).digest('hex');

/** Counts in the database, so restarts and several processes share one limit. Returns whether it is allowed. */
export async function countHit({ key, max, windowMs }: Limit): Promise<boolean> {
  const now = new Date();
  const running = { $gt: ['$expiresAt', now] };
  const update = [
    {
      $set: {
        count: { $cond: [running, { $add: ['$count', 1] }, 1] },
        expiresAt: { $cond: [running, '$expiresAt', new Date(now.getTime() + windowMs)] },
      },
    },
  ];
  for (let attempt = 0; ; attempt++) {
    try {
      const counter = await RateModel.collection.findOneAndUpdate({ _id: idOf(key) as never }, update, {
        upsert: true,
        returnDocument: 'after',
      });
      return Number(counter?.count) <= max;
    } catch (err) {
      // Two first hits can both try to insert.
      const duplicate = err instanceof Error && 'code' in err && err.code === 11000;
      if (!duplicate || attempt >= 3) throw err;
    }
  }
}

export async function enforce(...limits: Limit[]): Promise<void> {
  for (const limit of limits) {
    if (!(await countHit(limit))) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later');
    }
  }
}

/** Takes one hit back, for limits that count failures but must count before the check. */
export async function takeBackHit(key: string): Promise<void> {
  await RateModel.updateOne({ _id: idOf(key), count: { $gt: 0 } }, { $inc: { count: -1 } });
}

export async function clearLimit(key: string): Promise<void> {
  await RateModel.deleteOne({ _id: idOf(key) });
}

/** The address Express derived through the configured proxies; a forged header cannot change it. */
export const clientKey = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
