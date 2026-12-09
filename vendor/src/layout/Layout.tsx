import { Button } from '@shared/ui/Button';
import { PageLoading } from '@shared/ui/PageLoading';
import { Boxes, LayoutDashboard, LogOut, Store as StoreIcon } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router';
import type { Store } from '../api/store';

const LINKS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/products', label: 'My Products', icon: Boxes, end: false },
  { to: '/store', label: 'Store Profile', icon: StoreIcon, end: false },
];

const STATUS_LABEL: Record<Store['status'], string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  suspended: 'Suspended',
};

export function Layout({ store, signOut }: { store: Store; signOut: () => Promise<void> }) {
  useEffect(() => {
    document.title = `${store.name} · Vendor`;
  }, [store.name]);

  return (
    <div className="min-h-dvh bg-admin-page lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside aria-label="Sidebar" className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-navy p-4 text-white lg:flex">
        <div className="mb-6 px-2">
          <p className="font-heading text-lg font-semibold">{store.name}</p>
          <p className="text-sm text-navy-muted">Vendor dashboard</p>
          <span className="mt-2 inline-block rounded-full bg-white/10 px-2 py-0.5 text-xs">
            {STATUS_LABEL[store.status]}
          </span>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {LINKS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${isActive ? 'bg-white/15 font-semibold' : 'hover:bg-white/10'}`
              }
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <Button variant="secondary" onClick={() => void signOut()} className="mt-4 w-full justify-center">
          <LogOut aria-hidden className="size-4" /> Sign out
        </Button>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-admin-line bg-white px-4 lg:hidden">
          <span className="truncate font-heading font-semibold text-button">{store.name}</span>
          <button type="button" onClick={() => void signOut()} className="text-sm text-muted">
            Sign out
          </button>
        </header>
        {/* A simple top nav for small screens. */}
        <nav className="flex gap-1 overflow-x-auto border-b border-admin-line bg-white px-2 py-2 lg:hidden">
          {LINKS.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${isActive ? 'bg-button text-white' : 'bg-cream'}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <main id="main" className="flex-1 p-4 lg:p-8">
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
