import { apiRequest, errorText } from '@shared/api/client';
import { type SignInConfig, usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { Button } from '@shared/ui/Button';
import { Input, Select } from '@shared/ui/Field';
import { useToast } from '@shared/ui/toast-context';
import { ArrowRight, Calendar, ChevronRight, Crown, Flower2, Gift, Mail, Package, Phone, ShieldCheck, User, Zap } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { type CodeSender, createCodeSender } from './code-sender';
import { CodeForm } from './CodeForm';
import { FocusFirst } from './FocusFirst';
import { showPhone, tenDigits } from './phone';
import { PhotoField } from './PhotoField';
import { ProfileForm } from './ProfileForm';
import { type Customer, GENDERS, parseCustomerBody, parseSession, useSession, useSessionUpdate } from './session';

type AuthMode = 'login' | 'signup';

interface SignupProfile {
  name: string;
  email: string;
  age: number | null;
  gender: (typeof GENDERS)[number] | null;
}

const genderOptions = [
  { value: '', label: 'Prefer not to say' },
  ...GENDERS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) })),
];

/** Number (or Sign-Up details), then 6-digit OTP code, then (if still missing) profile. */
export function SignInFlow({ onDone, embedded = false }: { onDone: () => void; embedded?: boolean }) {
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
  return <PhoneSignIn config={config.data.signIn} onDone={onDone} embedded={embedded} />;
}

function SignedIn({ customer, onDone }: { customer: Customer; onDone: () => void }) {
  if (customer.name === '') {
    return (
      <>
        <div className="mb-4 rounded-2xl border border-gold/40 bg-cream px-4 py-3 text-sm text-dark">
          <p className="font-semibold text-button">Almost done!</p>
          <p className="mt-0.5 text-muted">Complete your profile details to finish setting up your account.</p>
        </div>
        <FocusFirst>
          <ProfileForm customer={customer} submitLabel="Save" onSaved={onDone} extra={<PhotoField customer={customer} />} />
        </FocusFirst>
      </>
    );
  }
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gold/40 bg-cream p-4">
        <p className="font-heading text-base font-semibold text-button wrap-anywhere">
          Welcome, {customer.name}
        </p>
        <p className="mt-1 text-sm text-muted">You are signed in and ready to shop.</p>
      </div>
      <Button onClick={onDone} className="w-full justify-center">
        Continue shopping
      </Button>
    </div>
  );
}

interface Sent {
  phone: string;
  sender: CodeSender;
  wait: number;
  profile: SignupProfile | null;
}

