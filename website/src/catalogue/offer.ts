import { useQuery } from '@tanstack/react-query';
import { settingsQuery, type YearEndSlab } from '../api/store';

/**
 * The Ajio-style "offer price" for a single item, projected from the Year End Sale slabs.
 *
 * Basis (chosen by the store owner): the BIGGEST slab, divided. To reach that slab's
 * spend threshold with this item you need `units` of it; the slab's flat saving is then
 * split evenly across those units, and taken off this item's price. The result is a real,
 * achievable per-item price once the order reaches the slab at checkout — not a fake number.
 *
 * Returns null when there are no slabs, or the projected price is not meaningfully lower.
 */
export function offerPriceFor(price: number, slabs: readonly YearEndSlab[]): number | null {
  if (price <= 0 || slabs.length === 0) return null;
  // The biggest slab = the one with the highest spend threshold (best flat saving).
  const biggest = slabs.reduce((a, b) => (b.spend > a.spend ? b : a));
  const units = Math.max(1, Math.ceil(biggest.spend / price));
  const perUnitSave = biggest.save / units;
  // Round to whole rupees so the shown price is clean; never overstate the discount.
  const offer = price - Math.floor(perUnitSave / 100) * 100;
  // Only worth showing if it saves at least ₹1 and stays above zero.
  if (offer <= 0 || offer >= price) return null;
  return offer;
}

/** The projected bundle offer price for an item, or null when none applies. */
export function useOfferPrice(price: number): number | null {
  const settings = useQuery(settingsQuery);
  return offerPriceFor(price, settings.data?.yearEndSlabs ?? []);
}
