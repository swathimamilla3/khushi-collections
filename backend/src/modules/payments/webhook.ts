import { createHash } from 'node:crypto';
import express, { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../http/errors.js';
import { applyPayment, checkOrder } from '../orders/settle.js';
import { MINUTE } from '../rate-limit/rate-limit.js';
import { GatewayError, type PaymentGateway } from './gateway.js';
import { WebhookEventModel } from './payment.model.js';

const id = z.string().regex(/^[A-Za-z]+_[A-Za-z0-9]{1,64}$/);
const entity = <T extends z.ZodRawShape>(shape: T) => z.object({ entity: z.object(shape) }).optional();

/** Only ids are used. What happened is read from the provider, so a late or repeated event cannot undo anything. */
const eventInput = z.object({
  event: z.string().max(80),
  payload: z.object({
    payment: entity({ id, order_id: id.nullish() }),
    order: entity({ id }),
    refund: entity({ payment_id: id }),
  }),
});

const LEASE_MS = MINUTE;
const unreadable = () => new AppError(400, 'INVALID_WEBHOOK', 'The event could not be read');

/** Before every parser and guard: it needs the body exactly as it was signed, and comes from a server without session. */
export function webhookRoutes(gateway: PaymentGateway, limit: number): Router {
  const router = Router();
  router.post('/', express.raw({ type: () => true, limit, inflate: false }), async (req, res) => {
    const raw: unknown = req.body;
    const signature = req.get('x-razorpay-signature') ?? '';
    if (!Buffer.isBuffer(raw) || !gateway.isWebhookSignature(raw, signature)) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'The signature is not valid');
    }
    let json: unknown;
    try {
      json = JSON.parse(raw.toString('utf8'));
    } catch {
      throw unreadable();
    }
    const parsed = eventInput.safeParse(json);
    // Signed, but about something this store does not use. Refusing it would only make the provider repeat it.
    const event = parsed.success ? parsed.data : null;
    const { payment, order, refund } = event?.payload ?? {};
    const eventId = req.get('x-razorpay-event-id');
    const _id = eventId && /^[\w-]{1,100}$/.test(eventId) ? eventId : createHash('sha256').update(raw).digest('hex');
    if (event) {
      // Saved first, then answered: from here on it cannot be lost. The same id is taken once.
      await WebhookEventModel.updateOne(
        { _id },
        {
          $setOnInsert: {
            event: event.event,
            payment: payment?.entity.id ?? refund?.entity.payment_id ?? null,
            gatewayOrder: order?.entity.id ?? payment?.entity.order_id ?? null,
            done: false, attempts: 0, nextAt: new Date(),
          },
        },
        { upsert: true },
      );
    }
    // The provider waits five seconds, so the work comes after the answer.
    res.json({ received: true });
    if (!event) return;
    handleEvent(gateway, _id).catch((error: unknown) => {
      const reason = error instanceof GatewayError ? error.code : 'error';
      req.log.warn({ reason }, 'webhook will be handled again');
    });
  });
  return router;
}

/** One process at a time. When it fails or dies, a job takes the event again. */
export async function handleEvent(gateway: PaymentGateway, eventId: string, now = new Date()): Promise<void> {
  const event = await WebhookEventModel.findOneAndUpdate(
    { _id: eventId, done: false, nextAt: { $lte: now } },
    { $set: { nextAt: new Date(now.getTime() + LEASE_MS) }, $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!event) return;
  try {
    if (event.payment) await applyPayment(gateway, await gateway.fetchPayment(event.payment));
    else if (event.gatewayOrder) await checkOrder(gateway, { gatewayOrder: event.gatewayOrder });
  } catch (error) {
    // The provider does not know it: nothing will ever come of it.
    const hopeless = error instanceof GatewayError && error.kind === 'refused' && event.attempts >= 5;
    if (!hopeless) {
      const wait = Math.min(2 ** event.attempts, 60) * MINUTE;
      await WebhookEventModel.updateOne({ _id: eventId }, { $set: { nextAt: new Date(now.getTime() + wait) } });
      throw error;
    }
  }
  await WebhookEventModel.updateOne({ _id: eventId }, { $set: { done: true } });
}
