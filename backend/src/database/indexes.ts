import { AuditModel } from '../modules/audit/audit.js';
import { ResetModel } from '../modules/admins/password-reset.js';
import { SessionModel } from '../modules/auth/session.js';
import { CartModel, MergeClaimModel, WishlistModel } from '../modules/cart/cart.model.js';
import { CouponModel, CouponUseModel, WelcomeMemoryModel } from '../modules/coupons/coupon.model.js';
import { AddressModel } from '../modules/customers/address.js';
import { CustomerModel } from '../modules/customers/customer.model.js';
import { OtpModel } from '../modules/customers/otp.js';
import { PhotoModel } from '../modules/customers/photo.js';
import { OrderEmailModel, OrderModel } from '../modules/orders/order.model.js';
import { PaymentModel, RefundModel, WebhookEventModel } from '../modules/payments/payment.model.js';
import { ShippingMethodModel } from '../modules/shipping/shipping.js';
import { RateModel } from '../modules/rate-limit/rate-limit.js';
import { AdminModel } from '../modules/admins/admin.js';
import { AttributeModel } from '../modules/catalogue/attribute.js';
import { CategoryModel } from '../modules/catalogue/category.model.js';
import { ProductModel, SkuModel, VariantModel } from '../modules/catalogue/product.model.js';
import { AboutPageModel, BlogModel, FaqModel, StaticPageModel } from '../modules/content/content.model.js';
import { MediaAssetModel } from '../modules/media/media.model.js';
import { NewsletterKeyModel, NewsletterSubscriberModel } from '../modules/newsletter/newsletter.model.js';
import { ReviewModel } from '../modules/reviews/review.model.js';
import { StoreModel } from '../modules/stores/store.model.js';
import { TicketModel } from '../modules/support/ticket.model.js';
import { TrackedLinkModel } from '../modules/tracking/tracking.model.js';

// Settings and the home page are found by their _id alone.
const MODELS = [
  AuditModel,
  AddressModel, CustomerModel, OtpModel, PhotoModel, RateModel, ResetModel, SessionModel,
  CartModel, CouponModel, CouponUseModel, MergeClaimModel, WelcomeMemoryModel, WishlistModel,
  OrderEmailModel, OrderModel, PaymentModel, RefundModel, ShippingMethodModel, WebhookEventModel,
  AdminModel, AttributeModel, CategoryModel, ProductModel, SkuModel, VariantModel, MediaAssetModel,
  StaticPageModel, AboutPageModel, BlogModel, FaqModel, NewsletterKeyModel, NewsletterSubscriberModel, TicketModel, ReviewModel,
  StoreModel, TrackedLinkModel,
];

/** Creates missing indexes. Uniqueness rules depend on them. */
export async function ensureIndexes(): Promise<void> {
  for (const model of MODELS) await model.createIndexes();
}

/** Collections without an index the code asks for. Their indexes may have another name. */
export async function missingIndexes(): Promise<string[]> {
  const missing: string[] = [];
  for (const model of MODELS) {
    const wanted = model.schema.indexes();
    if (wanted.length === 0) continue;
    // A collection that does not exist yet has none.
    const found = await model.collection.indexes().catch(() => []);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const complete = wanted.every(([keys, options]) =>
      found.some((f) => same(f.key, keys) && Boolean(f.unique) === Boolean(options.unique)),
    );
    if (!complete) missing.push(model.collection.name);
  }
  return missing;
}
