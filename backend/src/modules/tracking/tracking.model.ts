import { model, Schema, type Types } from 'mongoose';

export interface TrackedLink {
  _id: Types.ObjectId;
  code: string;
  campaign: string;
  customerName: string;
  customerPhone: string;
  destinationPath: string;
  productSlug: string;
  /** Human opens only (bot/preview fetches are counted separately). */
  openCount: number;
  /** Bot/preview opens (e.g. WhatsApp link preview, facebookexternalhit). */
  botOpenCount: number;
  firstOpenAt: Date | null;
  lastOpenAt: Date | null;
  userAgents: string[];
  convertedAt: Date | null;
  orderId: Types.ObjectId | null;
  orderNumber: string | null;
  /** Order total in paise. */
  orderAmount: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TrackedLink>(
  {
    code: { type: String, required: true, trim: true },
    campaign: { type: String, required: true, trim: true },
    customerName: { type: String, default: '', trim: true },
    customerPhone: { type: String, default: '', trim: true },
    destinationPath: { type: String, required: true, default: '/', trim: true },
    productSlug: { type: String, default: '', trim: true },
    openCount: { type: Number, default: 0 },
    botOpenCount: { type: Number, default: 0 },
    firstOpenAt: { type: Date, default: null },
    lastOpenAt: { type: Date, default: null },
    userAgents: { type: [String], default: [] },
    convertedAt: { type: Date, default: null },
    orderId: { type: Schema.Types.ObjectId, default: null },
    orderNumber: { type: String, default: null },
    orderAmount: { type: Number, default: null },
  },
  { timestamps: true },
);

schema.index({ code: 1 }, { unique: true });
schema.index({ campaign: 1, createdAt: -1 });
schema.index({ customerPhone: 1, campaign: 1, productSlug: 1 });
schema.index({ createdAt: -1 });

export const TrackedLinkModel = model<TrackedLink>('TrackedLink', schema, 'trackedlinks');
