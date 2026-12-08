import { errorText, isRecord } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input } from '@shared/ui/Field';
import { Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { SignedOutPage } from '../layout/SignedOutPage';
import { adminHome } from '../route-map';
import { useAdminAuth, useAdminSession } from '../session';

/** The page that asked for sign-in. */
function returnPath(state: unknown): string {
  const from = isRecord(state) ? state.from : undefined;
  return typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : adminHome.href;
}

export function SignInPage() {
  const session = useAdminSession();
  const { signIn } = useAdminAuth();
  const { state } = useLocation() as { state: unknown };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (session.data?.admin) return <Navigate to={returnPath(state)} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (email.trim() === '' || password === '') {
      setError('Enter your email and password');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(errorText(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignedOutPage title="Sign in">
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <Input label="Email" type="email" autoComplete="username" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          maxLength={200}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="flex min-h-11 items-center justify-center px-2 text-muted hover:text-dark"
            >
              {showPassword ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
            </button>
          }
        />
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="submit" loading={busy}>
            Sign in
          </Button>
          <Link to="/forgot-password" className="flex min-h-11 items-center underline">
            Forgot password?
          </Link>
        </div>
      </form>
    </SignedOutPage>
  );
}
