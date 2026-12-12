import { model, Schema, type Types } from 'mongoose';

/** One customer's Khushi Wallet. Keyed by the customer id. All amounts are whole paise. */
export interface Wallet {
  /** The customer. */
  _id: Types.ObjectId;
  /** Spendable balance in paise. */
  balance: number;
  /** The IST day (YYYY-MM-DD) the catch counter belongs to. */
  day: string;
  /** Gifts caught on `day`. Resets when the day changes. */
  caught: number;
  /** A short, capped log of recent movements, newest first. */
  history: { type: 'earn' | 'spend' | 'refund'; amount: number; at: Date; note: string }[];
}

const entry = {
  _id: false,
  type: { type: String, enum: ['earn', 'spend', 'refund'], required: true },
  amount: { type: Number, required: true },
  at: { type: Date, required: true },
  note: { type: String, default: '' },
};

const schema = new Schema<Wallet>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    balance: { type: Number, required: true, default: 0, min: 0 },
    day: { type: String, required: true, default: '' },
    caught: { type: Number, required: true, default: 0, min: 0 },
    history: { type: [entry], default: [] },
  },
  { timestamps: true },
);

export const WalletModel = model('Wallet', schema);
