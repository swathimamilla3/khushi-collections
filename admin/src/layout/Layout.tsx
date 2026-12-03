import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Drawer } from '@shared/ui/Dialog';
import { ErrorState } from '@shared/ui/ErrorState';
import { IconButton } from '@shared/ui/IconButton';
import { PageLoading } from '@shared/ui/PageLoading';
import { SkipLink } from '@shared/ui/SkipLink';
import { StoreName } from '@shared/ui/StoreName';
import { useToast } from '@shared/ui/toast-context';
import { Menu } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router';
import type { AdminSession } from '../session';
import { Sidebar } from './Sidebar';

export function Layout({ session = null }: { session?: AdminSession | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const config = usePublicConfig();
  const storeName = config.data?.storeName;
  useEffect(() => {
    if (storeName) document.title = `Admin | ${storeName}`;
  }, [storeName]);

  return (
    <div className="min-h-dvh bg-admin-page lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] print:block">
      <SkipLink />
      <aside aria-label="Sidebar" className="sticky top-0 hidden h-dvh overflow-y-auto bg-navy lg:block print:hidden">
        <Sidebar />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 items-center gap-2 border-b border-admin-line bg-white px-4 lg:px-8 print:hidden">
          <IconButton label="Open menu" onClick={() => setMenuOpen(true)} className="-ml-2 lg:hidden">
            <Menu aria-hidden />
          </IconButton>
          <Link to="/" className="min-w-0 flex-1 truncate py-2 font-heading font-semibold">
            <StoreName /> <span className="text-muted">Admin</span>
          </Link>
          {session && <Account session={session} />}
        </header>
        <main id="main" tabIndex={-1} className="flex-1 p-4 outline-none lg:p-8">
          {config.isError ? (
            <ErrorState
              title="The admin panel is unavailable"
              message="We could not load the admin panel. Please try again."
              actionLabel="Try again"
              onAction={() => void config.refetch()}
            />
          ) : (
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          )}
        </main>
      </div>
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <div className="-m-5 min-h-full bg-navy">
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </div>
      </Drawer>
    </div>
  );
}

function Account({ session }: { session: AdminSession }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const signOut = async () => {
    setBusy(true);
    try {
      await session.signOut();
    } catch {
      toast('Could not sign out. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <span className="hidden max-w-48 truncate text-sm text-muted sm:block">{session.name}</span>
      <Button variant="secondary" loading={busy} onClick={() => void signOut()}>
        Sign out
      </Button>
    </>
  );
}
