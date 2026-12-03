import { apiRequest, errorText, noContent } from '@shared/api/client';
import { SESSION_KEY } from '@shared/api/query-client';
import { Button, buttonClass } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { SignedOutPage } from '../layout/SignedOutPage';

const MIN_LENGTH = 12;

export function ResetPasswordPage() {
  const client = useQueryClient();
  // After "#", which browsers never send to a server.
  const token = new URLSearchParams(useLocation().hash.slice(1)).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters`);
      return;
    }
    if (password !== again) {
      setError('The passwords are not the same');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest('/admin/auth/password-reset/confirm', noContent, { method: 'POST', body: { token, password } });
      // Every session of this administrator ended, perhaps also the one in this browser.
      await client.invalidateQueries({ queryKey: SESSION_KEY });
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <SignedOutPage title="Password changed">
        <p role="status">Your password was changed and you are signed out everywhere.</p>
        <Link to="/sign-in" className={`mt-5 ${buttonClass()}`}>
          Sign in
        </Link>
      </SignedOutPage>
    );
  }
  if (token === '') {
    return (
      <SignedOutPage title="Choose a new password">
        <p>This link is not complete. Ask for a new one.</p>
        <Link to="/forgot-password" className={`mt-5 ${buttonClass()}`}>
          Ask for a link
        </Link>
      </SignedOutPage>
    );
  }
  return (
    <SignedOutPage title="Choose a new password">
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          maxLength={200}
          hint={`At least ${MIN_LENGTH} characters`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Input label="Repeat the password" type="password" autoComplete="new-password" maxLength={200} value={again} onChange={(e) => setAgain(e.target.value)} />
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy}>
          Change password
        </Button>
      </form>
      <Link to="/forgot-password" className="mt-4 flex min-h-11 w-fit items-center underline">
        Ask for a new link
      </Link>
    </SignedOutPage>
  );
}
