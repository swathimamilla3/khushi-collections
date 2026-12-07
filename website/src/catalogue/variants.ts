import type { Variant } from '../api/products';

export interface Option {
  key: string;
  label: string;
  hex: string | null;
  available: boolean;
  selected: boolean;
}

const NEUTRAL_SWATCH = '#D6CEC2';

const TEXTILE_COLOURS: Record<string, string> = {
  pink: '#E76F9E',
  'baby pink': '#F4C2C2',
  'blush pink': '#F2B8C6',
  'rani pink': '#D81B60',
  'hot pink': '#E91E63',
  magenta: '#C2185B',
  rose: '#D96B84',
  'dusty rose': '#C98A92',
  maroon: '#6A1229',
  burgundy: '#6E142D',
  wine: '#5B112B',
  crimson: '#A81C32',
  red: '#C62828',
  vermilion: '#D9381E',
  sindoor: '#C92A2A',
  coral: '#E86F5C',
  peach: '#F4A688',
  orange: '#E66C2C',
  saffron: '#F48C25',
  rust: '#B3472A',
  terracotta: '#C85A3A',
  yellow: '#EAB308',
  mustard: '#D49B1A',
  haldi: '#E2A71B',
  turmeric: '#DC9E18',
  lemon: '#F4DF4E',
  gold: '#D4AF37',
  golden: '#D4AF37',
  'antique gold': '#B5942E',
  champagne: '#EBD9B4',
  beige: '#DCCBB2',
  cream: '#F5EFE4',
  ivory: '#FAF5EB',
  'off white': '#F5F1E8',
  'off-white': '#F5F1E8',
  white: '#FFFFFF',
  silver: '#C4C7CE',
  grey: '#8C919B',
  gray: '#8C919B',
  charcoal: '#3A3E45',
  black: '#1F1B1D',
  green: '#2E7D32',
  emerald: '#0E7C5B',
  'bottle green': '#134E3A',
  pista: '#A8C686',
  mint: '#88C9A1',
  olive: '#6B7D3A',
  mehndi: '#6E7F2E',
  'parrot green': '#5CB82E',
  teal: '#147A78',
  peacock: '#0F6B7A',
  turquoise: '#22A6B3',
  cyan: '#1CA3B8',
  'sky blue': '#6CB4EE',
  blue: '#2563EB',
  'royal blue': '#1D4ED8',
  navy: '#1B2A4A',
  'navy blue': '#1B2A4A',
  indigo: '#312E81',
  purple: '#7E22CE',
  violet: '#6D28D9',
  plum: '#5A1834',
  mulberry: '#5A1834',
  lavender: '#E6E6FA',
  lilac: '#C8A2C8',
  mauve: '#B48395',
  brown: '#6F4E37',
  coffee: '#4B3621',
  copper: '#B87333',
  bronze: '#8C6239',
  sand: '#D8C3A5',
  taupe: '#9E8F82',
};

const HEX_IN_PARENS = /\s*\((#?[0-9a-fA-F]{3,8})\)\s*/g;

function cleanColourLabel(raw: string): string {
  return raw.replace(HEX_IN_PARENS, ' ').replace(/\s+/g, ' ').trim();
}

function resolveColourHex(rawName: string, apiHex?: string | null): string {
  const inlineMatch = /\((#?[0-9a-fA-F]{3,8})\)/.exec(rawName);
  if (inlineMatch?.[1]) {
    const h = inlineMatch[1];
    return h.startsWith('#') ? h : `#${h}`;
  }
  const clean = cleanColourLabel(rawName).toLowerCase();
  if (TEXTILE_COLOURS[clean]) return TEXTILE_COLOURS[clean];
  for (const [token, hex] of Object.entries(TEXTILE_COLOURS)) {
    if (clean.includes(token)) return hex;
  }
  if (apiHex && /^#[0-9a-fA-F]{6}$/.test(apiHex) && clean === '') return apiHex;
  return NEUTRAL_SWATCH;
}

const colourKey = (variant: Variant) => variant.colour?.name ?? '';
const unique = (values: string[]) => [...new Set(values)];
const inStock = (variant: Variant) => variant.stock > 0;

/** The variant named in the URL, else the first one in stock, else the first. */
export function pickVariant(variants: readonly Variant[], sku: string | null): Variant | undefined {
  return variants.find((v) => v.sku === sku) ?? variants.find(inStock) ?? variants[0];
}

/** Empty when the product has no colours to tell apart. */
export function colourOptions(variants: readonly Variant[], selected: Variant): Option[] {
  const keys = unique(variants.map(colourKey));
  if (keys.every((key) => key === '')) return [];
  return keys.map((key) => {
    const match = variants.find((v) => colourKey(v) === key);
    return {
      key,
      label: key ? cleanColourLabel(key) : 'Standard',
      hex: key ? resolveColourHex(key, match?.colour?.hex) : null,
      available: variants.some((v) => colourKey(v) === key && inStock(v)),
      selected: colourKey(selected) === key,
    };
  });
}

/** Sizes of the whole product; those missing or sold out in this colour are unavailable. */
export function sizeOptions(variants: readonly Variant[], selected: Variant): Option[] {
  const keys = unique(variants.map((v) => v.size));
  if (keys.every((key) => key === '')) return [];
  return keys.map((key) => ({
    key,
    label: key || 'One size',
    hex: null,
    available: variants.some(
      (v) => v.size === key && colourKey(v) === colourKey(selected) && inStock(v),
    ),
    selected: selected.size === key,
  }));
}

/** Keeps the size when that combination is in stock, else the first in stock of the colour. */
export function chooseColour(variants: readonly Variant[], selected: Variant, key: string): Variant {
  const candidates = variants.filter((v) => colourKey(v) === key && inStock(v));
  return candidates.find((v) => v.size === selected.size) ?? candidates[0] ?? selected;
}

export function chooseSize(variants: readonly Variant[], selected: Variant, size: string): Variant {
  return (
    variants.find((v) => v.size === size && colourKey(v) === colourKey(selected) && inStock(v)) ??
    selected
  );
}
