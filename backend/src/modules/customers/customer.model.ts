import { model, Schema, type Types } from 'mongoose';

export const GENDERS = ['female', 'male', 'other'] as const;

export interface Customer {
  _id: Types.ObjectId;
  phone: string;
  name: string;
  email: string;
  age: number | null;
  gender: (typeof GENDERS)[number] | null;
  hasPhoto: boolean;
  blocked: boolean;
  /** Written by every address change, so concurrent changes conflict. */
  revision: number;
}

const schema = new Schema<Customer>(
  {
    phone: { type: String, required: true },
    name: { type: String, default: '' },
    email: { type: String, default: '' },
    age: { type: Number, default: null },
    gender: { type: String, enum: [...GENDERS, null], default: null },
    hasPhoto: { type: Boolean, default: false },
    blocked: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ phone: 1 }, { unique: true });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ blocked: 1, createdAt: -1, _id: -1 });

export const CustomerModel = model('Customer', schema);
