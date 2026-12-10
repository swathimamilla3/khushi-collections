import { type HydratedDocument, model, Schema, type Types } from 'mongoose';
import { moneyField } from './fields.js';

export const FLAGS = ['festive', 'trending', 'bestseller', 'new-arrival', 'weekend-sale', 'regular'] as const;
export type Flag = (typeof FLAGS)[number];
export const STATUSES = ['draft', 'active', 'inactive', 'archived'] as const;

/** Optional services sold with a product, for a fee from the settings. */
export const ADD_ONS = ['fallPico', 'underskirt'] as const;
export type AddOn = (typeof ADD_ONS)[number];

export interface ProductImage {
  url: string;
  alt: string;
  publicId?: string;
}

export interface Product {
  _id: Types.ObjectId;
  /** The store that owns and sells this product. Null only for legacy data before stores existed. */
  store: Types.ObjectId | null;
  name: string;
  slug: string;
  sku: string;
  brand: string;
  description: string;
  /** The deepest category. Its ancestors give the other levels, so they can never disagree. */
  category: Types.ObjectId | null;
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  images: ProductImage[];
  videoUrl?: string;
  /** Price and MRP of the cheapest variant, in paise. */
  price: number;
  mrp: number;
  taxRate?: number;
  flags: Flag[];
  addOns: AddOn[];
  tags: string[];
  seo: { title: string; description: string };
  status: (typeof STATUSES)[number];
  rating: { average: number; count: number };
  salesCount: number;
  searchText: string;
  revision: number;
  createdAt: Date;
  updatedAt?: Date;
}

const string = { type: String, default: '' };

const productSchema = new Schema<Product>(
  {
    store: { type: Schema.Types.ObjectId, ref: 'Store', default: null },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    sku: { type: String, required: true },
    brand: string,
    description: string,
    category: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    fabric: string,
    zariType: string,
    sareeLength: string,
    blouseLength: string,
    hasBlousePiece: { type: Boolean, required: true, default: false },
    images: [{ _id: false, url: { type: String, required: true }, alt: string, publicId: String }],
    videoUrl: String,
    price: moneyField,
    mrp: moneyField,
    taxRate: { type: Number, default: 0, min: 0, max: 28 },
    flags: [{ type: String, enum: FLAGS }],
    addOns: [{ type: String, enum: ADD_ONS }],
    tags: { type: [String], default: [] },
    seo: { title: string, description: string },
    status: { type: String, enum: STATUSES, required: true, default: 'draft' },
    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0, min: 0 },
    },
    salesCount: { type: Number, required: true, default: 0, min: 0 },
    searchText: { type: String, required: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
productSchema.index({ slug: 1 }, { unique: true });
productSchema.index({ sku: 1 }, { unique: true });
productSchema.index({ status: 1, createdAt: -1, _id: -1 });
productSchema.index({ status: 1, price: 1, _id: 1 });
productSchema.index({ status: 1, salesCount: -1, 'rating.count': -1, _id: -1 });
productSchema.index({ status: 1, category: 1, createdAt: -1, _id: -1 });
productSchema.index({ status: 1, category: 1, price: 1, _id: 1 });
productSchema.index({ status: 1, flags: 1, createdAt: -1, _id: -1 });
productSchema.index({ status: 1, tags: 1 });
productSchema.index({ store: 1, status: 1, createdAt: -1, _id: -1 });

export interface Variant {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  colour: { name: string; hex: string };
  size: string;
  sku: string;
  price: number;
  mrp: number;
  stock: number;
  image?: string;
  imagePublicId?: string;
  position: number;
}

const variantSchema = new Schema<Variant>(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    colour: { name: string, hex: string },
    size: string,
    sku: { type: String, required: true },
    price: moneyField,
    mrp: moneyField,
    stock: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'must be a whole number' },
    },
    image: String,
    imagePublicId: String,
    position: { type: Number, required: true },
  },
  { timestamps: true },
);
variantSchema.index({ sku: 1 }, { unique: true });
variantSchema.index({ product: 1, 'colour.name': 1, size: 1 }, { unique: true });
variantSchema.index({ product: 1, stock: 1 });

/** Reserves each SKU for one product across products and variants. */
interface SkuClaim {
  _id: string;
  product: Types.ObjectId;
}

const skuSchema = new Schema<SkuClaim>({
  _id: { type: String, required: true },
  product: { type: Schema.Types.ObjectId, required: true, index: true },
});

function rejectPriceAboveMrp(this: HydratedDocument<{ price: number; mrp: number }>) {
  if (this.price > this.mrp) this.invalidate('price', 'must not exceed the MRP');
}
productSchema.pre('validate', rejectPriceAboveMrp);
variantSchema.pre('validate', rejectPriceAboveMrp);

export const ProductModel = model('Product', productSchema);
export const VariantModel = model('Variant', variantSchema);
export const SkuModel = model('Sku', skuSchema);
