import { importPKCS8, SignJWT } from 'jose';
import type { Config } from '../../config/config.js';

/**
 * Reads live traffic from Google Analytics 4 via the Data API, authenticating
 * with a service account. Everything is best-effort and read-only: when GA4 is
 * not configured, or Google is unreachable, callers get `configured: false` or
 * an error they can show without breaking the dashboard.
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const DATA_API = 'https://analyticsdata.googleapis.com/v1beta';

export interface Ga4Tile {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  pageViews: number;
}
export interface Ga4NamedCount {
  name: string;
  value: number;
}
export interface Ga4DayPoint {
  day: string; // YYYY-MM-DD
  users: number;
}
export interface Ga4Report {
  configured: true;
  totals: Ga4Tile;
  days: Ga4DayPoint[];
  topPages: { path: string; title: string; views: number }[];
  sources: Ga4NamedCount[];
}
export type Ga4Response = Ga4Report | { configured: false };

export function isGa4Configured(config: Config): boolean {
  const g = config.analytics.ga4;
  return Boolean(g.propertyId && g.clientEmail && g.privateKey);
}

// ---- access token (cached in memory until shortly before expiry) ----
let tokenCache: { token: string; expiresAt: number } | null = null;

async function getAccessToken(config: Config): Promise<string> {
  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt > now + 60_000) return tokenCache.token;

  const { clientEmail, privateKey } = config.analytics.ga4;
  const key = await importPKCS8(privateKey, 'RS256');
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(clientEmail)
    .setSubject(clientEmail)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) throw new Error(`GA4 token exchange failed (${res.status})`);
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) throw new Error('GA4 token exchange returned no access_token');
  tokenCache = { token: json.access_token, expiresAt: now + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

// ---- report (cached briefly per date range so dashboard reloads are cheap) ----
const reportCache = new Map<string, { at: number; value: Ga4Report }>();
const REPORT_TTL_MS = 5 * 60_000;

const numeric = (raw: string | undefined): number => {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};

// GA4 returns dates as YYYYMMDD; make them YYYY-MM-DD.
const dashDate = (ymd: string): string => (/^\d{8}$/.test(ymd) ? `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}` : ymd);

interface GaRow {
  dimensionValues?: { value?: string }[];
  metricValues?: { value?: string }[];
}
interface GaReport {
  rows?: GaRow[];
}

export async function getGa4Report(config: Config, range: { from: string; to: string }): Promise<Ga4Response> {
  if (!isGa4Configured(config)) return { configured: false };

  const from = range.from;
  const to = range.to;
  const cacheKey = `${from}|${to}`;
  const cached = reportCache.get(cacheKey);
  if (cached && Date.now() - cached.at < REPORT_TTL_MS) return cached.value;

  const token = await getAccessToken(config);
  const dateRanges = [{ startDate: from, endDate: to }];
  const requests = [
    // 0: totals
    { dateRanges, metrics: [{ name: 'activeUsers' }, { name: 'newUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }] },
    // 1: users by day
    { dateRanges, dimensions: [{ name: 'date' }], metrics: [{ name: 'activeUsers' }], orderBys: [{ dimension: { dimensionName: 'date' } }] },
    // 2: top pages
    {
      dateRanges,
      dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
      metrics: [{ name: 'screenPageViews' }],
      orderBys: [{ desc: true, metric: { metricName: 'screenPageViews' } }],
      limit: 8,
    },
    // 3: traffic sources (channel grouping)
    {
      dateRanges,
      dimensions: [{ name: 'sessionDefaultChannelGroup' }],
      metrics: [{ name: 'sessions' }],
      orderBys: [{ desc: true, metric: { metricName: 'sessions' } }],
      limit: 6,
    },
  ];

  const res = await fetch(`${DATA_API}/properties/${config.analytics.ga4.propertyId}:batchRunReports`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ requests }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`GA4 report failed (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  }
  const json = (await res.json()) as { reports?: GaReport[] };
  const reports = json.reports ?? [];
  const totalsRow = reports[0]?.rows?.[0]?.metricValues ?? [];
  const totals: Ga4Tile = {
    activeUsers: numeric(totalsRow[0]?.value),
    newUsers: numeric(totalsRow[1]?.value),
    sessions: numeric(totalsRow[2]?.value),
    pageViews: numeric(totalsRow[3]?.value),
  };
  const days: Ga4DayPoint[] = (reports[1]?.rows ?? []).map((row) => ({
    day: dashDate(row.dimensionValues?.[0]?.value ?? ''),
    users: numeric(row.metricValues?.[0]?.value),
  }));
  const topPages = (reports[2]?.rows ?? []).map((row) => ({
    path: row.dimensionValues?.[0]?.value ?? '',
    title: row.dimensionValues?.[1]?.value ?? '',
    views: numeric(row.metricValues?.[0]?.value),
  }));
  const sources: Ga4NamedCount[] = (reports[3]?.rows ?? []).map((row) => ({
    name: row.dimensionValues?.[0]?.value ?? '(unknown)',
    value: numeric(row.metricValues?.[0]?.value),
  }));

  const value: Ga4Report = { configured: true, totals, days, topPages, sources };
  reportCache.set(cacheKey, { at: Date.now(), value });
  return value;
}