function PhoneSignIn({
  config,
  onDone,
  embedded = false,
}: {
  config: SignInConfig;
  onDone: () => void;
  embedded?: boolean;
}) {
  const update = useSessionUpdate();
  const toast = useToast();
  const storeName = usePublicConfig().data?.storeName ?? 'Khushi Collections';
  const [mode, setMode] = useState<AuthMode>('login');
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);

  const start = async (digits: string, profile: SignupProfile | null) => {
    const full = `+91${digits}`;
    const sender = createCodeSender(config, full, { path: '/auth/otp/request', body: { phone: full } });
    if (sender) setSent({ phone: full, sender, wait: await sender.send(), profile });
  };

  const verify = async (code: string) => {
    if (!sent) return;
    const evidence = await sent.sender.evidence(code);
    const next = await ('code' in evidence
      ? apiRequest('/auth/otp/verify', parseSession, { method: 'POST', body: { phone: sent.phone, code: evidence.code } })
      : apiRequest('/auth/firebase', parseSession, { method: 'POST', body: evidence }));

    if (sent.profile && next.customer) {
      const saved = await apiRequest('/account/profile', parseCustomerBody, { method: 'PUT', body: sent.profile });
      await update.set({ ...next, customer: saved });
      toast(`Welcome, ${saved.name}.`);
      onDone();
      return;
    }

    if (next.customer?.name) {
      toast(`Welcome back, ${next.customer.name}.`);
      onDone();
    }
    await update.set(next);
  };

  return (
    <div className="space-y-5">
      {!embedded && <SignInHero storeName={storeName} />}

      <div className={cx('flex flex-wrap items-center gap-2 text-xs font-medium', !embedded && 'justify-center')}>
        <span
          className={cx(
            'rounded-full px-4 py-1.5 transition',
            !sent ? 'bg-gradient-to-r from-[#6B1233] to-[#4E0B22] font-semibold text-white shadow-xs' : 'bg-[#EFE7E2] text-[#6B5A5E]',
          )}
        >
          {mode === 'signup' ? 'Your Details' : 'Mobile Number'}
        </span>
        <ChevronRight aria-hidden className="size-3.5 text-muted" />
        <span
          className={cx(
            'rounded-full px-4 py-1.5 transition',
            sent ? 'bg-gradient-to-r from-[#6B1233] to-[#4E0B22] font-semibold text-white shadow-xs' : 'bg-[#EFE7E2] text-[#6B5A5E]',
          )}
        >
          Verify OTP
        </span>
      </div>

      {!sent && (
        <div role="tablist" aria-label="Account access mode" className="grid grid-cols-2 rounded-full border border-[#E5DCD6] bg-white p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => setMode('login')}
            className={cx(
              'min-h-10 rounded-full text-sm font-medium transition',
              mode === 'login' ? 'bg-gradient-to-r from-[#6B1233] to-[#4E0B22] text-white shadow-xs' : 'text-dark hover:text-button',
            )}
          >
            Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
            className={cx(
              'min-h-10 rounded-full text-sm font-medium transition',
              mode === 'signup' ? 'bg-gradient-to-r from-[#6B1233] to-[#4E0B22] text-white shadow-xs' : 'text-dark hover:text-button',
            )}
          >
            Create Account
          </button>
        </div>
      )}

      {!sent ? (
        mode === 'login' ? (
          <LoginForm value={phone} onChange={setPhone} send={(digits) => start(digits, null)} />
        ) : (
          <SignUpForm phoneValue={phone} onPhoneChange={setPhone} send={(digits, profile) => start(digits, profile)} />
        )
      ) : (
        <div>
          <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-line bg-cream px-3.5 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-dark">
              <ShieldCheck aria-hidden className="size-4 shrink-0 text-button" />
              Code sent to <strong className="font-semibold">{showPhone(sent.phone)}</strong>
            </span>
            <button type="button" className="min-h-8 text-xs font-medium text-button underline" onClick={() => setSent(null)}>
              Edit number
            </button>
          </div>
          <CodeForm
            waitSeconds={sent.wait}
            submitLabel={sent.profile ? 'Verify & Create Account' : 'Sign in'}
            resend={() => sent.sender.send()}
            submit={verify}
          />
        </div>
      )}
    </div>
  );
}

const HERO_FEATURES = [
  { icon: Zap, label: 'Instant & secure OTP verification' },
  { icon: Gift, label: 'Exclusive member offers' },
  { icon: Package, label: 'Track orders & manage wishlist' },
] as const;

/** The maroon member-access banner shown above the sign-in form on its own page. */
export function SignInHero({
  storeName,
  title = 'Sign in to check out',
  subtitle = 'Your bag is kept and continues here.',
}: {
  storeName: string;
  title?: string;
  subtitle?: string;
}) {
  const parts = storeName.trim().split(/\s+/);
  const first = parts[0] ?? storeName;
  const second = parts.slice(1).join(' ') || 'Collections';
  return (
    <div className="on-dark relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#5a1226] via-button to-[#3f0d1e] px-5 pt-7 pb-8 text-center text-white shadow-sm">
      <Flower2 aria-hidden className="pointer-events-none absolute -top-7 -right-7 size-28 rotate-12 text-gold/10" />
      <img
        src="/images/brand-logo.webp"
        alt=""
        className="mx-auto size-16 rounded-full border-2 border-gold/60 bg-white object-cover shadow"
      />
      <div className="mt-3 flex flex-col items-center leading-none">
        <span className="font-heading text-2xl font-bold tracking-wide uppercase">{first}</span>
        <span className="mt-1.5 flex items-center gap-2 text-[0.68rem] font-semibold tracking-[0.3em] text-gold uppercase">
          <span aria-hidden className="h-px w-5 bg-gold/60" />
          {second}
          <span aria-hidden className="h-px w-5 bg-gold/60" />
        </span>
      </div>
      <span className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold/70 px-4 py-1.5 text-xs font-semibold tracking-wider text-gold uppercase">
        <Crown aria-hidden className="size-4" />
        Member Access
      </span>
      <h2 className="mt-4 font-heading text-3xl font-bold">{title}</h2>
      <p className="mt-1.5 text-sm text-white/80">{subtitle}</p>
      <ul className="mt-5 grid grid-cols-3 divide-x divide-white/15">
        {HERO_FEATURES.map(({ icon: Icon, label }) => (
          <li key={label} className="flex flex-col items-center gap-1.5 px-2">
            <Icon aria-hidden className="size-5 text-gold" />
            <span className="text-[11px] leading-tight text-white/90">{label}</span>
          </li>
        ))}
      </ul>
      <Flower2 aria-hidden className="mx-auto mt-5 size-6 text-gold" />
    </div>
  );
}

