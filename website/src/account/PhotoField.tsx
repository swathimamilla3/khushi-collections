import { apiRequest, errorText, noContent } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { SafeImage } from '@shared/ui/SafeImage';
import { User } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { type Customer, useSessionUpdate } from './session';
import { shrinkPhoto } from './shrink-photo';

/** Saved as soon as it is chosen. */
export function PhotoField({ customer }: { customer: Customer }) {
  const update = useSessionUpdate();
  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
      void update.check();
    } finally {
      setBusy(false);
    }
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // So that choosing the same file again counts as a change.
    event.target.value = '';
    if (!file) return;
    void run(async () => {
      const photo = await shrinkPhoto(file);
      if (!photo) {
        setError('Choose a JPEG, PNG or WebP picture');
        return;
      }
      await apiRequest('/account/photo', noContent, { method: 'PUT', body: photo });
      setVersion((n) => n + 1);
      await update.customer((c) => ({ ...c, hasPhoto: true }));
    });
  };

  const remove = () =>
    run(async () => {
      await apiRequest('/account/photo', noContent, { method: 'DELETE' });
      await update.customer((c) => ({ ...c, hasPhoto: false }));
    });

  return (
    <div>
      <p className="mb-1 text-sm font-semibold">Photo (optional)</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-white text-muted">
          {customer.hasPhoto ? (
            <SafeImage src={`/api/v1/account/photo?v=${version}`} alt="Your profile" className="size-full object-cover" />
          ) : (
            <User aria-hidden />
          )}
        </div>
        <input ref={input} type="file" hidden aria-label="Photo" accept="image/jpeg,image/png,image/webp" onChange={choose} />
        <Button variant="secondary" loading={busy} onClick={() => input.current?.click()}>
          {customer.hasPhoto ? 'Change photo' : 'Add photo'}
        </Button>
        {customer.hasPhoto && (
          <Button variant="secondary" disabled={busy} onClick={() => void remove()}>
            Remove photo
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
