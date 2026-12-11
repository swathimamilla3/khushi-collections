import { apiRequest, noContent } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export const PRODUCT_FLAGS = [
  { value: 'festive', label: 'Festive' },
  { value: 'trending', label: 'Trending' },
  { value: 'bestseller', label: 'Bestseller' },
  { value: 'new-arrival', label: 'New Arrival' },
  { value: 'weekend-sale', label: 'Weekend Sale' },
  { value: 'regular', label: 'Regular' },
] as const;

export type ProductFlag = (typeof PRODUCT_FLAGS)[number]['value'];

export const PRODUCT_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number]['value'];
export type CategoryLevel = 'main' | 'sub' | 'child';

export interface UploadedMedia {
  id: string;
  publicId: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  level: CategoryLevel;
  parent: string | null;
  parentName: string | null;
  image: string | null;
  imagePublicId: string | null;
  mobileBanner: string | null;
  mobileBannerPublicId: string | null;
  badge: string | null;
  offerText: string | null;
  order: number;
  active: boolean;
  revision: number;
  childCount: number;
  productCount: number;
}

export interface AdminAttribute {
  id: string;
  name: string;
  values: string[];
  revision: number;
}

export type ProductAddOn = 'fallPico' | 'underskirt';
/** Their fees are in the settings. */
export const PRODUCT_ADD_ONS: readonly { value: ProductAddOn; label: string }[] = [
  { value: 'fallPico', label: 'Fall & Pico' },
  { value: 'underskirt', label: 'Underskirt' },
];

export interface AdminProductListItem {
  id: string;
  name: string;
  slug: string;
  sku: string;
  category: string | null;
  categoryName: string | null;
  store: string | null;
  storeName: string | null;
  storeSlug: string | null;
  price: number;
  mrp: number;
  status: ProductStatus;
  flags: ProductFlag[];
  tags: string[];
  image: { url: string; alt: string } | null;
  totalStock: number;
  variantCount: number;
  revision: number;
  updatedAt: string;
}

export interface AdminProductListResponse {
  items: AdminProductListItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface AdminProductImage {
  url: string;
  alt: string;
  publicId?: string;
}

export interface AdminVariant {
  id: string;
  colour: { name: string; hex: string } | null;
  size: string;
  sku: string;
  price: number;
  mrp: number;
  stock: number;
  image: string | null;
  imagePublicId: string | null;
  position: number;
}

export interface AdminProductDetail {
  id: string;
  name: string;
  slug: string;
  sku: string;
  brand: string;
  description: string;
  category: string | null;
  categories: { id: string; name: string; slug: string; level: CategoryLevel }[];
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  images: AdminProductImage[];
  videoUrl: string | null;
  price: number;
  mrp: number;
  flags: ProductFlag[];
  addOns: ProductAddOn[];
  tags: string[];
  seo: { title: string; description: string };
  status: ProductStatus;
  revision: number;
  inOrders: boolean;
  variants: AdminVariant[];
}

const FLAG_SET = new Set<string>(PRODUCT_FLAGS.map((f) => f.value));
const STATUS_SET = new Set<string>(PRODUCT_STATUSES.map((s) => s.value));
const LEVEL_SET = new Set<string>(['main', 'sub', 'child']);

function asFlag(value: unknown): ProductFlag {
  const s = asString(value);
  if (!FLAG_SET.has(s)) throw unexpected();
  return s as ProductFlag;
}

function asAddOn(value: unknown): ProductAddOn {
  const found = PRODUCT_ADD_ONS.find((a) => a.value === value);
  if (!found) throw unexpected();
  return found.value;
}

function asStatus(value: unknown): ProductStatus {
  const s = asString(value);
  if (!STATUS_SET.has(s)) throw unexpected();
  return s as ProductStatus;
}

function asLevel(value: unknown): CategoryLevel {
  const s = asString(value);
  if (!LEVEL_SET.has(s)) throw unexpected();
  return s as CategoryLevel;
}

function parseMedia(data: unknown): UploadedMedia {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    publicId: r.string('publicId'),
    url: r.string('url'),
    width: r.number('width'),
    height: r.number('height'),
    bytes: r.number('bytes'),
  };
}

