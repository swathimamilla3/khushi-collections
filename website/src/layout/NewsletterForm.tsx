import { Button } from '@shared/ui/Button';
import { type FormEvent, useId, useState } from 'react';

type State = { status: 'idle' | 'sending' } | { status: 'done' | 'error'; message: string };

export function NewsletterForm({ subscribe }: { subscribe: (email: string) => Promise<string> }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>({ status: 'idle' });
  const id = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setState({ status: 'error', message: 'Enter a valid email address.' });
      return;
    }
    setState({ status: 'sending' });
    try {
      const message = await subscribe(value);
      setEmail('');
      setState({ status: 'done', message });
    } catch {
      setState({ status: 'error', message: 'We could not sign you up. Please try again.' });
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <label htmlFor={id} className="mb-2 block">
        Email address
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          type="email"
          autoComplete="email"
          placeholder="Enter your email"
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={state.status === 'error' || undefined}
          aria-describedby={`${id}-message`}
          className="min-h-11 min-w-0 flex-1 basis-40 rounded-full border border-gold bg-white px-5 text-dark placeholder:text-muted/75"
        />
        <Button type="submit" variant="gold" loading={state.status === 'sending'}>
          Subscribe
        </Button>
      </div>
      <p id={`${id}-message`} role="status" className="mt-2 text-sm wrap-anywhere">
        {'message' in state && state.message}
      </p>
    </form>
  );
}
