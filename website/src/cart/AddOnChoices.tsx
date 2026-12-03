import { formatMoney } from '@shared/money';
import { Checkbox } from '@shared/ui/Field';
import type { AddOn } from '../api/products';

interface Props {
  addOns: readonly AddOn[];
  chosen: readonly string[];
  currency?: string;
  disabled?: boolean;
  onChange: (chosen: string[]) => void;
}

export function AddOnChoices({ addOns, chosen, currency, disabled, onChange }: Props) {
  if (addOns.length === 0) return null;
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Add-ons, for each piece</legend>
      {addOns.map(({ id, label, fee }) => (
        <Checkbox
          key={id}
          label={`${label} (+${formatMoney(fee, currency)})`}
          checked={chosen.includes(id)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked ? [...chosen, id] : chosen.filter((other) => other !== id))}
        />
      ))}
    </fieldset>
  );
}
