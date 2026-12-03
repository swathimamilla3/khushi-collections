import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { isDuplicateKey } from '../../database/duplicates.js';
import { AppError, validate } from '../../http/errors.js';
import { audit } from '../audit/audit.js';
import { GatewayError, type GatewayRefund, type PaymentGateway } from '../payments/gateway.js';
import { PaymentModel, type Refund, RefundModel } from '../payments/payment.model.js';
import { MINUTE } from '../rate-limit/rate-limit.js';
import { OrderModel } from './order.model.js';
import { applyPayment } from './settle.js';
import { entry } from './stock.js';

const LEASE_MS = MINUTE;

const refundInput = z.object({
  /** What the administrator was shown: how much goes back, and how often it was tried. */
  amount: z.number().int().optional(),
  attempt: z.number().int().optional(),
});

const notRefundable = () => new AppError(409, 'NOT_REFUNDABLE', 'There is nothing to refund for this payment');

/**
 * Refunds all that is left of a payment. Safe to repeat: there is one refund for each payment, and the provider gets the
 * same key until it certainly refused. Only then may an administrator try again.
 */
export async function refundPayment(gateway: PaymentGateway, paymentId: string, admin: Types.ObjectId, input: unknown = {}) {
  const agreed = validate(refundInput, input ?? {});
  const payment = await PaymentModel.findById(paymentId).lean();
  if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'The payment does not exist');
  if (payment.status === 'refunded') return refundView(await RefundModel.findById(paymentId).lean());
  if (payment.status === 'authorized') {
    throw new AppError(409, 'NOT_CAPTURED', 'This money was not collected. The payment provider returns it by itself');
  }
  const amount = payment.amount - payment.amountRefunded;
  if (payment.status !== 'captured' || !payment.settled || amount <= 0) throw notRefundable();
  const earlier = await RefundModel.findById(paymentId).lean();
  // Asked for already, also by a request whose answer was lost.
  if (earlier && (earlier.status !== 'failed' || (agreed.attempt ?? earlier.attempt) !== earlier.attempt)) {
    await workOnRefund(gateway, paymentId);
    return refundView(await RefundModel.findById(paymentId).lean());
  }
  if ((agreed.amount ?? amount) !== amount) {
    throw new AppError(409, 'AMOUNT_CHANGED', 'The amount that is left changed. Please check it again');
  }
  if (gateway.kind === 'none') throw new AppError(503, 'PAYMENT_UNAVAILABLE', 'The payment provider is not set up');

  const request = () =>
    mongoose.connection.transaction(async (session) => {
      const now = new Date();
      const before = await RefundModel.findById(paymentId).session(session).lean();
      if (before && (before.status !== 'failed' || before.attempt !== earlier?.attempt)) return;
      if (before) {
        await RefundModel.updateOne(
          { _id: paymentId },
          { $set: { status: 'requested', amount, admin, error: null, gatewayRefund: null, nextAt: now }, $inc: { attempt: 1 } },
          { session },
        );
      } else {
        await RefundModel.create([{ _id: paymentId, order: payment.order, amount, status: 'requested', admin, nextAt: now }], { session });
      }
      await PaymentModel.updateOne({ _id: paymentId }, { $set: { refundDue: null } }, { session });
      await audit(session, admin, 'payment.refund', paymentId, { amount, attempt: (before?.attempt ?? 0) + 1 });
      const order = await OrderModel.findOne({ charge: paymentId, paymentStatus: 'paid' }).session(session).lean();
      if (!order) return;
      await OrderModel.updateOne(
        { _id: order._id },
        { $set: { paymentStatus: 'refund-pending' }, $push: { history: entry(order.status, 'refund-pending', admin) } },
        { session },
      );
    });
  try {
    await request();
  } catch (error) {
    // Two administrators at once: the other request stands.
    if (!isDuplicateKey(error)) throw error;
  }
  await workOnRefund(gateway, paymentId);
  return refundView(await RefundModel.findById(paymentId).lean());
}

export const refundView = (r: Refund | null) =>
  r && { payment: r._id, amount: r.amount, status: r.status, attempt: r.attempt, error: r.error };

/** Sends a refund, or asks how it went. One process at a time; any step may be repeated. */
export async function workOnRefund(gateway: PaymentGateway, paymentId: string, now = new Date()): Promise<void> {
  const refund = await RefundModel.findOneAndUpdate(
    { _id: paymentId, status: { $in: ['requested', 'pending'] }, nextAt: { $lte: now } },
    { $set: { nextAt: new Date(now.getTime() + LEASE_MS) } },
    { returnDocument: 'after' },
  ).lean();
  if (!refund) return;
  let result: GatewayRefund | null;
  try {
    result = refund.status === 'requested' ? await send(gateway, refund) : await findRefund(gateway, refund);
  } catch (error) {
    if (!(error instanceof GatewayError) || error.kind === 'uncertain') throw error;
    await refused(gateway, refund, error.code);
    return;
  }
  if (!result) return;
  if (result.status === 'failed') {
    await refused(gateway, refund, 'REFUND_FAILED');
    return;
  }
  await RefundModel.updateOne(
    { _id: refund._id, attempt: refund.attempt, status: { $in: ['requested', 'pending'] } },
    { $set: { status: 'pending', gatewayRefund: result.id, error: null } },
  );
  // The payment itself says whether the money went back.
  if (result.status === 'processed') await applyPayment(gateway, await gateway.fetchPayment(refund._id));
}

async function send(gateway: PaymentGateway, refund: Refund): Promise<GatewayRefund | null> {
  try {
    return await gateway.refund({ paymentId: refund._id, amount: refund.amount, key: `refund-${refund._id}-${refund.attempt}` });
  } catch (error) {
    if (!(error instanceof GatewayError && error.kind === 'duplicate')) throw error;
    return findRefund(gateway, refund);
  }
}

async function findRefund(gateway: PaymentGateway, refund: Refund): Promise<GatewayRefund | null> {
  const all = await gateway.fetchRefunds(refund._id);
  return (
    all.find((r) => r.id === refund.gatewayRefund) ??
    all.find((r) => r.amount === refund.amount && r.status !== 'failed') ??
    null
  );
}

async function refused(gateway: PaymentGateway, refund: Refund, code: string): Promise<void> {
  // Perhaps the money already went back another way.
  const payment = await gateway.fetchPayment(refund._id);
  await applyPayment(gateway, payment);
  if (payment.status === 'refunded') return;
  await RefundModel.updateOne(
    { _id: refund._id, attempt: refund.attempt, status: { $in: ['requested', 'pending'] } },
    { $set: { status: 'failed', error: code } },
  );
}
