import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';
import { type ImageData, parseImage, parseSummary, type ProductSummary } from './products';

export interface Slide {
  tagline: string;
  headline: string;
  text: string;
  background: ImageData | null;
  floating: ImageData[];
  buttons: { label: string; href: string }[];
}

/** `failed` sections could not be loaded by the server; the rest of the page still works. */
interface Loaded<T> {
  title: string;
  failed: boolean;
  items: T[];
}

export interface HomeCategory {
  name: string;
  slug: string;
  image: string | null;
  badge: string | null;
  offerText: string | null;
}

export interface HomeCategoriesSection extends Loaded<HomeCategory> {
  promoText: string;
  offerLabel: string;
  offerHref: string | null;
}

export interface HomeRow extends Loaded<ProductSummary> {
  flag: string;
}

export interface Block {
  title: string;
  text: string;
}

export interface Story extends Block {
  image: ImageData | null;
  steps: Block[];
}

export interface HomeData {
  slides: Slide[];
  prices: { title: string; limits: number[] } | null;
  categories: HomeCategoriesSection | null;
  rows: HomeRow[];
  story: Story | null;
  social: { title: string; entries: { image: ImageData; href: string }[] } | null;
  values: { title: string; items: Block[] } | null;
  newsletter: Block | null;
}

/** An https address or a path on this site, as the server also requires. */
function parseLink(value: unknown): string {
  const href = asString(value);
  if (!/^(https:\/\/|\/(?![/\\]))/.test(href)) throw unexpected();
  return href;
}

function required<T>(value: T | null): T {
  if (value === null) throw unexpected();
  return value;
}

const parseBlock = (value: unknown): Block => {
  const r = new Reader(value);
  return { title: r.string('title'), text: r.string('text') };
};

function parseSlide(value: unknown): Slide {
  const r = new Reader(value);
  return {
    tagline: r.string('tagline'),
    headline: r.string('headline'),
    text: r.string('text'),
    background: r.nullable('background', parseImage),
    floating: r.list('floating', parseImage),
    buttons: r.list('buttons', (item) => {
      const b = new Reader(item);
      return { label: b.string('label'), href: parseLink(b.string('href')) };
    }),
  };
}

const loaded = <T>(r: Reader, parse: (item: unknown) => T): Loaded<T> => ({
  title: r.string('title'),
  failed: r.string('status') !== 'ok',
  items: r.list('items', parse),
});

const parseCategory = (value: unknown): HomeCategory => {
  const r = new Reader(value);
  return {
    name: r.string('name'),
    slug: r.string('slug'),
    image: r.nullable('image', asString),
    badge: r.nullable('badge', asString),
    offerText: r.nullable('offerText', asString),
  };
};

function parseRow(value: unknown): HomeRow {
  const r = new Reader(value);
  return { flag: r.string('flag'), ...loaded(r, parseSummary) };
}

/** A section with an unexpected shape is left out instead of failing the page. */
function tolerant<T, F>(parse: () => T, fallback: F): T | F {
  try {
    return parse();
  } catch (error) {
    console.error('A home section was left out', error);
    return fallback;
  }
}

function parseHome(data: unknown): HomeData {
  const r = new Reader(data);
  const section = <T>(key: string, parse: (reader: Reader) => T) =>
    tolerant(() => r.nullable(key, (value) => parse(new Reader(value))), null);
  const each = <T>(key: string, parse: (item: unknown) => T) =>
    tolerant(() => r.list(key, (item) => tolerant(() => [parse(item)], [])).flat(), []);
  return {
    slides: each('slides', parseSlide),
    prices: section('prices', (p) => ({
      title: p.string('title'),
      limits: p.list('limits', (value) => {
        if (typeof value !== 'number') throw unexpected();
        return value;
      }),
    })),
    categories: section('categories', (c) => ({
      ...loaded(c, parseCategory),
      promoText: c.nullable('promoText', asString) ?? '',
      offerLabel: c.nullable('offerLabel', asString) ?? '',
      offerHref: c.nullable('offerHref', parseLink),
    })),
    rows: each('rows', parseRow),
    story: section('story', (s) => ({
      title: s.string('title'),
      text: s.string('text'),
      image: s.nullable('image', parseImage),
      steps: s.list('steps', parseBlock),
    })),
    social: section('social', (s) => ({
      title: s.string('title'),
      entries: s.list('entries', (item) => {
        const e = new Reader(item);
        return { image: required(e.nullable('image', parseImage)), href: parseLink(e.string('href')) };
      }),
    })),
    values: section('values', (v) => ({ title: v.string('title'), items: v.list('items', parseBlock) })),
    newsletter: section('newsletter', (n) => ({ title: n.string('title'), text: n.string('text') })),
  };
}

export const homeQuery = queryOptions({
  queryKey: ['home'],
  queryFn: ({ signal }) => apiRequest('/home', parseHome, { signal }),
  staleTime: 60_000,
});
