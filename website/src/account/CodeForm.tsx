import { errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { type FormEvent, useEffect, useState } from 'react';
import { FocusFirst } from './FocusFirst';

interface Props {
  waitSeconds: number;
  submitLabel: string;
  /** Answers how long to wait before sending again. */
  resend: () => Promise<number>;
  submit: (code: string) => Promise<void>;
}

export function CodeForm({ waitSeconds, submitLabel, resend, submit }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'submit' | 'resend' | null>(null);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(waitSeconds);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const run = async (kind: 'submit' | 'resend', work: () => Promise<void>) => {
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (/^\d{6}$/.test(code)) void run('submit', () => submit(code));
    else setError('Enter the 6-digit code');
  };

  const sendAgain = () =>
    run('resend', async () => {
      setWait(await resend());
      setCode('');
      setNotice('A new code was sent.');
    });

  return (
    <form noValidate onSubmit={onSubmit}>
      <FocusFirst>
        <Input
          label="Code"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          error={error}
        />
      </FocusFirst>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" loading={busy === 'submit'} disabled={busy !== null}>
          {submitLabel}
        </Button>
        <Button variant="secondary" loading={busy === 'resend'} disabled={wait > 0 || busy !== null} onClick={() => void sendAgain()}>
          {wait > 0 ? `Send again in ${wait} s` : 'Send again'}
        </Button>
      </div>
      <p role="status" className="mt-3 text-sm text-muted">
        {notice}
      </p>
    </form>
  );
}
