/** Formats an integer amount in the smallest currency unit (paise for INR). */
export function formatMoney(minorUnits: number, currency = 'INR'): string {
  if (!Number.isSafeInteger(minorUnits)) throw new RangeError('Money must be a whole number');
  const digits =
    new Intl.NumberFormat('en-IN', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const scale = 10 ** digits;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: minorUnits % scale === 0 ? 0 : digits,
  }).format(minorUnits / scale);
}
