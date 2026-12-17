import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

function asNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw unexpected();
  return value;
}

export interface TrackingTotals {
  sent: number;
  opened: number;
  uniqueOpens: number;
  totalOpens: number;
  botOpens: number;
  conversions: number;
  conversionRate: number;
  revenue: number;
}

export interface TrackingRow {
  id: string;
  code: string;
  campaign: string;
  customerName: string;
  customerPhone: string;
  destinationPath: string;
  productSlug: string;
  openCount: number;
  botOpenCount: number;
  firstOpenAt: string | null;
  lastOpenAt: string | null;
  converted: boolean;
  convertedAt: string | null;
  orderId: string | null;
  orderNumber: string | null;
  orderAmount: number | null;
  createdAt: string;
}

export interface AdminTrackingResponse {
  currency: string;
  campaigns: string[];
  totals: TrackingTotals;
  items: TrackingRow[];
}

function parseTotals(r: Reader): TrackingTotals {
  return {
    sent: r.number('sent'),
    opened: r.number('opened'),
    uniqueOpens: r.number('uniqueOpens'),
    totalOpens: r.number('totalOpens'),
    botOpens: r.number('botOpens'),
    conversions: r.number('conversions'),
    conversionRate: r.number('conversionRate'),
    revenue: r.number('revenue'),
  };
}

function parseRow(data: unknown): TrackingRow {
  const r = new Reader(data);
  return {
    id: r.string('id'),
    code: r.string('code'),
    campaign: r.string('campaign'),
    customerName: r.string('customerName'),
    customerPhone: r.string('customerPhone'),
    destinationPath: r.string('destinationPath'),
    productSlug: r.string('productSlug'),
    openCount: r.number('openCount'),
    botOpenCount: r.number('botOpenCount'),
    firstOpenAt: r.nullable('firstOpenAt', asString),
    lastOpenAt: r.nullable('lastOpenAt', asString),
    converted: r.boolean('converted'),
    convertedAt: r.nullable('convertedAt', asString),
    orderId: r.nullable('orderId', asString),
    orderNumber: r.nullable('orderNumber', asString),
    orderAmount: r.nullable('orderAmount', asNumber),
    createdAt: r.string('createdAt'),
  };
}

export function parseAdminTracking(data: unknown): AdminTrackingResponse {
  const r = new Reader(data);
  return {
    currency: r.string('currency'),
    campaigns: r.list('campaigns', asString),
    totals: r.object('totals', parseTotals),
    items: r.list('items', parseRow),
  };
}

export function fetchAdminTracking(
  params: { campaign?: string; from?: string; to?: string },
  signal?: AbortSignal,
): Promise<AdminTrackingResponse> {
  const sp = new URLSearchParams();
  if (params.campaign) sp.set('campaign', params.campaign);
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  const qs = sp.toString();
  return apiRequest(`/admin/tracking${qs ? `?${qs}` : ''}`, parseAdminTracking, signal ? { signal } : {});
}
