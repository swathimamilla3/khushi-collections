export const COLOUR_HEX_MAP: Record<string, string> = {
  Black: '#181116',
  'Bottle Green': '#14532D',
  Brown: '#6B3E26',
  Cream: '#F5EFE4',
  'Emerald Green': '#0F4C3A',
  Gold: '#D6B44A',
  Green: '#15803D',
  Grey: '#6B7280',
  Lavender: '#C4B5FD',
  Magenta: '#CC0066',
  Maroon: '#7F1D1D',
  'Mehendi Green': '#4D7C0F',
  'Mustard Yellow': '#D49B27',
  'Navy Blue': '#1E3A8A',
  'Off White': '#FAF7F2',
  Orange: '#EA580C',
  'Parrot Green': '#5CB620',
  Peach: '#FDBA74',
  Pink: '#EC4899',
  Purple: '#6B21A8',
  'Rani Pink': '#E8266A',
  Red: '#C02121',
  'Royal Blue': '#0F2771',
  'Rust Orange': '#C2410C',
  'Sea Green': '#2E8B57',
  Silver: '#9CA3AF',
  'Sky Blue': '#38BDF8',
  'Teal Blue': '#008080',
  Turquoise: '#14B8A6',
  White: '#FFFFFF',
  Wine: '#58152F',
  Yellow: '#EAB308',
};

export const DEFAULT_COLOURS = Object.keys(COLOUR_HEX_MAP);

export const DEFAULT_SIZES = [
  'Free Size',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '3XL',
  'Blouse 32',
  'Blouse 34',
  'Blouse 36',
  'Blouse 38',
  '30',
  '32',
  '34',
  '36',
] as const;

export function buildOptionList(
  defaults: readonly string[],
  attributeValues: readonly string[],
  currentValue: string,
  emptyLabel: string,
): { value: string; label: string }[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const val of [...attributeValues, ...defaults, currentValue]) {
    const trimmed = val.trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      ordered.push(trimmed);
    }
  }
  return [{ value: '', label: emptyLabel }, ...ordered.map((v) => ({ value: v, label: v }))];
}

export function hexForColour(name: string, fallback = '#8C6246'): string {
  const key = Object.keys(COLOUR_HEX_MAP).find((k) => k.toLowerCase() === name.trim().toLowerCase());
  return key ? COLOUR_HEX_MAP[key]! : fallback;
}
