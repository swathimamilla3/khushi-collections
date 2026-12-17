import { apiRequest, isRecord } from '@shared/api/client';
import { Reader, unexpected } from '@shared/api/parse';

export interface Ga4Tile {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  pageViews: number;
}
export interface Ga4DayPoint {
  day: string;
  users: number;
}
export interface Ga4Page {
  path: string;
  title: string;
  views: number;
}
export interface Ga4Source {
  name: string;
  value: number;
}
export interface Analytics {
  configured: boolean;
  error: string | null;
  totals: Ga4Tile;
  days: Ga4DayPoint[];
  topPages: Ga4Page[];
  sources: Ga4Source[];
}

const ZERO: Ga4Tile = { activeUsers: 0, newUsers: 0, sessions: 0, pageViews: 0 };

function parseTotals(r: Reader): Ga4Tile {
  return {
    activeUsers: r.number('activeUsers'),
    newUsers: r.number('newUsers'),
    sessions: r.number('sessions'),
    pageViews: r.number('pageViews'),
  };
}
function parseDay(data: unknown): Ga4DayPoint {
  const r = new Reader(data);
  return { day: r.string('day'), users: r.number('users') };
}
function parsePage(data: unknown): Ga4Page {
  const r = new Reader(data);
  return { path: r.string('path'), title: r.string('title'), views: r.number('views') };
}
function parseSource(data: unknown): Ga4Source {
  const r = new Reader(data);
  return { name: r.string('name'), value: r.number('value') };
}

export function parseAnalytics(data: unknown): Analytics {
  if (!isRecord(data)) throw unexpected();
  if (data.configured !== true) return { configured: false, error: null, totals: ZERO, days: [], topPages: [], sources: [] };
  const r = new Reader(data);
  return {
    configured: true,
    error: typeof data.error === 'string' ? data.error : null,
    totals: r.object('totals', parseTotals),
    days: r.list('days', parseDay),
    topPages: r.list('topPages', parsePage),
    sources: r.list('sources', parseSource),
  };
}

export function fetchAnalytics(params: { from?: string; to?: string }, signal?: AbortSignal): Promise<Analytics> {
  const sp = new URLSearchParams();
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  const qs = sp.toString();
  return apiRequest(`/admin/analytics${qs ? `?${qs}` : ''}`, parseAnalytics, signal ? { signal } : {});
}
