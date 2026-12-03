import { queryOptions } from '@tanstack/react-query';
import { apiRequest, isRecord } from '@shared/api/client';
import { unexpected } from '@shared/api/parse';
import type { CategoryNode, SocialNetwork } from '../store-data';

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function parseCategories(value: unknown): CategoryNode[] {
  if (!Array.isArray(value)) throw unexpected();
  return value.map((item: unknown) => {
    if (!isRecord(item) || typeof item.name !== 'string' || typeof item.slug !== 'string') {
      throw unexpected();
    }
    return { name: item.name, slug: item.slug, children: parseCategories(item.children) };
  });
}

export interface StoreSettings {
  tagline: string;
  description: string;
  searchHints: string[];
  social: Partial<Record<SocialNetwork, string>>;
  contact: { email: string; phone: string; address: string };
  logo: string | null;
  footerLogo: string | null;
  favicon: string | null;
}

function parseSettings(data: unknown): StoreSettings {
  if (!isRecord(data) || !isRecord(data.social) || !Array.isArray(data.searchHints)) throw unexpected();
  const social: StoreSettings['social'] = {};
  for (const key of ['instagram', 'youtube', 'whatsapp'] as const) {
    const url = text(data.social[key]);
    if (url.startsWith('https://')) social[key] = url;
  }
  const contact = isRecord(data.contact) ? data.contact : {};
  return {
    contact: { email: text(contact.email), phone: text(contact.phone), address: text(contact.address) },
    tagline: text(data.tagline),
    logo: text(data.logo) || null,
    footerLogo: text(data.footerLogo) || null,
    favicon: text(data.favicon) || null,
    description: text(data.description),
    searchHints: data.searchHints.filter((hint: unknown) => typeof hint === 'string'),
    social,
  };
}

const FIVE_MINUTES = 300_000;

export const categoriesQuery = queryOptions({
  queryKey: ['categories'],
  queryFn: ({ signal }) =>
    apiRequest('/categories', (data) => parseCategories(isRecord(data) ? data.items : null), { signal }),
  staleTime: FIVE_MINUTES,
});

export const settingsQuery = queryOptions({
  queryKey: ['settings'],
  queryFn: ({ signal }) => apiRequest('/settings/public', parseSettings, { signal }),
  staleTime: FIVE_MINUTES,
});
