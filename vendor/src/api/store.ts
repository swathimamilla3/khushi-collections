import { apiRequest, isRecord, noContent, setCsrfToken } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export type StoreStatus = 'pending' | 'approved' | 'suspended';

export interface StoreAddress {
  line: string;
  city: string;
  state: string;
  pin: string;
}

export interface StorePayout {
  accountName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  pan: string;
  gst: string;
  aadhaar: string;
}

export const emptyPayout: StorePayout = {
  accountName: '',
  bankName: '',
  accountNumber: '',
  ifsc: '',
  pan: '',
  gst: '',
  aadhaar: '',
};

export interface Store {
  id: string;
  name: string;
  slug: string;
  company: string;
  description: string;
  email: string;
  phone: string;
  address: StoreAddress;
  payout: StorePayout;
  logoUrl: string;
  logoPublicId: string | null;
  bannerUrl: string;
  bannerPublicId: string | null;
  status: StoreStatus;
  statusNote: string;
  commissionBps: number;
  revision: number;
  createdAt: string;
}

function asStatus(value: unknown): StoreStatus {
  const s = asString(value);
  if (s === 'pending' || s === 'approved' || s === 'suspended') return s;
  throw unexpected();
}

export function parseStore(data: unknown): Store {
  const reader = new Reader(data);
  const address = reader.object('address', (a) => ({
    line: a.string('line'),
    city: a.string('city'),
    state: a.string('state'),
    pin: a.string('pin'),
  }));
  const rawPayout = (data as Record<string, unknown>).payout;
  const p = isRecord(rawPayout) ? rawPayout : {};
  const payoutField = (key: keyof StorePayout) => (typeof p[key] === 'string' ? (p[key] as string) : '');
  const payout: StorePayout = {
    accountName: payoutField('accountName'),
    bankName: payoutField('bankName'),
    accountNumber: payoutField('accountNumber'),
    ifsc: payoutField('ifsc'),
    pan: payoutField('pan'),
    gst: payoutField('gst'),
    aadhaar: payoutField('aadhaar'),
  };
  return {
    id: reader.string('id'),
    name: reader.string('name'),
    slug: reader.string('slug'),
    company: reader.string('company'),
    description: reader.string('description'),
    email: reader.string('email'),
    phone: reader.string('phone'),
    address,
    payout,
    logoUrl: reader.string('logoUrl'),
    logoPublicId: reader.nullable('logoPublicId', asString),
    bannerUrl: reader.string('bannerUrl'),
    bannerPublicId: reader.nullable('bannerPublicId', asString),
    status: asStatus((data as Record<string, unknown>).status),
    statusNote: reader.string('statusNote'),
    commissionBps: reader.number('commissionBps'),
    revision: reader.number('revision'),
    createdAt: reader.string('createdAt'),
  };
}

export interface SessionState {
  store: Store | null;
  csrfToken: string | null;
}

export function parseSession(data: unknown): SessionState {
  if (!isRecord(data)) throw unexpected();
  const reader = new Reader(data);
  return { store: reader.nullable('store', parseStore), csrfToken: reader.nullable('csrfToken', asString) };
}

export interface RegistrationInput {
  name: string;
  company: string;
  email: string;
  password: string;
  phone: string;
  address: StoreAddress;
  description: string;
  idToken?: string;
  code?: string;
}

export interface ProfileInput {
  name: string;
  company: string;
  phone: string;
  address: StoreAddress;
  payout: StorePayout;
  description: string;
  logoUrl: string;
  logoPublicId?: string;
  bannerUrl: string;
  bannerPublicId?: string;
  revision: number;
}

export const registerStore = (body: RegistrationInput) =>
  apiRequest('/vendor/auth/register', parseSession, { method: 'POST', body });

export const signInStore = (email: string, password: string) =>
  apiRequest('/vendor/auth/sign-in', parseSession, { method: 'POST', body: { email, password } });

export const signOutStore = () => apiRequest('/vendor/auth/sign-out', noContent, { method: 'POST' });

export const fetchStoreProfile = (signal?: AbortSignal) => apiRequest('/vendor/store', parseStore, { signal });

export const updateStoreProfile = (body: ProfileInput) =>
  apiRequest('/vendor/store', parseStore, { method: 'PUT', body });

export { setCsrfToken };
