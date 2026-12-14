import mongoose from 'mongoose';
import type { Config } from '../../config/config.js';
import type { Logger } from '../../logger.js';
import type { Mailer } from '../email/mailer.js';
import { cleanupOrphanMedia } from '../media/media.service.js';
import type { StorageAdapter } from '../media/storage.js';
import { GatewayError, type PaymentGateway } from '../payments/gateway.js';
import { RefundModel, WebhookEventModel } from '../payments/payment.model.js';
import { handleEvent } from '../payments/webhook.js';
import { HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { sendNextEmail } from './emails.js';
import { type Order, OrderModel } from './order.model.js';
import { workOnRefund } from './refunds.js';
import { checkOrder } from './settle.js';
import { endReservation } from './stock.js';

export interface JobContext {
  config: Config;
  gateway: PaymentGateway;
  mailer: Mailer;
  storage?: StorageAdapter;
  logger: Logger;
}

const BATCH = 50;
/** Banks can report a payment for three days and uncollected money goes back after five. */
const CHECK_FOR_MS = 6 * 24 * HOUR;

function checkAgainIn(age: number): number {
  if (age < HOUR) return 2 * MINUTE;
  if (age < 6 * HOUR) return 15 * MINUTE;
  return age < 24 * HOUR ? HOUR : 6 * HOUR;
}

/**
 * Everything that must happen even when no browser or webhook comes back. Each item is claimed or changed
 * conditionally in the database, so any number of processes may run this at once.
 */
export async function runJobs(context: JobContext, now = new Date()): Promise<void> {
  const { config, gateway, mailer, logger } = context;
  const attempt = async (job: string, work: () => Promise<unknown>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      // Provider errors hold only a code. Others hold no payment data either.
      if (error instanceof GatewayError) logger.warn({ job, kind: error.kind, code: error.code }, 'payment provider problem, will retry');
      else logger.error({ job, err: error }, 'job failed, will retry');
    }
  };

  await attempt('webhooks', async () => {
    const events = await WebhookEventModel.find({ done: false, nextAt: { $lte: now } }, '_id').sort({ nextAt: 1 }).limit(BATCH).lean();
    for (const { _id } of events) await attempt('webhook', () => handleEvent(gateway, _id, now));
  });

  await attempt('checks', async () => {
    for (let n = 0; n < BATCH; n++) {
      const order = await claimCheck(now);
      if (!order) return;
      await attempt('check', () => checkOrder(gateway, order));
    }
  });

  await attempt('expiry', async () => {
    const orders = await OrderModel.find({ stock: 'reserved', paymentStatus: 'pending', expiresAt: { $lte: now } }).sort({ expiresAt: 1 }).limit(BATCH).lean();
    for (const order of orders) {
      // A last look, so that money that is already there finds its stock. Without an answer the hold ends anyway.
      await attempt('last check', () => checkOrder(gateway, order));
      await attempt('expire', () => mongoose.connection.transaction((session) => endReservation(session, order, 'expired')));
    }
  });

  await attempt('refunds', async () => {
    const due = await RefundModel.find({ status: { $in: ['requested', 'pending'] }, nextAt: { $lte: now } }, '_id').limit(BATCH).lean();
    for (const { _id } of due) await attempt('refund', () => workOnRefund(gateway, _id, now));
  });

  if (mailer.available) {
    await attempt('emails', async () => {
      for (let n = 0; n < BATCH; n++) if (!(await sendNextEmail(config, mailer, now))) return;
    });
  }
}

/** The next order to ask the provider about, already scheduled for its next time. */
async function claimCheck(now: Date): Promise<Order | null> {
  const due = await OrderModel.findOne({ nextCheckAt: { $lte: now } }).sort({ nextCheckAt: 1 }).lean();
  if (!due) return null;
  const age = now.getTime() - due.createdAt.getTime();
  const nextCheckAt = age > CHECK_FOR_MS ? null : new Date(now.getTime() + checkAgainIn(age));
  // Another process may have been faster; then this one just goes on with the next.
  const claimed = await OrderModel.updateOne({ _id: due._id, nextCheckAt: due.nextCheckAt }, { $set: { nextCheckAt } });
  return claimed.modifiedCount === 1 ? due : { ...due, gatewayOrder: null };
}

/** Runs the jobs again and again, never twice at once in this process. */
export function startJobs(context: JobContext, everyMs = 15_000): { stop: () => Promise<void> } {
  let running: Promise<void> = Promise.resolve();
  let busy = false;
  let lastMediaSweep = 0;
  const MEDIA_SWEEP_MS = 6 * HOUR;
  const timer = setInterval(() => {
    if (busy || mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return;
    busy = true;
    running = runJobs(context)
      .then(async () => {
        const now = Date.now();
        if (context.storage?.available && now - lastMediaSweep >= MEDIA_SWEEP_MS) {
          lastMediaSweep = now;
          try {
            const { removed } = await cleanupOrphanMedia(context.storage, 24 * HOUR, context.logger);
            if (removed > 0) context.logger.info({ removed }, 'orphan media cleaned up');
          } catch (error) {
            context.logger.error({ job: 'media-cleanup', err: error }, 'job failed, will retry');
          }
        }
      })
      .finally(() => {
        busy = false;
      });
  }, everyMs);
  return {
    stop: () => {
      clearInterval(timer);
      return running;
    },
  };
}
