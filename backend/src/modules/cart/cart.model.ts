import { model, Schema, type Types } from 'mongoose';
import { type AddOn, ADD_ONS } from '../catalogue/product.model.js';

export interface CartLine {
  variant: Types.ObjectId;
  quantity: number;
  addOns: AddOn[];
  /** Shown when the product is gone, and to tell that the price changed. Never used to price anything. */
  seen: { name: string; price: number };
}

export interface Cart {
  /** The customer. */
  _id: Types.ObjectId;
  lines: CartLine[];
  coupon: string | null;
  /** Whether the customer chose to spend their Khushi Wallet coins on this order. */
  useWallet: boolean;
}

const schema = new Schema<Cart>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    lines: [
      {
        _id: false,
        variant: { type: Schema.Types.ObjectId, required: true },
        quantity: { type: Number, required: true, min: 1 },
        addOns: [{ type: String, enum: ADD_ONS }],
        seen: { name: { type: String, default: '' }, price: { type: Number, required: true } },
      },
    ],
    coupon: { type: String, default: null },
    useWallet: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const CartModel = model('Cart', schema);

export interface Wishlist {
  /** The customer. */
  _id: Types.ObjectId;
  /** Newest first. */
  products: Types.ObjectId[];
}

const wishlistSchema = new Schema<Wishlist>({
  _id: { type: Schema.Types.ObjectId, required: true },
  products: [Schema.Types.ObjectId],
});

export const WishlistModel = model('Wishlist', wishlistSchema);

/** A guest's cart that was merged: it is taken once, by one customer. Does not say by whom. */
interface MergeClaim {
  _id: string;
  expiresAt: Date;
}

const claimSchema = new Schema<MergeClaim>({
  _id: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
claimSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const MergeClaimModel = model('MergeClaim', claimSchema);
