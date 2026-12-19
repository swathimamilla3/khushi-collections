import { BadgePercent } from 'lucide-react';
import { useOfferPrice } from '../../catalogue/offer';
import { formatMoney } from '../money';

interface Props {
  /** Amounts are in the smallest currency unit. */
  price: number;
  mrp?: number;
  currency?: string;
  /** Show the Ajio-style "Offer price" line projected from the Year End Sale bundle slabs. */
  showOffer?: boolean;
}

export function Price({ price, mrp, currency, showOffer = false }: Props) {
  const saving = mrp !== undefined && mrp > price ? Math.floor(((mrp - price) / mrp) * 100) : 0;
  // Hook runs always (cached); the line is rendered only when asked for and an offer applies.
  const offer = useOfferPrice(price);
  return (
    <span className="block space-y-0.5">
      {showOffer && offer !== null && (
        <span className="flex items-center gap-1 text-success">
          <BadgePercent aria-hidden className="size-4 shrink-0" />
          <span className="text-sm font-bold">Offer price {formatMoney(offer, currency)}</span>
        </span>
      )}
      <span className="flex items-baseline gap-x-1.5 whitespace-nowrap">
        <span className="text-base font-bold text-button">{formatMoney(price, currency)}</span>
        {mrp !== undefined && mrp > price && (
          <s className="text-xs text-muted">
            <span className="sr-only">MRP </span>
            {formatMoney(mrp, currency)}
          </s>
        )}
        {saving > 0 && (
          <span className="shrink-0 rounded-full bg-success/10 px-1.5 py-0.5 text-[0.65rem] font-semibold text-success">
            {saving}% off
          </span>
        )}
      </span>
    </span>
  );
}
