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
import { TicketModel } from '../modules/support/ticket.model.js';

/** Creates missing indexes. Uniqueness rules depend on them. */
export async function ensureIndexes(): Promise<void> {
  const models = [
    AuditModel,
    AddressModel, CustomerModel, OtpModel, PhotoModel, RateModel, ResetModel, SessionModel,
    CartModel, CouponModel, CouponUseModel, MergeClaimModel, WelcomeMemoryModel, WishlistModel,
    OrderEmailModel, OrderModel, PaymentModel, RefundModel, ShippingMethodModel, WebhookEventModel,
    AdminModel, AttributeModel, CategoryModel, ProductModel, SkuModel, VariantModel, MediaAssetModel,
    StaticPageModel, AboutPageModel, BlogModel, FaqModel, NewsletterKeyModel, NewsletterSubscriberModel, TicketModel, ReviewModel,
  ];
  for (const model of models) await model.createIndexes();
}