function LoginForm({
  value,
  onChange,
  send,
}: {
  value: string;
  onChange: (value: string) => void;
  send: (digits: string) => Promise<void>;
}) {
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
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
      <FocusFirst>
        <Input
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          placeholder="Enter 10-digit mobile number"
          hint="Indian numbers (+91). We verify via SMS OTP."
          leading={
            <span className="flex items-center gap-1.5 text-sm font-medium text-dark">
              <Phone className="size-4 text-muted" />
              <span className="border-r border-line pr-2 text-button">+91</span>
            </span>
          }
          leadingPadding="pl-22"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          error={error}
        />
      </FocusFirst>
      <Button
        type="submit"
        loading={busy}
        className="w-full justify-center bg-gradient-to-r from-[#6B1233] to-[#4E0B22] text-white shadow-md hover:brightness-110"
      >
        <ShieldCheck aria-hidden className="size-4" />
        Send Code
        <ArrowRight aria-hidden className="size-4" />
      </Button>
    </form>
  );
}

type SignUpErrors = Partial<Record<'name' | 'phone' | 'email' | 'age', string>>;

function SignUpForm({
  phoneValue,
  onPhoneChange,
  send,
}: {
  phoneValue: string;
  onPhoneChange: (value: string) => void;
  send: (digits: string, profile: SignupProfile) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<string>('');
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: SignUpErrors = {};
    const digits = tenDigits(phoneValue);
    const mail = email.trim();
    const years = age.trim() === '' ? null : Number(age);

    if (name.trim() === '') found.name = 'Enter your full name';
    if (!digits) found.phone = 'Enter a 10-digit Indian mobile number';
    if (mail !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) found.email = 'Enter a valid email address';
    if (years !== null && !(Number.isInteger(years) && years >= 13 && years <= 120)) {
      found.age = 'Enter an age from 13 to 120';
    }

    setErrors(found);
    setFailure('');
    if (Object.keys(found).length > 0 || !digits) return;

    setBusy(true);
    try {
      await send(digits, {
        name: name.trim(),
        email: mail.toLowerCase(),
        age: years,
        gender: (gender || null) as SignupProfile['gender'],
      });
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-3.5">
      <FocusFirst>
        <Input
          label="Full name"
          autoComplete="name"
          maxLength={80}
          required
          placeholder="Enter your full name"
          leading={<User className="size-4" />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
      </FocusFirst>
      <Input
        label="Mobile number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        maxLength={20}
        required
        placeholder="Enter 10-digit mobile number"
        hint="Indian numbers (+91). We verify via SMS OTP."
        leading={
          <span className="flex items-center gap-1.5 text-sm font-medium text-dark">
            <Phone className="size-4 text-muted" />
            <span className="border-r border-line pr-2 text-button">+91</span>
          </span>
        }
        leadingPadding="pl-22"
        value={phoneValue}
        onChange={(e) => onPhoneChange(e.target.value)}
        error={errors.phone}
      />
      <Input
        label="Email address"
        type="email"
        autoComplete="email"
        maxLength={254}
        placeholder="Enter your email address"
        leading={<Mail className="size-4" />}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Age"
          inputMode="numeric"
          maxLength={3}
          placeholder="e.g. 25"
          leading={<Calendar className="size-4" />}
          value={age}
          onChange={(e) => setAge(e.target.value)}
          error={errors.age}
        />
        <Select
          label="Gender"
          options={genderOptions}
          leading={<User className="size-4" />}
          value={gender}
          onChange={(e) => setGender(e.target.value)}
        />
      </div>
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <Button
        type="submit"
        loading={busy}
        className="w-full justify-center bg-gradient-to-r from-[#6B1233] to-[#4E0B22] text-white shadow-md hover:brightness-110"
      >
        <ShieldCheck aria-hidden className="size-4" />
        Send OTP &amp; Continue
        <ArrowRight aria-hidden className="size-4" />
      </Button>
    </form>
  );
}
