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
    <span className="block">
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-lg font-bold text-button">{formatMoney(price, currency)}</span>
        {mrp !== undefined && mrp > price && (
          <s className="text-sm text-muted">
            <span className="sr-only">MRP </span>
            {formatMoney(mrp, currency)}
          </s>
        )}
        {saving > 0 && (
          <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">{saving}% off</span>
        )}
      </span>
      {showOffer && offer !== null && (
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-sm font-bold text-success">
            Offer price {formatMoney(offer, currency)}
          </span>
          <span className="text-[0.7rem] text-muted">on bundle orders</span>
        </span>
      )}
    </span>
  );
}
