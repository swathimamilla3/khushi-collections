import type { ClientSession, Types } from 'mongoose';
import { ProductModel, VariantModel } from '../catalogue/product.model.js';
import { releaseCoupon } from '../coupons/coupon.service.js';
import { releaseWallet } from '../wallet/wallet.checkout.js';
import { type EmailKind, type Order, OrderEmailModel, type OrderLine, OrderModel, type PaymentStatus, type Status } from './order.model.js';

type Pieces = Pick<OrderLine, 'variant' | 'quantity'>;

/** Takes all lines or none, inside the caller's transaction. Never below zero, however many buy at once. */
export async function takeStock(session: ClientSession, lines: readonly Pieces[]): Promise<boolean> {
  const taken: Pieces[] = [];
  for (const line of lines) {
    const { variant, quantity } = line;
    const result = await VariantModel.updateOne({ _id: variant, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { session });
    if (result.modifiedCount !== 1) {
      await giveStockBack(session, taken);
      return false;
    }
    taken.push(line);
  }
  return true;
}

/** A variant that was deleted meanwhile has no stock to return to. */
export async function giveStockBack(session: ClientSession, lines: readonly Pieces[]): Promise<void> {
  for (const { variant, quantity } of lines) {
    await VariantModel.updateOne({ _id: variant }, { $inc: { stock: quantity } }, { session });
  }
}

/** Counts pieces sold, or not sold any more with -1. */
export async function countSales(session: ClientSession, lines: readonly OrderLine[], sign: 1 | -1): Promise<void> {
  for (const { product, quantity } of lines) {
    await ProductModel.updateOne(
      { _id: product, ...(sign < 0 ? { salesCount: { $gte: quantity } } : {}) },
      { $inc: { salesCount: sign * quantity } },
      { session, timestamps: false },
    );
  }
}

export const entry = (status: Status | null, payment: PaymentStatus, by: Types.ObjectId | null = null) => ({
  at: new Date(), status, payment, by,
});

/** Ends a reservation that was not paid. Safe to repeat: only the first time gives anything back. */
export async function endReservation(
  session: ClientSession,
  order: Pick<Order, '_id' | 'lines'>,
  closed: NonNullable<Order['closed']>,
  replacedBy: Types.ObjectId | null = null,
): Promise<boolean> {
  const ended = await OrderModel.updateOne(
    { _id: order._id, stock: 'reserved', paymentStatus: 'pending' },
    { $set: { stock: 'released', paymentStatus: 'failed', closed, replacedBy }, $push: { history: entry(null, 'failed') } },
    { session },
  );
  if (ended.modifiedCount !== 1) return false;
  await giveStockBack(session, order.lines);
  await releaseCoupon(session, order._id);
  await releaseWallet(session, order._id);
  return true;
}

export async function queueEmail(session: ClientSession, order: Types.ObjectId, kind: EmailKind): Promise<void> {
  await OrderEmailModel.updateOne(
    { _id: `${order.toHexString()}:${kind}` },
    { $setOnInsert: { order, kind, state: 'waiting', attempts: 0, nextAt: new Date() } },
    { upsert: true, session },
  );
}
