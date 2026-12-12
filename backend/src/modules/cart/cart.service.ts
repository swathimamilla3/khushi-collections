import { type ClientSession, Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { objectId } from '../catalogue/fields.js';
import { ADD_ONS } from '../catalogue/product.model.js';
import type { Coupon } from '../coupons/coupon.model.js';
import {
  type Buyer, checkCoupon, couponCode, type CouponCheck, type CouponProblem, PROBLEMS, tryCoupon,
} from '../coupons/coupon.service.js';
import { changeCustomerData } from '../customers/change.js';
import { onCustomerDeletion } from '../customers/customer.service.js';
import { heldBy } from '../orders/held.js';
import { type LineChoice, priceCart, type PriceOptions } from '../pricing/pricing.service.js';
import { HOUR } from '../rate-limit/rate-limit.js';
import { getWallet } from '../wallet/wallet.service.js';
import { type Cart, type CartLine, CartModel, MergeClaimModel } from './cart.model.js';
import { MAX_WISHES, mergeWishes } from './wishlist.service.js';

const MAX_LINES = 100;
const MAX_QUANTITY = 999;

// Anything else a client sends, such as a price, is dropped here.
const lineInput = z.object({
  variantId: objectId,
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  addOns: z.array(z.enum(ADD_ONS)).max(10).default([]).transform((ids) => [...new Set(ids)]),
});
const linesInput = z
  .array(lineInput)
  .max(MAX_LINES)
  .refine((lines) => new Set(lines.map((l) => l.variantId)).size === lines.length, 'must not repeat a variant');

const couponView = (code: string, coupon: Coupon | null, problem: CouponProblem | null) => ({
  code,
  description: coupon?.description ?? '',
  minOrder: coupon?.minOrder ?? 0,
  problem: problem && { code: problem, message: PROBLEMS[problem] },
});

/** A cart with what its coupon gives. */
export async function priced(
  choices: readonly LineChoice[],
  code: string | null,
  check: (subtotal: number) => Promise<CouponCheck>,
  options: Omit<PriceOptions, 'coupon'> = {},
) {
  let view: ReturnType<typeof couponView> | null = null;
  const coupon: PriceOptions['coupon'] = async (subtotal) => {
    if (code === null) return null;
    const result = await check(subtotal);
    view = couponView(code, result.coupon, result.problem);
    return result.problem === null ? result.coupon : null;
  };
  const cart = await priceCart(choices, { ...options, coupon });
  return { ...cart, coupon: view as ReturnType<typeof couponView> | null };
}

/** Prices what a guest keeps in the browser. Stores nothing. */
export async function priceGuestCart(input: unknown, guesser: string) {
  const data = validate(z.object({ lines: linesInput, coupon: couponCode.nullable().default(null) }), input);
  const code = data.coupon ?? '';
  return priced(data.lines, data.coupon, (subtotal) => tryCoupon({ code, subtotal, buyer: null }, guesser));
}

const idOf = (line: CartLine) => line.variant.toHexString();
export const choicesOf = (lines: readonly CartLine[]): LineChoice[] =>
  lines.map((l) => ({ variantId: idOf(l), quantity: l.quantity, addOns: l.addOns }));

export async function readCart(buyer: Buyer) {
  const cart = await CartModel.findById(buyer._id).lean();
  const lines = cart?.lines ?? [];
  const code = cart?.coupon ?? null;
  const wallet = await getWallet(buyer._id);
  // Accepted before, so checking it again is not a guess.
  const result = await priced(choicesOf(lines), code, (subtotal) => checkCoupon({ code: code ?? '', subtotal, buyer }), {
    held: await heldBy(buyer._id),
    member: true,
    wallet: { balance: wallet.balance, use: cart?.useWallet ?? false },
  });
  const seen = new Map(lines.map((l) => [idOf(l), l.seen]));
  return {
    ...result,
    useWallet: cart?.useWallet ?? false,
    lines: result.lines.map((line) => ({ ...line, seen: seen.get(line.variantId) ?? null })),
  };
}

/** Loads, changes and saves the cart as one step, after and before every other change of this customer. */
function changeCart(buyer: Buyer, change: (cart: Cart, session: ClientSession) => Promise<void> | void): Promise<void> {
  return changeCustomerData(buyer._id, async (session) => {
    const found = await CartModel.findById(buyer._id).session(session).lean();
    const cart: Cart = found ?? { _id: buyer._id, lines: [], coupon: null, useWallet: false };
    await change(cart, session);
    const { lines, coupon, useWallet } = cart;
    await CartModel.replaceOne({ _id: buyer._id }, { lines, coupon, useWallet }, { upsert: true, session });
  });
}

const lineOf = (cart: Cart, variantId: string) => cart.lines.find((l) => idOf(l) === variantId);

const notEnough = () => new AppError(409, 'NOT_ENOUGH_STOCK', 'There is not enough stock for that quantity');

/** Puts exactly this line into the cart, if the shop has it. */
async function put(cart: Cart, choice: LineChoice, session: ClientSession): Promise<void> {
  const held = await heldBy(cart._id, session);
  if (choice.quantity > MAX_QUANTITY) throw notEnough();
  const [line] = (await priceCart([choice], { session, held })).lines;
  if (!line?.item) throw new AppError(409, 'UNAVAILABLE', 'This product is not available');
  if (line.problem === 'out-of-stock') throw new AppError(409, 'OUT_OF_STOCK', 'This option is out of stock');
  if (line.problem) throw notEnough();
  const { quantity, addOns } = line;
  const existing = lineOf(cart, choice.variantId);
  if (existing) {
    Object.assign(existing, { quantity, addOns });
    return;
  }
  if (cart.lines.length >= MAX_LINES) throw new AppError(409, 'CART_FULL', 'Your bag is full');
  const seen = { name: line.item.name, price: line.item.price };
  cart.lines.push({ variant: new Types.ObjectId(choice.variantId), quantity, addOns, seen });
}

export async function addLine(buyer: Buyer, input: unknown): Promise<void> {
  const choice = validate(lineInput, input);
  await changeCart(buyer, (cart, session) => {
    const quantity = (lineOf(cart, choice.variantId)?.quantity ?? 0) + choice.quantity;
    return put(cart, { ...choice, quantity }, session);
  });
}

/** Safe to repeat. */
export async function setLine(buyer: Buyer, variantId: unknown, input: unknown): Promise<void> {
  const choice = validate(lineInput, { ...(typeof input === 'object' ? input : {}), variantId });
  await changeCart(buyer, (cart, session) => {
    if (!lineOf(cart, choice.variantId)) throw new AppError(404, 'LINE_NOT_FOUND', 'This product is not in your bag');
    return put(cart, choice, session);
  });
}

export async function removeLine(buyer: Buyer, variantId: unknown): Promise<void> {
  const id = validate(objectId, variantId);
  await changeCart(buyer, (cart) => {
    cart.lines = cart.lines.filter((l) => idOf(l) !== id);
  });
}

/** The customer has read that prices changed. */
export async function acceptPrices(buyer: Buyer): Promise<void> {
  await changeCart(buyer, async (cart, session) => {
    const { lines } = await priceCart(choicesOf(cart.lines), { session });
    for (const { variantId, item } of lines) {
      const stored = lineOf(cart, variantId);
      if (stored && item) stored.seen = { name: item.name, price: item.price };
    }
  });
}

export async function applyCoupon(buyer: Buyer, input: unknown): Promise<void> {
  const { code } = validate(z.object({ code: couponCode }), input);
  const cart = await CartModel.findById(buyer._id).lean();
  const { summary } = await priceCart(choicesOf(cart?.lines ?? []), { held: await heldBy(buyer._id) });
  const { problem } = await tryCoupon({ code, subtotal: summary.subtotal, buyer }, buyer._id.toHexString());
  if (problem !== null) {
    throw new AppError(problem === 'LIMITED' ? 429 : 409, `COUPON_${problem}`, PROBLEMS[problem]);
  }
  await changeCart(buyer, (current) => {
    current.coupon = code;
  });
}

export async function removeCoupon(buyer: Buyer): Promise<void> {
  await changeCart(buyer, (cart) => {
    cart.coupon = null;
  });
}

/** The customer turns spending their Khushi Wallet coins on this order on or off. */
export async function setUseWallet(buyer: Buyer, input: unknown): Promise<void> {
  const { use } = validate(z.object({ use: z.boolean() }), input);
  await changeCart(buyer, (cart) => {
    cart.useWallet = use;
  });
}

const mergeInput = z.object({
  /** Made by the browser together with what it merges. */
  id: z.uuid(),
  lines: linesInput.default([]),
  wishlist: z.array(objectId).max(MAX_WISHES).default([]),
  coupon: couponCode.nullable().default(null),
});

/**
 * Adds a guest's cart and wishlist to the customer's. The first time an id is seen decides: repeating the request,
 * from another tab or after a lost answer, changes nothing. Answers whether something did not fit.
 */
export async function mergeGuest(buyer: Buyer, input: unknown): Promise<{ reduced: boolean }> {
  const data = validate(mergeInput, input);
  const guesser = buyer._id.toHexString();
  const coupon = data.coupon && (await tryCoupon({ code: data.coupon, subtotal: 0, buyer }, guesser)).coupon;
  let reduced = false;
  await changeCart(buyer, async (cart, session) => {
    reduced = false; // the database may run this again
    if (await MergeClaimModel.exists({ _id: data.id }).session(session)) return;
    await MergeClaimModel.create([{ _id: data.id, expiresAt: new Date(Date.now() + 365 * 24 * HOUR) }], { session });
    if (coupon && cart.coupon === null) cart.coupon = coupon.code;

    const { lines } = await priceCart(data.lines, { session, held: await heldBy(buyer._id, session) });
    for (const { variantId, quantity, addOns, item } of lines) {
      if (!item) {
        reduced = true;
        continue;
      }
      const existing = lineOf(cart, variantId);
      const sum = (existing?.quantity ?? 0) + quantity;
      // A sold-out item stays in the cart, marked, as one piece.
      const next = Math.max(1, Math.min(sum, item.stock, MAX_QUANTITY));
      if (next < sum) reduced = true;
      if (existing) {
        existing.quantity = next;
      } else if (cart.lines.length < MAX_LINES) {
        const seen = { name: item.name, price: item.price };
        cart.lines.push({ variant: new Types.ObjectId(variantId), quantity: next, addOns, seen });
      } else {
        reduced = true;
      }
    }
    if (data.wishlist.length > 0) await mergeWishes(buyer._id, data.wishlist, session);
  });
  return { reduced };
}

onCustomerDeletion(async ({ _id }, session) => {
  await CartModel.deleteOne({ _id }, { session });
});
