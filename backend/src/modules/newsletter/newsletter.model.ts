import { model, Schema, type Types } from 'mongoose';

export type SubscriberStatus = 'pending' | 'subscribed' | 'unsubscribed';

export interface NewsletterSubscriber {
  _id: Types.ObjectId;
  email: string;
  status: SubscriberStatus;
  confirmTokenHash: string | null;
  confirmExpiresAt: Date | null;
  subscribedAt: Date | null;
}

const schema = new Schema<NewsletterSubscriber>(
  {
    email: { type: String, required: true },
    status: { type: String, enum: ['pending', 'subscribed', 'unsubscribed'], required: true, default: 'pending' },
    confirmTokenHash: { type: String, default: null },
    confirmExpiresAt: { type: Date, default: null },
    subscribedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ email: 1 }, { unique: true });
schema.index({ confirmTokenHash: 1 });

export const NewsletterSubscriberModel = model('NewsletterSubscriber', schema);

interface NewsletterKey {
  _id: string;
  secret: string;
}

const keySchema = new Schema<NewsletterKey>({
  _id: { type: String, required: true },
  secret: { type: String, required: true },
});

export const NewsletterKeyModel = model('NewsletterKey', keySchema);
