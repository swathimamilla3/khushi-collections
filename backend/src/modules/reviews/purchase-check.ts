import type { Types } from 'mongoose';

export type ProductPurchaseCheck = (customerId: Types.ObjectId, productId: Types.ObjectId) => Promise<boolean>;

let checkPurchased: ProductPurchaseCheck = () => Promise.resolve(false);

/** Registers how orders (S07) report whether a customer has purchased a product. */
export function setProductPurchaseCheck(check: ProductPurchaseCheck): () => void {
  const previous = checkPurchased;
  checkPurchased = check;
  return () => {
    checkPurchased = previous;
  };
}

export function hasCustomerPurchasedProduct(
  customerId: Types.ObjectId,
  productId: Types.ObjectId,
): Promise<boolean> {
  return checkPurchased(customerId, productId);
}
