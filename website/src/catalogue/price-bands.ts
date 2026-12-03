/** Upper limits in rupees, as they appear in the URL. */
export const PRICE_BANDS = [199, 499, 699, 999, 1999, 2999, 4999, 9999] as const;

/** URL rupees to API paise. Returns null for anything but a whole positive amount. */
export function rupeesToPaise(rupees: string): number | null {
  if (!/^[0-9]{1,7}$/.test(rupees)) return null;
  const paise = Number(rupees) * 100;
  return paise > 0 ? paise : null;
}
