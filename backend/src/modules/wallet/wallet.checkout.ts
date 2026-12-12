import { model, Schema, type ClientSession, type Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { WalletModel } from './wallet.model.js';

/**
 * One order's claim on a customer's wallet balance. The balance is deducted the moment the
 * hold is reserved (when the order is created); the hold records how much, so it can be
 * given back if the order is never paid, or kept once it is.
 */
interface WalletHold {
  /** The order. */
  _id: Types.ObjectId;
  customer: Types.ObjectId;
  /** Paise taken from the wallet for this order. */
  amount: number;
  state: 'reserved' | 'committed';
}

const holdSchema = new Schema<WalletHold>({
  _id: { type: Schema.Types.ObjectId, required: true },
  customer: { type: Schema.Types.ObjectId, required: true },
  amount: { type: Number, required: true },
  state: { type: String, enum: ['reserved', 'committed'], required: true },
});
holdSchema.index({ customer: 1 });

export const WalletHoldModel = model('WalletHold', holdSchema);

const HISTORY_MAX = 25;
const entry = (type: 'spend' | 'refund', amount: number, note: string) => ({
  $each: [{ type, amount, at: new Date(), note }],
  $position: 0,
  $slice: HISTORY_MAX,
});

/**
 * Sets aside `amount` paise from the customer's wallet for an order, inside the transaction that
 * creates it. Deducts the balance now. Asking again for the same order changes nothing.
 */
export async function reserveWallet(
  session: ClientSession,
  { order, customer, amount }: { order: Types.ObjectId; customer: Types.ObjectId; amount: number },
): Promise<void> {
  if (amount <= 0) return;
  if (await WalletHoldModel.findById(order).session(session).lean()) return; // already reserved for this order
  const taken = await WalletModel.updateOne(
    { _id: customer, balance: { $gte: amount } },
    { $inc: { balance: -amount }, $push: { history: entry('spend', amount, 'Order payment') } },
    { session },
  );
  if (taken.modifiedCount !== 1) {
    throw new AppError(409, 'WALLET_INSUFFICIENT', 'Your Khushi Wallet balance changed. Please review your bag and try again');
  }
  await WalletHoldModel.create([{ _id: order, customer, amount, state: 'reserved' }], { session });
}

/** The order was paid: the spent coins stay gone. Safe to repeat. */
export async function commitWallet(session: ClientSession, order: Types.ObjectId): Promise<void> {
  await WalletHoldModel.updateOne({ _id: order, state: 'reserved' }, { $set: { state: 'committed' } }, { session });
}

/** The order will not be paid: give the coins back. Safe to repeat; only a reserved hold returns anything. */
export async function releaseWallet(session: ClientSession, order: Types.ObjectId): Promise<void> {
  const hold = await WalletHoldModel.findOneAndDelete({ _id: order, state: 'reserved' }, { session }).lean();
  if (!hold || hold.amount <= 0) return;
  await WalletModel.updateOne(
    { _id: hold.customer },
    { $inc: { balance: hold.amount }, $push: { history: entry('refund', hold.amount, 'Order cancelled') } },
    { session },
  );
}

/**
 * A payment arrived after the reservation had ended and the coins were given back: take them again,
 * as far as the balance allows (the customer already paid the discounted total). Safe to repeat.
 */
export async function recordWalletSpend(
  session: ClientSession,
  { order, customer, amount }: { order: Types.ObjectId; customer: Types.ObjectId; amount: number },
): Promise<void> {
  if (amount <= 0) return;
  if (await WalletHoldModel.findById(order).session(session).lean()) {
    await commitWallet(session, order);
    return;
  }
  const wallet = await WalletModel.findById(customer).session(session).lean();
  const take = Math.max(0, Math.min(amount, wallet?.balance ?? 0));
  if (take > 0) {
    await WalletModel.updateOne(
      { _id: customer },
      { $inc: { balance: -take }, $push: { history: entry('spend', take, 'Order payment') } },
      { session },
    );
  }
  await WalletHoldModel.create([{ _id: order, customer, amount: take, state: 'committed' }], { session });
}

/** The paid order was refunded in full: give the spent coins back too. Safe to repeat. */
export async function returnWallet(session: ClientSession, order: Types.ObjectId): Promise<void> {
  const hold = await WalletHoldModel.findOneAndDelete({ _id: order, state: 'committed' }, { session }).lean();
  if (!hold || hold.amount <= 0) return;
  await WalletModel.updateOne(
    { _id: hold.customer },
    { $inc: { balance: hold.amount }, $push: { history: entry('refund', hold.amount, 'Order refunded') } },
    { session },
  );
}

onCustomerDeletion(async ({ _id }, session) => {
  await WalletHoldModel.deleteMany({ customer: _id }, { session });
  await WalletModel.deleteOne({ _id }, { session });
});
