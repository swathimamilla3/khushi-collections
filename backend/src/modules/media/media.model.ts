import { model, Schema, type Types } from 'mongoose';

export interface MediaAsset {
  _id: Types.ObjectId;
  publicId: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
}

const schema = new Schema<MediaAsset>(
  {
    publicId: { type: String, required: true },
    url: { type: String, required: true },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    bytes: { type: Number, required: true, min: 1 },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true },
);

schema.index({ publicId: 1 }, { unique: true });
schema.index({ createdAt: 1 });

export const MediaAssetModel = model('MediaAsset', schema);
