import type { ClientSession, Types } from 'mongoose';

export type ProductOrderCheck = (productId: Types.ObjectId, session?: ClientSession) => Promise<boolean>;

let checkProductInOrder: ProductOrderCheck = () => Promise.resolve(false);

/** Registers how orders (S07) report whether a product appears in past orders. */
export function setProductOrderCheck(check: ProductOrderCheck): () => void {
  const previous = checkProductInOrder;
  checkProductInOrder = check;
  return () => {
    checkProductInOrder = previous;
  };
}

export function isProductInOrder(productId: Types.ObjectId, session?: ClientSession): Promise<boolean> {
  return checkProductInOrder(productId, session);
}
