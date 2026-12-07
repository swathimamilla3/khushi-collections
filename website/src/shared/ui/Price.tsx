import { formatMoney } from '../money';

interface Props {
  /** Amounts are in the smallest currency unit. */
  price: number;
  mrp?: number;
  currency?: string;
}

export function Price({ price, mrp, currency }: Props) {
  const saving = mrp !== undefined && mrp > price ? Math.floor(((mrp - price) / mrp) * 100) : 0;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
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
    </p>
  );
}
