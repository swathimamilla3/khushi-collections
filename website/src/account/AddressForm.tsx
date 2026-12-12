import { errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Checkbox, Input, Select, Textarea } from '@shared/ui/Field';
import { type FormEvent, useState } from 'react';
import { type Address, type AddressInput, STATES, useSaveAddress } from './addresses';
import { LocateButton } from './LocateButton';
import { normalizeMobileInput, tenDigits } from './phone';

interface Props {
  customer: { phone: string; name: string };
  /** Null for a new address. */
  address: Address | null;
  /** Whether the server can look up a position. */
  canLocate?: boolean;
  onSaved: (address: Address) => void;
}

const stateOptions = [{ value: '', label: 'Choose a state' }, ...STATES.map((s) => ({ value: s, label: s }))];

type Errors = Partial<Record<keyof AddressInput, string>>;

function check(input: AddressInput): Errors {
  const errors: Errors = {};
  if (!input.recipient.trim()) errors.recipient = 'Enter the name of the recipient';
  if (!tenDigits(input.phone)) errors.phone = 'Enter a 10-digit Indian mobile number';
  if (!input.address.trim()) errors.address = 'Enter the address';
  if (!input.city.trim()) errors.city = 'Enter the city';
  if (!input.state) errors.state = 'Choose a state';
  if (!/^[1-9]\d{5}$/.test(input.pin.trim())) errors.pin = 'Enter a 6-digit PIN code';
  return errors;
}

export function AddressForm({ customer, address, canLocate = false, onSaved }: Props) {
  const save = useSaveAddress(customer.phone);
  const [input, setInput] = useState<AddressInput>(
    address ?? {
      recipient: customer.name, phone: customer.phone, address: '', city: '', state: '', pin: '', label: '', isDefault: false,
    },
  );
  const [errors, setErrors] = useState<Errors>({});

  const field = (key: Exclude<keyof AddressInput, 'isDefault'>) => ({
    value: input[key],
    error: errors[key],
    onChange: (event: { target: { value: string } }) => setInput({ ...input, [key]: event.target.value }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    const found = check(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    // Named one by one: the form also holds the id of the address it edits.
    const { recipient, phone, address: lines, city, state, pin, label, isDefault } = input;
    save.mutate(
      { id: address?.id ?? null, input: { recipient, phone, address: lines, city, state, pin, label, isDefault } },
      { onSuccess: onSaved },
    );
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      {canLocate && (
        // What the lookup did not find stays as it is.
        <LocateButton
          onFound={(place) =>
            setInput((now) => ({
              ...now,
              address: place.address || now.address,
              city: place.city || now.city,
              state: place.state || now.state,
              pin: place.pin || now.pin,
            }))
          }
        />
      )}
      <Input label="Recipient" autoComplete="name" maxLength={80} {...field('recipient')} />
      <Input
        label="Phone"
        type="tel"
        autoComplete="tel"
        maxLength={20}
        value={input.phone}
        onChange={(event) => setInput({ ...input, phone: normalizeMobileInput(event.target.value) })}
      />
      <Textarea label="Address" autoComplete="street-address" rows={3} maxLength={300} {...field('address')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="City" autoComplete="address-level2" maxLength={80} {...field('city')} />
        <Input label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} {...field('pin')} />
      </div>
      <Select label="State" autoComplete="address-level1" options={stateOptions} {...field('state')} />
      <Input label="Label (optional)" hint="For example Home or Work" maxLength={30} {...field('label')} />
      {address?.isDefault ? (
        <p className="text-sm text-muted">This is your default address. To change that, make another one the default.</p>
      ) : (
        <Checkbox
          label="Make this my default address"
          checked={input.isDefault}
          onChange={(event) => setInput({ ...input, isDefault: event.target.checked })}
        />
      )}
      {save.isError && (
        <p role="alert" className="text-danger">
          {errorText(save.error)}
        </p>
      )}
      <Button type="submit" loading={save.isPending}>
        Save address
      </Button>
    </form>
  );
}
