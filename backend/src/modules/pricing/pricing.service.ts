import type { ClientSession, Types } from 'mongoose';
import { offeredAddOns } from '../catalogue/add-ons.js';
import { type AddOn, ProductModel, VariantModel } from '../catalogue/product.model.js';
import { approvedStoreMatch } from '../catalogue/store-visibility.js';
import { type AddOnFees, pricingSettings } from '../settings/settings.js';
import { autoDiscounts, type CouponTerms, discountFor, type Fulfilment, shippingFor, taxFor, totalFor, walletRedeemable } from './rules.js';

/** What a customer may say about a line. Prices are never part of it. */
export interface LineChoice {
  variantId: string;
  quantity: number;
  addOns: AddOn[];
}

/** Why a line is not counted, or only in part. */
export type LineProblem = 'unavailable' | 'out-of-stock' | 'quantity';

function priceLine(
  choice: LineChoice,
  variants: Awaited<ReturnType<typeof loadVariants>>,
  products: Awaited<ReturnType<typeof loadProducts>>,
  fees: AddOnFees,
  held: ReadonlyMap<string, number>,
) {
  const variant = variants.find((v) => v._id.toHexString() === choice.variantId);
  const product = variant && products.find((p) => p._id.equals(variant.product));
  // Nothing is told about what is not public.
  if (!variant || !product) {
    return { ...choice, item: null, counted: 0, lineTotal: 0, problem: 'unavailable' as LineProblem };
  }
  const addOns = offeredAddOns(product, fees);
  const chosen = addOns.filter((a) => choice.addOns.includes(a.id));
  const stock = variant.stock + (held.get(choice.variantId) ?? 0);
  const counted = Math.min(choice.quantity, stock);
  const unit = variant.price + chosen.reduce((sum, a) => sum + a.fee, 0);
  const problem: LineProblem | null = stock === 0 ? 'out-of-stock' : counted < choice.quantity ? 'quantity' : null;
  return {
    ...choice,
    addOns: chosen.map((a) => a.id),
    item: {
      productId: product._id.toHexString(),
      name: product.name,
      slug: product.slug,
      sku: variant.sku,
      colour: variant.colour.name,
      size: variant.size,
      image: variant.image ?? product.images[0]?.url ?? null,
      price: variant.price,
      mrp: variant.mrp,
      stock,
      addOns,
    },
    counted,
    lineTotal: unit * counted,
    problem,
  };
}

export type PricedLine = ReturnType<typeof priceLine>;

const loadVariants = (ids: string[], session: ClientSession | null) =>
  VariantModel.find({ _id: { $in: ids } }).session(session).lean();

const loadProducts = async (ids: Types.ObjectId[], session: ClientSession | null) => {
  const storeMatch = await approvedStoreMatch();
  return ProductModel.find({ _id: { $in: ids }, status: 'active', ...storeMatch }, 'name slug images addOns store taxRate')
    .session(session)
    .lean();
};

export interface PriceOptions {
  /** Known once the customer chose it. Until then there is no shipping charge in the total. */
  fulfilment?: Fulfilment;
  session?: ClientSession;
  /** Pieces the buyer's own unpaid order holds back. */
  held?: ReadonlyMap<string, number>;
  /** Decides about the coupon when the subtotal is known. */
  coupon?: (subtotal: number) => Promise<CouponTerms | null> | CouponTerms | null;
  /** Signed-in customers get the silent 15% member discount. */
  member?: boolean;
  /** Khushi Wallet redemption: the balance available, and whether the customer chose to spend it. */
  wallet?: { balance: number; use: boolean };
}

/** The only place that prices a cart, for the cart page, checkout and orders. */
export async function priceCart(
  choices: readonly LineChoice[],
  { fulfilment, session, coupon, held = new Map(), member = false, wallet }: PriceOptions = {},
) {
  const db = session ?? null;
  // One after the other: a transaction cannot run two operations at once.
  const settings = await pricingSettings(db);
  const variants = await loadVariants(choices.map((c) => c.variantId), db);
  const products = await loadProducts(variants.map((v) => v.product), db);
  const lines = choices.map((choice) => priceLine(choice, variants, products, settings.addOnFees, held));

  let quantity = 0;
  let itemTotal = 0;
  let mrpTotal = 0;
  let subtotal = 0;
  for (const line of lines) {
    quantity += line.counted;
    subtotal += line.lineTotal;
    itemTotal += (line.item?.price ?? 0) * line.counted;
    mrpTotal += (line.item?.mrp ?? 0) * line.counted;
  }
  const terms = (await coupon?.(subtotal)) ?? null;
  const couponDiscount = terms ? discountFor(subtotal, terms) : 0;
  const { lines: discountLines, total: discount } = autoDiscounts(subtotal, couponDiscount, member, settings.promotions);
  const tax = taxFor(subtotal, settings.tax);
  const shipping = fulfilment ? shippingFor(fulfilment, quantity) : null;
  const preWalletTotal = totalFor({ subtotal, tax, shipping: shipping ?? 0, discount });
  const walletBalance = wallet?.balance ?? 0;
  const walletApplied = wallet?.use ? walletRedeemable(preWalletTotal, walletBalance) : 0;
  return {
    lines,
    quantity,
    summary: {
      mrpTotal,
      savings: mrpTotal - itemTotal,
      addOnTotal: subtotal - itemTotal,
      subtotal,
      discount,
      discountLines,
      walletBalance,
      walletApplied,
      tax: settings.tax.enabled ? { label: settings.tax.label, rate: settings.tax.rate, amount: tax } : null,
      shipping,
      total: preWalletTotal - walletApplied,
    },
  };
}

export type PricedCart = Awaited<ReturnType<typeof priceCart>>;
