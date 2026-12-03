import { apiRequest, errorText, noContent } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { SignedOutPage } from '../layout/SignedOutPage';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('Enter a valid email address');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest('/admin/auth/password-reset/request', noContent, { method: 'POST', body: { email: value } });
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignedOutPage title="Forgot password">
      {sent ? (
        <p role="status">If this email belongs to an administrator, we sent a link to it. The link works for 30 minutes.</p>
      ) : (
        <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
          <p>We send you a link to choose a new password.</p>
          <Input label="Email" type="email" autoComplete="username" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <Button type="submit" loading={busy}>
            Send link
          </Button>
        </form>
      )}
      <Link to="/sign-in" className="mt-4 flex min-h-11 w-fit items-center underline">
        Back to sign in
      </Link>
    </SignedOutPage>
  );
}
