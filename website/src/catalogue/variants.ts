import type { Variant } from '../api/products';

export interface Option {
  key: string;
  label: string;
  hex: string | null;
  available: boolean;
  selected: boolean;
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
  return keys.map((key) => ({
    key,
    label: key || 'Standard',
    hex: variants.find((v) => colourKey(v) === key)?.colour?.hex ?? null,
    available: variants.some((v) => colourKey(v) === key && inStock(v)),
    selected: colourKey(selected) === key,
  }));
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
