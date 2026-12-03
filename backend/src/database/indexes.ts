import { ResetModel } from '../modules/admins/password-reset.js';
import { SessionModel } from '../modules/auth/session.js';
import { AddressModel } from '../modules/customers/address.js';
import { CustomerModel } from '../modules/customers/customer.model.js';
import { OtpModel } from '../modules/customers/otp.js';
import { PhotoModel } from '../modules/customers/photo.js';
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
    AddressModel, CustomerModel, OtpModel, PhotoModel, RateModel, ResetModel, SessionModel,
    AdminModel, AttributeModel, CategoryModel, ProductModel, SkuModel, VariantModel, MediaAssetModel,
    StaticPageModel, AboutPageModel, BlogModel, FaqModel, NewsletterKeyModel, NewsletterSubscriberModel, TicketModel, ReviewModel,
  ];
  for (const model of models) await model.createIndexes();
}
