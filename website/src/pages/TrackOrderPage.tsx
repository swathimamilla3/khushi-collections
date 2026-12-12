import { apiRequest, errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { OrderHistory } from '../account/OrderHistory';
import { normalizeMobileInput, tenDigits } from '../account/phone';
import { parseTracked, STATUS_LABELS } from '../api/orders';
import { usePageTitle } from '../page-title';

export function TrackOrderPage() {
  usePageTitle('Track order');
  const [number, setNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ number?: string; phone?: string }>({});
  const result = useRef<HTMLHeadingElement>(null);
  const track = useMutation({
    mutationFn: (body: { number: string; phone: string }) => apiRequest('/orders/track', parseTracked, { method: 'POST', body }),
  });
  const found = track.data;
  useEffect(() => {
    if (found) result.current?.focus();
  }, [found]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (track.isPending) return;
    const next: typeof errors = {};
    if (!/^[0-9a-z]{12}$/i.test(number.replace(/[\s-]/g, ''))) next.number = 'Enter the 12 letters and digits of your order number';
    if (!tenDigits(phone)) next.phone = 'Enter a 10-digit Indian mobile number';
    setErrors(next);
    if (Object.keys(next).length === 0) track.mutate({ number: number.trim(), phone });
  };

  return (
    <div className="page-container max-w-2xl py-8">
      <h1 className="text-3xl font-semibold">Track order</h1>
      <p className="mt-2 text-muted">Use the order number and the phone number of the order.</p>
      <form noValidate onSubmit={submit} className="mt-6 space-y-4 rounded-3xl bg-white p-5 shadow-soft">
        <Input label="Order number" autoComplete="off" autoCapitalize="characters" maxLength={20} value={number} onChange={(e) => setNumber(e.target.value)} error={errors.number} />
        <Input label="Phone" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(normalizeMobileInput(e.target.value))} error={errors.phone} />
        {track.isError && (
          <p role="alert" className="text-danger">
            {errorText(track.error)}
          </p>
        )}
        <Button type="submit" loading={track.isPending}>
          Track
        </Button>
      </form>
      {found && (
        <section aria-labelledby="tracked" className="mt-6 rounded-3xl bg-white p-5 shadow-soft">
          <h2 id="tracked" ref={result} tabIndex={-1} className="text-xl font-semibold outline-none wrap-anywhere">
            {STATUS_LABELS[found.status]}
          </h2>
          <p className="text-muted wrap-anywhere">
            Order {found.number} · {found.fulfilment.name}
          </p>
          {found.tracking && <p className="mt-2 wrap-anywhere">Tracking number: {found.tracking}</p>}
          <div className="mt-4">
            <OrderHistory history={found.history} />
          </div>
        </section>
      )}
    </div>
  );
}
