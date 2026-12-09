import { describe, expect, it } from 'vitest';
import { paiseToRupeesInput, rupeesToPaise } from '../src/api/catalogue';

describe('vendor money helpers', () => {
  it('parses rupee strings into paise', () => {
    expect(rupeesToPaise('1')).toBe(100);
    expect(rupeesToPaise('1499')).toBe(149_900);
    expect(rupeesToPaise('1499.50')).toBe(149_950);
  });

  it('rejects invalid or out-of-range amounts', () => {
    expect(rupeesToPaise('')).toBeNull();
    expect(rupeesToPaise('0')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
    expect(rupeesToPaise('1.234')).toBeNull();
  });

  it('formats paise back into a rupee input value', () => {
    expect(paiseToRupeesInput(100)).toBe('1');
    expect(paiseToRupeesInput(149_950)).toBe('1499.50');
  });
});
