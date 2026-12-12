import { apiRequest, errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input, Select } from '@shared/ui/Field';
import { type FormEvent, type ReactNode, useState } from 'react';
import { type Customer, GENDERS, parseCustomerBody, useSessionUpdate } from './session';

interface Props {
  customer: Customer;
  submitLabel: string;
  onSaved: () => void;
  /** When given, a Cancel button is shown beside the submit button. */
  onCancel?: () => void;
  /** Shown between the fields and the button. */
  extra?: ReactNode;
}

const genderOptions = [
  { value: '', label: 'Prefer not to say' },
  ...GENDERS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) })),
];

type Errors = Partial<Record<'name' | 'email' | 'age', string>>;

export function ProfileForm({ customer, submitLabel, onSaved, onCancel, extra }: Props) {
  const update = useSessionUpdate();
  const [name, setName] = useState(customer.name);
  const [email, setEmail] = useState(customer.email);
  const [age, setAge] = useState(customer.age === null ? '' : String(customer.age));
  const [gender, setGender] = useState<string>(customer.gender ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    const years = age.trim() === '' ? null : Number(age);
    const mail = email.trim();
    if (name.trim() === '') found.name = 'Enter your name';
    if (mail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) found.email = 'Enter a valid email address';
    if (years !== null && !(Number.isInteger(years) && years >= 13 && years <= 120)) found.age = 'Enter an age from 13 to 120';
    setErrors(found);
    setFailure('');
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const body = { name: name.trim(), email: mail, age: years, gender: gender || null };
      const saved = await apiRequest('/account/profile', parseCustomerBody, { method: 'PUT', body });
      await update.customer(() => saved);
      onSaved();
    } catch (err) {
      setFailure(errorText(err));
      void update.check();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
      <Input label="Name" autoComplete="name" maxLength={80} required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <Input label="Email (optional)" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Age (optional)" inputMode="numeric" maxLength={3} value={age} onChange={(e) => setAge(e.target.value)} error={errors.age} />
        <Select label="Gender (optional)" options={genderOptions} value={gender} onChange={(e) => setGender(e.target.value)} />
      </div>
      {extra}
      {failure && (
        <p role="alert" className="text-danger">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
