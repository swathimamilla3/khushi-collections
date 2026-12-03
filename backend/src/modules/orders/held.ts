import type { ClientSession, Types } from 'mongoose';
import { setProductOrderCheck } from '../catalogue/order-usage.js';
import { setProductPurchaseCheck } from '../reviews/purchase-check.js';
import { OrderModel } from './order.model.js';

/** Pieces this customer's own unpaid order holds back: for them they are still available. */
export async function heldBy(customer: Types.ObjectId, session: ClientSession | null = null): Promise<Map<string, number>> {
  const orders = await OrderModel.find({ customer, stock: 'reserved' }, 'lines.variant lines.quantity').session(session).lean();
  const held = new Map<string, number>();
  for (const { variant, quantity } of orders.flatMap((o) => o.lines)) {
    const id = variant.toHexString();
    held.set(id, (held.get(id) ?? 0) + quantity);
  }
  return held;
}

/** Whether an order of any kind, paid or not, names the product. Read inside the caller's transaction. */
export async function isProductInAnyOrder(productId: Types.ObjectId, session: ClientSession | null): Promise<boolean> {
  return (await OrderModel.exists({ 'lines.product': productId }).session(session)) !== null;
}

setProductOrderCheck((productId, session) => isProductInAnyOrder(productId, session ?? null));

/** Bought means delivered: somebody who has not held the product cannot review it. */
setProductPurchaseCheck(async (customer, product) => (await OrderModel.exists({ customer, 'lines.product': product, status: 'delivered' })) !== null);
