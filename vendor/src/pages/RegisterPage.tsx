import { errorText } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input, Textarea } from '@shared/ui/Field';
import { Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { SignedOutPage } from '../layout/SignedOutPage';
import { useVendorAuth, useVendorSession } from '../session';

export function RegisterPage() {
  const session = useVendorSession();
  const { register } = useVendorAuth();
  const [form, setForm] = useState({
    name: '',
    company: '',
    email: '',
    password: '',
    phone: '',
    line: '',
    city: '',
    state: '',
    pin: '',
    description: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (session.data?.store) return <Navigate to="/" replace />;

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await register({
        name: form.name.trim(),
        company: form.company.trim(),
        email: form.email.trim(),
        password: form.password,
        phone: form.phone.trim(),
        address: { line: form.line.trim(), city: form.city.trim(), state: form.state.trim(), pin: form.pin.trim() },
        description: form.description.trim(),
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignedOutPage title="Register your store" subtitle="Create a seller account. An admin reviews and approves new stores before products go live.">
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <Input label="Store name" placeholder="e.g. Lakshmi Silks" maxLength={120} value={form.name} onChange={set('name')} />
        <Input label="Company / legal name" placeholder="As on your GST / invoices" maxLength={160} value={form.company} onChange={set('company')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Email" type="email" autoComplete="username" placeholder="you@example.com" maxLength={254} value={form.email} onChange={set('email')} />
          <Input label="Phone" type="tel" placeholder="10-digit mobile" maxLength={20} value={form.phone} onChange={set('phone')} />
        </div>
        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          maxLength={200}
          value={form.password}
          onChange={set('password')}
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
        <Input label="Address line" placeholder="Shop / building, street" maxLength={200} value={form.line} onChange={set('line')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="City" placeholder="City" maxLength={80} value={form.city} onChange={set('city')} />
          <Input label="State" placeholder="State" maxLength={80} value={form.state} onChange={set('state')} />
          <Input label="PIN" placeholder="6-digit" maxLength={10} value={form.pin} onChange={set('pin')} />
        </div>
        <Textarea label="About your store (optional)" placeholder="A short description of what you sell" rows={3} maxLength={500} value={form.description} onChange={set('description')} />
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full justify-center">
          Register store
        </Button>
        <p className="text-center text-sm text-muted">
          Already registered?{' '}
          <Link to="/sign-in" className="font-semibold text-button underline">
            Sign in
          </Link>
        </p>
      </form>
    </SignedOutPage>
  );
}
