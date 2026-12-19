import { PageLoading } from '@shared/ui/PageLoading';
import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { walletQuery } from '../api/wallet';
import { type AccountContext } from './account-context';
import { SIGNED_OUT, signOut, useSession, useSessionUpdate } from './session';
import { AskToSignIn } from './SignedInOnly';
import { showPhone } from './phone';

const links = [
  { label: 'Profile', href: paths.account },
  { label: 'Addresses', href: paths.addresses },
  { label: 'Orders', href: paths.orders },
];

export function AccountLayout() {
  const session = useSession();
  const update = useSessionUpdate();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  usePageTitle('My account');
  // Kept through a failed refresh, so a form in progress is not lost.
  const customer = session.data?.customer;

  /** After signing out by choice: to the home page, without being asked to sign in again. */
  const leave = async () => {
    setLeaving(true);
    await update.set(SIGNED_OUT);
    await navigate(paths.home);
  };

  if (session.isPending) {
    return (
      <div role="status" aria-label="Loading your account" className="page-container space-y-4 py-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!session.data) {
    return (
      <ErrorState
        title="Your account could not be loaded"
        message="Please try again."
        actionLabel="Try again"
        onAction={() => void session.refetch()}
      />
    );
  }
  if (!customer) return leaving ? null : <AskToSignIn heading="My account" title="Sign in to see your account" message="Your profile, addresses and orders are shown here." />;
  return (
    <div className="page-container pt-5 pb-28 sm:pt-8">
      <header className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#45122a] via-[#5a1834] to-[#7c3f58] px-5 py-6 text-white shadow-soft sm:px-8 sm:py-7 print:hidden">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-8 size-48 rounded-full bg-gold/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-white/5 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <Avatar customer={customer} />
          <div className="min-w-0 flex-1">
            <p className="text-[0.7rem] font-medium tracking-[0.22em] text-gold uppercase">My account</p>
            <h1 className="truncate text-2xl font-semibold sm:text-3xl">{customer.name || 'Welcome'}</h1>
            <p className="mt-0.5 truncate text-sm text-white/70">{showPhone(customer.phone)}</p>
          </div>
        </div>
        <nav aria-label="Account" className="relative mt-6 flex flex-wrap gap-2">
          {links.map(({ label, href }) => (
            <NavLink
              key={href}
              to={href}
              end={href === paths.account}
              className={({ isActive }) =>
                cx(
                  'flex min-h-10 items-center rounded-full px-5 text-sm font-medium transition',
                  isActive ? 'bg-white text-button shadow-sm' : 'bg-white/10 text-white hover:bg-white/20',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <WalletCard />
      <div className="mt-6 min-w-0 print:mt-0">
        <Suspense fallback={<PageLoading />}>
          <Outlet context={{ customer, leave } satisfies AccountContext} />
        </Suspense>
      </div>
      <div className="mt-10 flex justify-center border-t border-line/60 pt-8 print:hidden">
        <SignOut leave={leave} />
      </div>
    </div>
  );
}

function WalletCard() {
  const wallet = useQuery(walletQuery);
  const balance = wallet.data?.balance ?? 0;
  return (
    <section
      aria-label="Khushi Wallet"
      className="mt-4 flex items-center justify-between gap-4 rounded-[1.5rem] border border-gold/40 bg-gradient-to-br from-[#fff9f0] to-[#fdeccf] px-5 py-4 shadow-soft sm:px-7 sm:py-5 print:hidden"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-button/10 text-2xl ring-1 ring-gold/40">
          🪙
        </span>
        <div className="min-w-0">
          <p className="text-[0.7rem] font-medium tracking-[0.18em] text-brown uppercase">Khushi Wallet</p>
          <p className="text-xs text-muted">Coins you&apos;ve earned · 1 coin = ₹1 off</p>
        </div>
      </div>
      <div className="text-right">
        {wallet.isPending ? (
          <Skeleton className="h-7 w-20" />
        ) : (
          <p className="text-2xl font-bold text-button sm:text-3xl">{formatMoney(balance)}</p>
        )}
      </div>
    </section>
  );
}

function Avatar({ customer }: { customer: NonNullable<ReturnType<typeof useSession>['data']>['customer'] }) {
  const initials = (customer?.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-white/15 text-xl font-semibold text-white ring-2 ring-gold/60 ring-offset-2 ring-offset-[#5a1834] sm:size-[4.5rem]">
      {customer?.hasPhoto ? (
        <img src="/api/v1/account/photo" alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden>{initials || '♥'}</span>
      )}
    </div>
  );
}

function SignOut({ leave }: { leave: () => Promise<void> }) {
  const update = useSessionUpdate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (everywhere: boolean) => {
    setBusy(true);
    try {
      await signOut(everywhere);
      toast(everywhere ? 'You are signed out on all devices.' : 'You are signed out.');
      await leave();
    } catch (err) {
      toast(errorText(err), 'error');
      setBusy(false);
      void update.check();
    }
  };
  const cls =
    'inline-flex min-h-11 items-center rounded-full border border-button/30 bg-white px-8 text-sm font-medium text-button transition hover:bg-button/5 disabled:cursor-not-allowed disabled:opacity-60';
  return (
    <button type="button" disabled={busy} onClick={() => void run(false)} className={cls}>
      Sign out
    </button>
  );
}
