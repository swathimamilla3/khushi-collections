import type { Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { WalletModel } from './wallet.model.js';

/** Festive gift-drop earning rules. Amounts in paise. */
export const DAILY_CATCH_LIMIT = 5;
const MIN_REWARD = 100; // ₹1
const MAX_REWARD = 2_000; // ₹20
const HISTORY_MAX = 25;

/** The current day in IST, as YYYY-MM-DD — the counter resets at local midnight. */
function istDay(now = new Date()): string {
  // en-CA renders as YYYY-MM-DD.
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export interface WalletView {
  /** Paise. */
  balance: number;
  caughtToday: number;
  remainingToday: number;
  dailyLimit: number;
}

function view(balance: number, caught: number): WalletView {
  return { balance, caughtToday: caught, remainingToday: Math.max(0, DAILY_CATCH_LIMIT - caught), dailyLimit: DAILY_CATCH_LIMIT };
}

/** Reads the wallet, resetting the day's catch counter if the day has rolled over. */
export async function getWallet(customer: Types.ObjectId): Promise<WalletView> {
  const today = istDay();
  const wallet = await WalletModel.findById(customer).lean();
  if (!wallet) return view(0, 0);
  const caught = wallet.day === today ? wallet.caught : 0;
  return view(wallet.balance, caught);
}

export interface CaughtGift extends WalletView {
  /** Paise added by this catch. */
  earned: number;
}

/** A whole-rupee random reward between ₹1 and ₹20 (in paise). */
function randomReward(): number {
  const rupees = 1 + Math.floor(Math.random() * 20); // 1..20
  return Math.min(MAX_REWARD, Math.max(MIN_REWARD, rupees * 100));
}

/**
 * Credits one caught gift, enforcing the per-day limit atomically. The amount is
 * decided here on the server — never trusted from the client.
 */
export async function catchGift(customer: Types.ObjectId): Promise<CaughtGift> {
  const today = istDay();
  const earned = randomReward();

  // Only credit when today's count is still below the limit. The filter makes the
  // limit race-safe: a second concurrent catch past the limit matches nothing.
  const sameDay = await WalletModel.findOneAndUpdate(
    { _id: customer, day: today, caught: { $lt: DAILY_CATCH_LIMIT } },
    {
      $inc: { balance: earned, caught: 1 },
      $push: { history: { $each: [{ type: 'earn', amount: earned, at: new Date(), note: 'Christmas gift' }], $position: 0, $slice: HISTORY_MAX } },
    },
    { new: true, lean: true },
  );
  if (sameDay) return { ...view(sameDay.balance, sameDay.caught), earned };

  // No row for today yet: either a new wallet, or the first catch after midnight.
  // upsert, resetting the counter to this single catch, but only if not already at today's limit.
  const rolled = await WalletModel.findOneAndUpdate(
    { _id: customer, $or: [{ day: { $ne: today } }, { caught: { $lt: DAILY_CATCH_LIMIT } }] },
    {
      $setOnInsert: { _id: customer },
      $set: { day: today, caught: 1 },
      $inc: { balance: earned },
      $push: { history: { $each: [{ type: 'earn', amount: earned, at: new Date(), note: 'Christmas gift' }], $position: 0, $slice: HISTORY_MAX } },
    },
    { new: true, upsert: true, lean: true },
  ).catch((err: unknown) => {
    // A concurrent upsert created the row first; fall through to the limit error below.
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000) return null;
    throw err;
  });
  if (rolled) return { ...view(rolled.balance, rolled.caught), earned };

  throw new AppError(429, 'WALLET_DAILY_LIMIT', `You have caught all ${DAILY_CATCH_LIMIT} gifts for today. Come back tomorrow!`);
}
