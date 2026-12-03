import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { type AccountContext } from './account-context';
import { SIGNED_OUT, signOut, useSession, useSessionUpdate } from './session';
import { useWindow } from './window-context';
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
  if (!customer) return leaving ? null : <SignedOut />;
  return (
    <div className="page-container py-8">
      <h1 className="text-3xl font-semibold">My account</h1>
      <p className="mt-1 text-muted wrap-anywhere">
        {customer.name && `${customer.name} · `}
        {showPhone(customer.phone)}
      </p>
      <div className="mt-6 grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <div>
          <nav aria-label="Account" className="flex flex-wrap gap-2 lg:flex-col">
            {links.map(({ label, href }) => (
              <NavLink
                key={href}
                to={href}
                end
                className={({ isActive }) =>
                  cx('flex min-h-11 items-center rounded-full px-5', isActive ? 'bg-button text-white' : 'bg-white hover:bg-black/5')
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <SignOut leave={leave} />
        </div>
        <div className="min-w-0">
          <Outlet context={{ customer, leave } satisfies AccountContext} />
        </div>
      </div>
    </div>
  );
}

function SignedOut() {
  const { signIn: open } = useWindow();
  // Once: closing the window must not open it again.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    open();
  }, [open]);
  return (
    <div className="page-container py-8">
      <h1 className="sr-only">My account</h1>
      <EmptyState
        title="Sign in to see your account"
        message="Your profile, addresses and orders are shown here."
        action={<Button onClick={open}>Sign in</Button>}
      />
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
  return (
    <div className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:items-start">
      <Button variant="secondary" disabled={busy} onClick={() => void run(false)}>
        Sign out
      </Button>
      <Button variant="secondary" disabled={busy} onClick={() => void run(true)}>
        Sign out everywhere
      </Button>
    </div>
  );
}
