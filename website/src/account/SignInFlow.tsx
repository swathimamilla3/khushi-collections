import { apiRequest, errorText } from '@shared/api/client';
import { type SignInConfig, usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useToast } from '@shared/ui/toast-context';
import { type FormEvent, useState } from 'react';
import { type CodeSender, createCodeSender } from './code-sender';
import { CodeForm } from './CodeForm';
import { FocusFirst } from './FocusFirst';
import { showPhone, tenDigits } from './phone';
import { PhotoField } from './PhotoField';
import { ProfileForm } from './ProfileForm';
import { type Customer, parseSession, useSession, useSessionUpdate } from './session';

/** Number, then code, then (the first time) the profile. */
export function SignInFlow({ onDone }: { onDone: () => void }) {
  const config = usePublicConfig();
  const session = useSession();
  // Not before both are known, so that a signed-in customer is not asked again.
  if (config.isPending || session.isPending) return <p role="status">Loading…</p>;
  if (!config.data || !session.data) {
    const retry = () => {
      void config.refetch();
      void session.refetch();
    };
    return (
      <div role="alert">
        <p>Sign-in could not be loaded.</p>
        <Button onClick={retry} className="mt-5">
          Try again
        </Button>
      </div>
    );
  }
  if (session.data.customer) return <SignedIn customer={session.data.customer} onDone={onDone} />;
  if (config.data.signIn.provider === 'none') {
    return <p>Sign-in is unavailable at the moment. Please try again later.</p>;
  }
  return <PhoneSignIn config={config.data.signIn} onDone={onDone} />;
}

function SignedIn({ customer, onDone }: { customer: Customer; onDone: () => void }) {
  if (customer.name === '') {
    return (
      <>
        <p className="mb-4">You are signed in. Tell us a little about yourself.</p>
        <FocusFirst>
          <ProfileForm customer={customer} submitLabel="Save" onSaved={onDone} extra={<PhotoField customer={customer} />} />
        </FocusFirst>
      </>
    );
  }
  return (
    <>
      <p className="wrap-anywhere">You are signed in as {customer.name}.</p>
      <Button onClick={onDone} className="mt-5">
        Continue
      </Button>
    </>
  );
}

interface Sent {
  phone: string;
  sender: CodeSender;
  wait: number;
}

function PhoneSignIn({ config, onDone }: { config: SignInConfig; onDone: () => void }) {
  const update = useSessionUpdate();
  const toast = useToast();
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);

  if (!sent) {
    const start = async (digits: string) => {
      const full = `+91${digits}`;
      const sender = createCodeSender(config, full, { path: '/auth/otp/request', body: { phone: full } });
      if (sender) setSent({ phone: full, sender, wait: await sender.send() });
    };
    return <PhoneForm value={phone} onChange={setPhone} send={start} />;
  }

  const verify = async (code: string) => {
    const evidence = await sent.sender.evidence(code);
    const next = await ('code' in evidence
      ? apiRequest('/auth/otp/verify', parseSession, { method: 'POST', body: { phone: sent.phone, code: evidence.code } })
      : apiRequest('/auth/firebase', parseSession, { method: 'POST', body: evidence }));
    if (next.customer?.name) {
      toast(`Welcome back, ${next.customer.name}.`);
      onDone();
    }
    await update.set(next);
  };
  return (
    <>
      <p className="mb-4">
        We sent a 6-digit code to <span className="font-semibold">{showPhone(sent.phone)}</span>.{' '}
        <button type="button" className="min-h-9 underline" onClick={() => setSent(null)}>
          Edit number
        </button>
      </p>
      <CodeForm waitSeconds={sent.wait} submitLabel="Sign in" resend={() => sent.sender.send()} submit={verify} />
    </>
  );
}

interface PhoneFormProps {
  value: string;
  onChange: (value: string) => void;
  send: (digits: string) => Promise<void>;
}

function PhoneForm({ value, onChange, send }: PhoneFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const digits = tenDigits(value);
    if (!digits) {
      setError('Enter a 10-digit Indian mobile number');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await send(digits);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <FocusFirst>
        <Input
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          hint="Indian numbers (+91). We send a code by SMS."
          value={value}
          onChange={(event) => onChange(event.target.value)}
          error={error}
        />
      </FocusFirst>
      <Button type="submit" loading={busy} className="mt-5">
        Send code
      </Button>
    </form>
  );
}
