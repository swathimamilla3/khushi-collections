import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { IconButton } from '@shared/ui/IconButton';
import { Price } from '@shared/ui/Price';
import { SafeImage } from '@shared/ui/SafeImage';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import type { CartLine } from '../api/cart';
import { productPath } from '../route-map';
import { AddOnChoices } from './AddOnChoices';

interface Props {
  line: CartLine;
  currency?: string;
  /** Presses do nothing meanwhile. Not disabled: that would take the focus away. */
  busy: boolean;
  onChange: (quantity: number, addOns: readonly string[]) => void;
  onRemove: () => void;
  onSetToStock: () => void;
}

export function CartLineCard({ line, currency, busy, onChange, onRemove, onSetToStock }: Props) {
  const { item, quantity, addOns, problem, seen, counted } = line;
  const name = item?.name ?? (seen?.name || 'Product');
  const options = item ? [item.colour, item.size].filter(Boolean).join(', ') : '';
  const label = options ? `${name}, ${options}` : name;
  const maximum = Math.min(item?.stock ?? 0, 999);
  const editable = item !== null && item.stock > 0;

  const disabledLine = problem === 'unavailable' || problem === 'out-of-stock';

  return (
    <li
      className={cx(
        'flex gap-4 rounded-3xl p-4 shadow-soft sm:p-5',
        disabledLine ? 'border border-dashed border-line bg-cream/60 opacity-80' : 'bg-white',
      )}
    >
      <SafeImage src={item?.image} alt="" className="h-28 w-20 shrink-0 rounded-2xl object-cover sm:h-36 sm:w-28" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-medium wrap-anywhere">
            {item ? (
              <Link to={`${productPath(item.slug)}?variant=${encodeURIComponent(item.sku)}`} className="inline-block py-1 hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          <IconButton label={`Remove ${label}`} aria-disabled={busy} onClick={onRemove} className="-mt-2 -mr-2">
            <Trash2 aria-hidden className="size-5" />
          </IconButton>
        </div>
        {options && <p className="text-sm text-muted wrap-anywhere">{options}</p>}
        {item && <p className="text-sm text-muted wrap-anywhere">SKU: {item.sku}</p>}
        {item && (
          <div className="mt-1">
            <Price price={item.price} mrp={item.mrp} currency={currency} />
          </div>
        )}
        {item && seen && seen.price !== item.price && (
          <p className="text-sm font-semibold text-brown">
            The price changed from {formatMoney(seen.price, currency)} to {formatMoney(item.price, currency)}.
          </p>
        )}
        {(problem === 'unavailable' || problem === 'out-of-stock') && (
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold text-danger">
              {problem === 'unavailable' ? 'No longer available. Excluded from totals.' : 'Out of stock. Excluded from totals.'}
            </p>
            <Button variant="secondary" aria-disabled={busy} onClick={onRemove} className="min-h-8 px-3 py-1 text-xs">
              Remove
            </Button>
          </div>
        )}
        {problem === 'quantity' && (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="font-semibold text-danger">
              Only {counted} left, so {counted} of {quantity} {counted === 1 ? 'is' : 'are'} counted.
            </p>
            <Button variant="secondary" aria-disabled={busy} onClick={onSetToStock}>
              Set to {counted}
            </Button>
          </div>
        )}
        {editable && (
          <>
            <AddOnChoices
              addOns={item.addOns}
              chosen={addOns}
              currency={currency}
              disabled={problem === 'quantity'}
              onChange={(chosen) => onChange(quantity, chosen)}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label={`Quantity of ${label}`} className="inline-flex items-center rounded-full border border-brown bg-white">
                <IconButton
                  label="Decrease quantity"
                  aria-disabled={busy || quantity <= 1}
                  onClick={() => quantity > 1 && onChange(Math.min(quantity - 1, maximum), addOns)}
                  className="aria-disabled:opacity-40"
                >
                  <Minus aria-hidden className="size-4" />
                </IconButton>
                <output aria-live="polite" className="min-w-8 text-center">
                  {quantity}
                </output>
                <IconButton
                  label="Increase quantity"
                  aria-disabled={busy || quantity >= maximum}
                  onClick={() => quantity < maximum && onChange(quantity + 1, addOns)}
                  className="aria-disabled:opacity-40"
                >
                  <Plus aria-hidden className="size-4" />
                </IconButton>
              </div>
              <p className="font-semibold">{formatMoney(line.lineTotal, currency)}</p>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