function parseCategory(data: unknown): AdminCategory {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    level: asLevel(r.string('level')),
    parent: r.nullable('parent', asString),
    parentName: r.nullable('parentName', asString),
    image: r.nullable('image', asString),
    imagePublicId: r.nullable('imagePublicId', asString),
    mobileBanner: r.nullable('mobileBanner', asString),
    mobileBannerPublicId: r.nullable('mobileBannerPublicId', asString),
    badge: r.nullable('badge', asString),
    offerText: r.nullable('offerText', asString),
    order: r.number('order'),
    active: r.boolean('active'),
    revision: r.number('revision'),
    childCount: r.nullable('childCount', (v) => (typeof v === 'number' ? v : 0)) ?? 0,
    productCount: r.nullable('productCount', (v) => (typeof v === 'number' ? v : 0)) ?? 0,
  };
}

function parseAttribute(data: unknown): AdminAttribute {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    values: r.list('values', asString),
    revision: r.number('revision'),
  };
}

function parseProductListItem(data: unknown): AdminProductListItem {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    sku: r.string('sku'),
    category: r.nullable('category', asString),
    categoryName: r.nullable('categoryName', asString),
    store: r.nullable('store', asString),
    storeName: r.nullable('storeName', asString),
    storeSlug: r.nullable('storeSlug', asString),
    price: r.number('price'),
    mrp: r.number('mrp'),
    status: asStatus(r.string('status')),
    flags: r.list('flags', asFlag),
    tags: r.list('tags', asString),
    image: r.nullable('image', (img) => {
      const ir = new Reader(img);
      return { url: ir.string('url'), alt: ir.string('alt') };
    }),
    totalStock: r.number('totalStock'),
    variantCount: r.number('variantCount'),
    revision: r.number('revision'),
    updatedAt: r.string('updatedAt'),
  };
}

function parseProductList(data: unknown): AdminProductListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', parseProductListItem),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseVariant(data: unknown): AdminVariant {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    colour: r.nullable('colour', (c) => {
      const cr = new Reader(c);
      return { name: cr.string('name'), hex: cr.string('hex') };
    }),
    size: r.string('size'),
    sku: r.string('sku'),
    price: r.number('price'),
    mrp: r.number('mrp'),
    stock: r.number('stock'),
    image: r.nullable('image', asString),
    imagePublicId: r.nullable('imagePublicId', asString),
    position: r.number('position'),
  };
}

function parseProductDetail(data: unknown): AdminProductDetail {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    sku: r.string('sku'),
    brand: r.string('brand'),
    description: r.string('description'),
    category: r.nullable('category', asString),
    categories: r.list('categories', (c) => {
      const cr = new Reader(c);
      return {
        id: cr.string('id'),
        name: cr.string('name'),
        slug: cr.string('slug'),
        level: asLevel(cr.string('level')),
      };
    }),
    fabric: r.string('fabric'),
    zariType: r.string('zariType'),
    sareeLength: r.string('sareeLength'),
    blouseLength: r.string('blouseLength'),
    hasBlousePiece: r.boolean('hasBlousePiece'),
    images: r.list('images', (img) => {
      const ir = new Reader(img);
      const publicId = ir.nullable('publicId', asString) ?? undefined;
      return {
        url: ir.string('url'),
        alt: ir.string('alt'),
        ...(publicId ? { publicId } : {}),
      };
    }),
    videoUrl: r.nullable('videoUrl', asString),
    price: r.number('price'),
    mrp: r.number('mrp'),
    flags: r.list('flags', asFlag),
    addOns: r.list('addOns', asAddOn),
    tags: r.list('tags', asString),
    seo: r.object('seo', (sr) => ({
      title: sr.string('title'),
      description: sr.string('description'),
    })),
    status: asStatus(r.string('status')),
    revision: r.number('revision'),
    inOrders: r.boolean('inOrders'),
    variants: r.list('variants', parseVariant),
  };
}

export function rupeesToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const paise = Math.round(Number(trimmed) * 100);
  if (!Number.isSafeInteger(paise) || paise < 1 || paise > 1_000_000_000) return null;
  return paise;
}

export function paiseToRupeesInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

export async function uploadAdminMedia(file: File): Promise<UploadedMedia> {
  const body = file.type ? file : new Blob([file], { type: 'application/octet-stream' });
  return apiRequest('/admin/media', parseMedia, { method: 'POST', body });
}

export interface ProductListParams {
  search?: string;
  category?: string;
  store?: string;
  status?: string;
  flag?: string;
  tag?: string;
  stock?: string;
  image?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: number;
}

