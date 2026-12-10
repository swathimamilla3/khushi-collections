import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export type StoreStatus = 'pending' | 'approved' | 'suspended';

export const STORE_STATUS_FILTER = [
  { value: '', label: 'All stores' },
  { value: 'pending', label: 'Pending approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'suspended', label: 'Suspended' },
] as const;

export interface StoreAddress {
  line: string;
  city: string;
  state: string;
  pin: string;
}

export interface AdminStore {
  id: string;
  name: string;
  slug: string;
  company: string;
  description: string;
  email: string;
  phone: string;
  address: StoreAddress;
  logoUrl: string;
  bannerUrl: string;
  status: StoreStatus;
  statusNote: string;
  commissionBps: number;
  productCount: number;
  revision: number;
  createdAt: string;
  /** The readable sign-in password; only the store-detail endpoint returns it. */
  password: string;
}

export interface StoreListResponse {
  stores: AdminStore[];
  total: number;
  page: number;
  pageSize: number;
}

function asStatus(value: unknown): StoreStatus {
  const s = asString(value);
  if (s === 'pending' || s === 'approved' || s === 'suspended') return s;
  throw unexpected();
}

export function parseStore(data: unknown): AdminStore {
  const r = new Reader(data);
  const address = r.object('address', (a) => ({
    line: a.string('line'),
    city: a.string('city'),
    state: a.string('state'),
    pin: a.string('pin'),
  }));
  return {
    id: r.string('id'),
    name: r.string('name'),
    slug: r.string('slug'),
    company: r.string('company'),
    description: r.string('description'),
    email: r.string('email'),
    phone: r.string('phone'),
    address,
    logoUrl: r.string('logoUrl'),
    bannerUrl: r.string('bannerUrl'),
    status: asStatus((data as Record<string, unknown>).status),
    statusNote: r.string('statusNote'),
    commissionBps: r.number('commissionBps'),
    productCount: typeof (data as Record<string, unknown>).productCount === 'number' ? ((data as Record<string, unknown>).productCount as number) : 0,
    revision: r.number('revision'),
    createdAt: r.string('createdAt'),
    password: typeof (data as Record<string, unknown>).password === 'string' ? ((data as Record<string, unknown>).password as string) : '',
  };
}

function parseList(data: unknown): StoreListResponse {
  const r = new Reader(data);
  return {
    stores: r.list('stores', parseStore),
    total: r.number('total'),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
  };
}

export interface StoreListParams {
  status?: string;
  search?: string;
  page?: number;
}

export function fetchAdminStores(params: StoreListParams, signal?: AbortSignal) {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.search) sp.set('search', params.search);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return apiRequest(`/admin/stores${qs ? `?${qs}` : ''}`, parseList, signal ? { signal } : {});
}

export function fetchAdminStore(id: string, signal?: AbortSignal) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}`, parseStore, signal ? { signal } : {});
}

export interface StoreStats {
  totalProducts: number;
  activeProducts: number;
  soldAmount: number;
  soldPieces: number;
  soldOrders: number;
  soldToday: number;
  soldTodayPieces: number;
  soldTodayOrders: number;
}

function parseStoreStats(data: unknown): StoreStats {
  const r = new Reader(data);
  return {
    totalProducts: r.number('totalProducts'),
    activeProducts: r.number('activeProducts'),
    soldAmount: r.number('soldAmount'),
    soldPieces: r.number('soldPieces'),
    soldOrders: r.number('soldOrders'),
    soldToday: r.number('soldToday'),
    soldTodayPieces: r.number('soldTodayPieces'),
    soldTodayOrders: r.number('soldTodayOrders'),
  };
}

export function fetchStoreStats(id: string, signal?: AbortSignal) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/stats`, parseStoreStats, signal ? { signal } : {});
}

export interface CreateStoreInput {
  name: string;
  company?: string;
  email: string;
  password: string;
  phone: string;
  address: StoreAddress;
  description?: string;
}

export function createAdminStore(body: CreateStoreInput) {
  return apiRequest('/admin/stores', parseStore, { method: 'POST', body });
}

export function setStoreStatus(id: string, body: { status: StoreStatus; note?: string; revision: number }) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/status`, parseStore, { method: 'PUT', body });
}

export function setStoreCommission(id: string, body: { commissionBps: number; revision: number }) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/commission`, parseStore, { method: 'PUT', body });
}

export function setStoreBanner(id: string, body: { bannerUrl: string; bannerPublicId: string | null; revision: number }) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/banner`, parseStore, { method: 'PUT', body });
}

export function setStorePassword(id: string, body: { password: string; revision: number }) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/password`, parseStore, { method: 'PUT', body });
}

/** Starts a vendor session for the store (admin sign-in as the store), then the caller opens the vendor dashboard. */
export function loginToStore(id: string) {
  return apiRequest(`/admin/stores/${encodeURIComponent(id)}/login`, () => null, { method: 'POST', body: {} });
}
