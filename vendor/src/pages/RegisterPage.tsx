import { errorText } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Input, Textarea } from '@shared/ui/Field';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { normalizeMobileInput } from '@shared/phone';
import { createVendorCodeSender, normalizeIndianPhone, type PhoneEvidence, type VendorCodeSender } from '../api/phone-otp';
import { SignedOutPage } from '../layout/SignedOutPage';
import { useVendorAuth, useVendorSession } from '../session';

export function RegisterPage() {
  const session = useVendorSession();
  const { register } = useVendorAuth();
  const publicConfig = usePublicConfig();
  const signInConfig = publicConfig.data?.signIn ?? { provider: 'none' };
  const otpRequired = signInConfig.provider !== 'none';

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
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof typeof form | 'otp', string>>>({});

  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [verifiedEvidence, setVerifiedEvidence] = useState<PhoneEvidence | null>(null);
  const senderRef = useRef<VendorCodeSender | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setInterval(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [resendIn]);

  if (session.data?.store) return <Navigate to="/" replace />;

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => {
    const val = key === 'phone' ? normalizeMobileInput(e.target.value) : e.target.value;
    setForm((f) => ({ ...f, [key]: val }));
    setFieldErrors((fe) => (fe[key] || (key === 'phone' && fe.otp) ? { ...fe, [key]: undefined, ...(key === 'phone' ? { otp: undefined } : {}) } : fe));
    if (key === 'phone') {
      setOtpSent(false);
      setOtpCode('');
      setVerifiedEvidence(null);
      senderRef.current = null;
    }
  };

  const handleSendOtp = async () => {
    const e164 = normalizeIndianPhone(form.phone);
    if (!e164) {
      setFieldErrors((fe) => ({ ...fe, phone: 'Enter a valid 10-digit Indian mobile number.' }));
      return;
    }
    const sender = createVendorCodeSender(signInConfig, e164);
    if (!sender) return;
    setOtpBusy(true);
    setError('');
    setFieldErrors((fe) => ({ ...fe, phone: undefined, otp: undefined }));
    try {
      const wait = await sender.send();
      senderRef.current = sender;
      setOtpSent(true);
      setVerifiedEvidence(null);
      setResendIn(wait);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!senderRef.current) {
      setError('Please request an OTP first.');
      return;
    }
    const trimmed = otpCode.replace(/\s+/g, '');
    if (trimmed.length < 4) {
      setFieldErrors((fe) => ({ ...fe, otp: 'Enter the 6-digit OTP sent to your mobile.' }));
      return;
    }
    setOtpBusy(true);
    setError('');
    setFieldErrors((fe) => ({ ...fe, otp: undefined }));
    try {
      const evidence = await senderRef.current.evidence(trimmed);
      setVerifiedEvidence(evidence);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setOtpBusy(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const nextErrors: Partial<Record<keyof typeof form | 'otp', string>> = {};
    if (!form.name.trim()) nextErrors.name = 'Store name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!normalizeIndianPhone(form.phone)) {
      nextErrors.phone = 'Enter a valid 10-digit Indian mobile number.';
    } else if (otpRequired && !verifiedEvidence) {
      nextErrors.otp = 'Please verify your mobile number with OTP.';
    }
    if (form.password.length < 8) {
      nextErrors.password = 'Password must have at least 8 characters.';
    }
    if (!form.line.trim()) nextErrors.line = 'Address line is required.';
    if (!form.city.trim()) nextErrors.city = 'City is required.';
    if (!form.state.trim()) nextErrors.state = 'State is required.';
    if (!/^\d{6}$/.test(form.pin.trim())) {
      nextErrors.pin = 'Enter a valid 6-digit PIN code.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('Please fix the highlighted fields above.');
      return;
    }
    setFieldErrors({});
    setBusy(true);
    setError('');
    try {
      await register({
        name: form.name.trim(),
        company: form.company.trim(),
        email: form.email.trim(),
        password: form.password,
        phone: normalizeIndianPhone(form.phone) ?? form.phone.trim(),
        address: { line: form.line.trim(), city: form.city.trim(), state: form.state.trim(), pin: form.pin.trim() },
        description: form.description.trim(),
        ...(verifiedEvidence ?? {}),
      });
    } catch (err) {
      setError(errorText(err));
      if (otpRequired) {
        setVerifiedEvidence(null);
        setOtpCode('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignedOutPage title="Register your store" subtitle="Create a seller account. An admin reviews and approves new stores before products go live.">
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        <Input label="Store name" placeholder="e.g. Lakshmi Silks" maxLength={120} value={form.name} onChange={set('name')} error={fieldErrors.name} />
        <Input label="Company / legal name" placeholder="As on your GST / invoices" maxLength={160} value={form.company} onChange={set('company')} error={fieldErrors.company} />
        <Input label="Email" type="email" autoComplete="username" placeholder="you@example.com" maxLength={254} value={form.email} onChange={set('email')} error={fieldErrors.email} />

        <div className="space-y-2">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Input
                label="Phone"
                type="tel"
                placeholder="10-digit mobile"
                maxLength={20}
                value={form.phone}
                onChange={set('phone')}
                error={fieldErrors.phone}
              />
            </div>
            {otpRequired && (
              <div className="pt-6">
                <Button
                  type="button"
                  variant="secondary"
                  loading={otpBusy && !otpSent}
                  disabled={otpBusy || resendIn > 0}
                  onClick={() => void handleSendOtp()}
                >
                  {resendIn > 0 ? `Resend (${resendIn}s)` : otpSent ? 'Resend OTP' : 'Send OTP'}
                </Button>
              </div>
            )}
          </div>

          {otpRequired && otpSent && !verifiedEvidence && (
            <div className="flex items-start gap-2 rounded-xl border border-admin-line bg-admin-page/50 p-3">
              <div className="min-w-0 flex-1">
                <Input
                  label="Enter OTP"
                  inputMode="numeric"
                  placeholder="6-digit OTP"
                  maxLength={12}
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value);
                    if (fieldErrors.otp) setFieldErrors((fe) => ({ ...fe, otp: undefined }));
                  }}
                  error={fieldErrors.otp}
                />
              </div>
              <div className="pt-6">
                <Button
                  type="button"
                  variant="primary"
                  loading={otpBusy}
                  disabled={otpBusy}
                  onClick={() => void handleVerifyOtp()}
                >
                  Verify OTP
                </Button>
              </div>
            </div>
          )}

          {fieldErrors.otp && !otpSent && (
            <p role="alert" className="text-sm text-danger">
              {fieldErrors.otp}
            </p>
          )}

          {verifiedEvidence && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 aria-hidden className="size-4" />
              Mobile number verified
            </p>
          )}
        </div>
        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          maxLength={200}
          value={form.password}
          onChange={set('password')}
          error={fieldErrors.password}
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
        <Input label="Address line" placeholder="Shop / building, street" maxLength={200} value={form.line} onChange={set('line')} error={fieldErrors.line} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="City" placeholder="City" maxLength={80} value={form.city} onChange={set('city')} error={fieldErrors.city} />
          <Input label="State" placeholder="State" maxLength={80} value={form.state} onChange={set('state')} error={fieldErrors.state} />
          <Input label="PIN" placeholder="6-digit" maxLength={10} value={form.pin} onChange={set('pin')} error={fieldErrors.pin} />
        </div>
        <Textarea label="About your store (optional)" placeholder="A short description of what you sell" rows={3} maxLength={500} value={form.description} onChange={set('description')} />
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full justify-center">
          {busy ? 'Registering store…' : 'Register store'}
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
