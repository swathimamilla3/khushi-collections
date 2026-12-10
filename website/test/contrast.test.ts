import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Colour = [number, number, number];
const read = (file: string) =>
  Object.fromEntries(
    [...readFileSync(file, 'utf8').matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(([, name, hex]) => [name ?? '', hex ?? '']),
  );
const website = read('src/shared/styles.css');
const admin = { ...website, ...read('../admin/src/admin.css') };

const rgb = (hex: string): Colour => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Colour;
/** What is seen of a colour with an opacity over another. */
const over = (top: Colour, opacity: number, under: Colour): Colour => top.map((c, i) => c * opacity + (under[i] ?? 0) * (1 - opacity)) as Colour;
const luminance = (colour: Colour) => {
  const [r = 0, g = 0, b = 0] = colour.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: Colour, b: Colour) => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
const of = (palette: Record<string, string>, name: string) => {
  const hex = palette[name];
  if (!hex) throw new Error(`no colour ${name}`);
  return rgb(hex);
};

// Text and what it stands on, as the pages and components use them.
const TEXT = [
  'dark/cream', 'dark/white', 'dark/line', 'muted/cream', 'muted/white', 'brown/white', 'brown/cream', 'button/white', 'button/cream', 'button/line', 'danger/white',
  'danger/cream', 'success/white', 'success/cream', 'white/button', 'white/dark', 'white/brown', 'white/danger', 'white/success', 'white/footer', 'footer/gold', 'footer/line', 'gold/footer',
  'line/footer', 'dark/gold',
];
// Outlines of controls, and the focus ring.
const SHAPES = ['brown/white', 'brown/cream', 'button/white', 'focus/white', 'focus/cream', 'focus/line', 'gold/footer', 'gold-deep/white', 'gold-deep/cream'];

describe.each([['the website', website, TEXT], ['the admin', admin, [...TEXT, 'white/navy', 'navy-muted/navy', 'white/brown', 'muted/admin-page', 'dark/admin-page', 'danger/admin-page']]] as const)(
  'contrast in %s',
  (_, palette, text) => {
    it.each(text)('text %s is at least 4.5', (pair) => {
      const [front = '', back = ''] = pair.split('/');
      expect(ratio(of(palette, front), of(palette, back))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(SHAPES)('shape %s is at least 3', (pair) => {
      const [front = '', back = ''] = pair.split('/');
      expect(ratio(of(palette, front), of(palette, back))).toBeGreaterThanOrEqual(3);
    });
  },
);

describe('see-through surfaces, whatever is behind them', () => {
  const opacityOf = (file: string, name: string) => {
    // The thinnest counts.
    const found = [...readFileSync(file, 'utf8').matchAll(new RegExp(`bg-${name}/([0-9]+)`, 'g'))].map((m) => Number(m[1]));
    if (found.length === 0) throw new Error(`no ${name} in ${file}`);
    return Math.min(...found) / 100;
  };
  const black: Colour = [0, 0, 0];
  const white: Colour = [255, 255, 255];

  it.each([['dark', 4.5], ['button', 4.5], ['muted', 4.5], ['focus', 3]] as const)('%s on the header', (name, least) => {
    const opacity = opacityOf('src/layout/Header.tsx', 'cream');
    for (const behind of [black, white]) expect(ratio(of(website, name), over(of(website, 'cream'), opacity, behind))).toBeGreaterThanOrEqual(least);
  });

  it.each([['white', 4.5]] as const)('%s on the hero controls', (name, least) => {
    const match = /control\s*=\s*['"][^'"]*bg-button\/([0-9]+)/.exec(readFileSync('src/home/HeroSlider.tsx', 'utf8'));
    if (!match) throw new Error('no hero control bg-button opacity');
    const opacity = Number(match[1]) / 100;
    for (const behind of [black, white]) expect(ratio(of(website, name), over(of(website, 'button'), opacity, behind))).toBeGreaterThanOrEqual(least);
  });
});