export function fetchAdminProducts(params: ProductListParams, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (params.search) sp.set('search', params.search);
  if (params.category) sp.set('category', params.category);
  if (params.store) sp.set('store', params.store);
  if (params.status) sp.set('status', params.status);
  if (params.flag) sp.set('flag', params.flag);
  if (params.tag) sp.set('tag', params.tag);
  if (params.stock) sp.set('stock', params.stock);
  if (params.image) sp.set('image', params.image);
  if (params.minPrice) sp.set('minPrice', params.minPrice);
  if (params.maxPrice) sp.set('maxPrice', params.maxPrice);
  if (params.sort) sp.set('sort', params.sort);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/admin/products${qs ? `?${qs}` : ''}`, parseProductList, signal ? { signal } : {});
}

export function fetchAdminProduct(id: string, signal?: AbortSignal) {
  return apiRequest(`/admin/products/${encodeURIComponent(id)}`, parseProductDetail, signal ? { signal } : {});
}

export function createAdminProduct(body: Record<string, unknown>) {
  return apiRequest('/admin/products', parseProductDetail, { method: 'POST', body });
}

export function updateAdminProduct(id: string, body: Record<string, unknown>) {
  return apiRequest(`/admin/products/${encodeURIComponent(id)}`, parseProductDetail, { method: 'PUT', body });
}

export function setAdminProductStatus(id: string, body: { status: ProductStatus; revision: number }) {
  return apiRequest(`/admin/products/${encodeURIComponent(id)}/status`, parseProductDetail, { method: 'POST', body });
}

export function adjustAdminVariantStock(productId: string, variantId: string, delta: number) {
  return apiRequest(
    `/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`,
    (data) => {
      const r = new Reader(data);
      return { id: r.string('id'), stock: r.number('stock') };
    },
    { method: 'POST', body: { delta } },
  );
}

export function duplicateAdminProduct(id: string) {
  return apiRequest(`/admin/products/${encodeURIComponent(id)}/duplicate`, parseProductDetail, { method: 'POST' });
}

export function archiveAdminProduct(id: string, revision?: number) {
  return apiRequest(`/admin/products/${encodeURIComponent(id)}/archive`, parseProductDetail, {
    method: 'POST',
    body: revision === undefined ? {} : { revision },
  });
}

export function deleteAdminProduct(id: string) {
  return apiRequest(
    `/admin/products/${encodeURIComponent(id)}`,
    (data) => {
      const r = new Reader(data);
      const action = r.string('action');
      if (action !== 'archived' && action !== 'deleted') throw unexpected();
      return { action, id: r.string('id') };
    },
    { method: 'DELETE' },
  );
}

export function fetchAdminCategories(
  params: { level?: CategoryLevel; search?: string } = {},
  signal?: AbortSignal,
) {
  const sp = new URLSearchParams();
  if (params.level) sp.set('level', params.level);
  if (params.search) sp.set('search', params.search);
  const qs = sp.toString();
  return apiRequest(
    `/admin/categories${qs ? `?${qs}` : ''}`,
    (data) => new Reader(data).list('items', parseCategory),
    signal ? { signal } : {},
  );
}

export function createAdminCategory(body: Record<string, unknown>) {
  return apiRequest('/admin/categories', parseCategory, { method: 'POST', body });
}

export function updateAdminCategory(id: string, body: Record<string, unknown>) {
  return apiRequest(`/admin/categories/${encodeURIComponent(id)}`, parseCategory, { method: 'PUT', body });
}

export function deleteAdminCategory(id: string) {
  return apiRequest(`/admin/categories/${encodeURIComponent(id)}`, noContent, { method: 'DELETE' });
}

export function fetchAdminAttributes(search?: string, signal?: AbortSignal) {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  return apiRequest(
    `/admin/attributes${qs}`,
    (data) => new Reader(data).list('items', parseAttribute),
    signal ? { signal } : {},
  );
}

export function createAdminAttribute(body: { name: string; values: string[] }) {
  return apiRequest('/admin/attributes', parseAttribute, { method: 'POST', body });
}

export function updateAdminAttribute(id: string, body: { name: string; values: string[]; revision: number }) {
  return apiRequest(`/admin/attributes/${encodeURIComponent(id)}`, parseAttribute, { method: 'PUT', body });
}

export function deleteAdminAttribute(id: string) {
  return apiRequest(`/admin/attributes/${encodeURIComponent(id)}`, noContent, { method: 'DELETE' });
}
