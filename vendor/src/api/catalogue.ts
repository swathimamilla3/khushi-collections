import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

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

export interface VendorCategory {
  id: string;
  name: string;
  slug: string;
  level: CategoryLevel;
}

export interface ProductListItem {
  id: string;
  name: string;
  slug: string;
  sku: string;
  categoryName: string | null;
  price: number;
  mrp: number;
  status: ProductStatus;
  image: { url: string; alt: string } | null;
  totalStock: number;
  variantCount: number;
  revision: number;
  updatedAt: string;
}

export interface ProductListResponse {
  items: ProductListItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface ProductImage {
  url: string;
  alt: string;
  publicId?: string;
}

export interface Variant {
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

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  sku: string;
  brand: string;
  description: string;
  category: string | null;
  fabric: string;
  zariType: string;
  sareeLength: string;
  blouseLength: string;
  hasBlousePiece: boolean;
  images: ProductImage[];
  videoUrl: string | null;
  price: number;
  mrp: number;
  taxRate: number;
  flags: string[];
  tags: string[];
  status: ProductStatus;
  revision: number;
  inOrders: boolean;
  variants: Variant[];
}

const STATUS_SET = new Set<string>(PRODUCT_STATUSES.map((s) => s.value));
const LEVEL_SET = new Set<string>(['main', 'sub', 'child']);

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

function parseCategory(data: unknown): VendorCategory {
  const r = new Reader(data);
  return { id: r.string('id'), name: r.string('name'), slug: r.string('slug'), level: asLevel(r.string('level')) };
}

function parseListItem(data: unknown): ProductListItem {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    sku: r.string('sku'),
    categoryName: r.nullable('categoryName', asString),
    price: r.number('price'),
    mrp: r.number('mrp'),
    status: asStatus(r.string('status')),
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

function parseList(data: unknown): ProductListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', parseListItem),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseVariant(data: unknown): Variant {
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

function parseDetail(data: unknown): ProductDetail {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    sku: r.string('sku'),
    brand: r.string('brand'),
    description: r.string('description'),
    category: r.nullable('category', asString),
    fabric: r.string('fabric'),
    zariType: r.string('zariType'),
    sareeLength: r.string('sareeLength'),
    blouseLength: r.string('blouseLength'),
    hasBlousePiece: r.boolean('hasBlousePiece'),
    images: r.list('images', (img) => {
      const ir = new Reader(img);
      const publicId = ir.nullable('publicId', asString) ?? undefined;
      return { url: ir.string('url'), alt: ir.string('alt'), ...(publicId ? { publicId } : {}) };
    }),
    videoUrl: r.nullable('videoUrl', asString),
    price: r.number('price'),
    mrp: r.number('mrp'),
    taxRate: typeof (data as Record<string, unknown>).taxRate === 'number' ? ((data as Record<string, unknown>).taxRate as number) : 0,
    flags: Array.isArray((data as Record<string, unknown>).flags) ? r.list('flags', asString) : [],
    tags: r.list('tags', asString),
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

export async function uploadVendorMedia(file: File): Promise<UploadedMedia> {
  const body = file.type ? file : new Blob([file], { type: 'application/octet-stream' });
  return apiRequest('/vendor/media', parseMedia, { method: 'POST', body });
}

export interface ProductListParams {
  search?: string;
  status?: string;
  stock?: string;
  image?: string;
  sort?: string;
  page?: number;
}

export function fetchVendorProducts(params: ProductListParams, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (params.search) sp.set('search', params.search);
  if (params.status) sp.set('status', params.status);
  if (params.stock) sp.set('stock', params.stock);
  if (params.image) sp.set('image', params.image);
  if (params.sort) sp.set('sort', params.sort);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/vendor/products${qs ? `?${qs}` : ''}`, parseList, signal ? { signal } : {});
}

export function fetchVendorProduct(id: string, signal?: AbortSignal) {
  return apiRequest(`/vendor/products/${encodeURIComponent(id)}`, parseDetail, signal ? { signal } : {});
}

export function createVendorProduct(body: Record<string, unknown>) {
  return apiRequest('/vendor/products', parseDetail, { method: 'POST', body });
}

export function updateVendorProduct(id: string, body: Record<string, unknown>) {
  return apiRequest(`/vendor/products/${encodeURIComponent(id)}`, parseDetail, { method: 'PUT', body });
}

export function archiveVendorProduct(id: string, revision?: number) {
  return apiRequest(`/vendor/products/${encodeURIComponent(id)}/archive`, parseDetail, {
    method: 'POST',
    body: revision === undefined ? {} : { revision },
  });
}

export function updateVendorProductStatus(id: string, status: ProductStatus) {
  return apiRequest(`/vendor/products/${encodeURIComponent(id)}/status`, parseDetail, {
    method: 'PATCH',
    body: { status },
  });
}

export function deleteVendorProduct(id: string) {
  return apiRequest(
    `/vendor/products/${encodeURIComponent(id)}`,
    (data) => {
      const r = new Reader(data);
      const action = r.string('action');
      if (action !== 'archived' && action !== 'deleted') throw unexpected();
      return { action: action as 'archived' | 'deleted', id: r.string('id') };
    },
    { method: 'DELETE' },
  );
}

export interface VendorAttribute {
  id: string;
  name: string;
  values: string[];
}

export function fetchVendorCategories(signal?: AbortSignal) {
  return apiRequest(
    '/vendor/categories',
    (data) => new Reader(data).list('items', parseCategory),
    signal ? { signal } : {},
  );
}

export function createVendorCategory(body: { name: string; level: 'main' | 'sub'; parent: string | null }) {
  return apiRequest('/vendor/categories', parseCategory, { method: 'POST', body });
}

export function fetchVendorAttributes(signal?: AbortSignal) {
  return apiRequest(
    '/vendor/attributes',
    (data) =>
      new Reader(data).list('items', (item) => {
        const r = new Reader(item);
        return { id: r.string('id'), name: r.string('name'), values: r.list('values', asString) };
      }),
    signal ? { signal } : {},
  );
}
