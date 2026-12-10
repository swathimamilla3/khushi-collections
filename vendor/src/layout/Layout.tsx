import { cx } from '@shared/cx';
import { PageLoading } from '@shared/ui/PageLoading';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronDown,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store as StoreIcon,
  Wallet,
  X,
} from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { fetchVendorDashboard } from '../api/portal';
import type { Store } from '../api/store';

const NAV = [
  { path: '', label: 'Overview', icon: LayoutDashboard, end: true },
  { path: '/products', label: 'My Products', icon: Package, end: false },
  { path: '/orders', label: 'Orders', icon: ShoppingBag, end: false },
  { path: '/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { path: '/wallet', label: 'Wallet', icon: Wallet, end: false },
  { path: '/store', label: 'Store Profile', icon: StoreIcon, end: false },
];

const STATUS_BADGE: Record<Store['status'], { label: string; tone: string }> = {
  approved: { label: 'Verified Seller', tone: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100' },
  pending: { label: 'Pending Approval', tone: 'border-amber-300/40 bg-amber-400/15 text-amber-100' },
  suspended: { label: 'Suspended', tone: 'border-rose-300/40 bg-rose-500/20 text-rose-100' },
};

function pageTitleFor(pathname: string, slug: string): string {
  const rel = pathname.replace(new RegExp(`^/${slug}`), '') || '/';
  if (rel === '/' || rel === '') return 'Overview';
  if (rel.startsWith('/products/new')) return 'Add Product';
  if (rel.startsWith('/products/')) return 'Edit Product';
  if (rel.startsWith('/products')) return 'My Products';
  if (rel.startsWith('/orders/')) return 'Order Details';
  if (rel.startsWith('/orders')) return 'Orders';
  if (rel.startsWith('/analytics')) return 'Analytics';
  if (rel.startsWith('/wallet')) return 'Wallet';
  if (rel.startsWith('/store')) return 'Store Profile';
  return 'Overview';
}

export function Layout({ store, signOut }: { store: Store; signOut: () => Promise<void> }) {
  const { pathname } = useLocation();
  const isFetching = useIsFetching() > 0;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const pageTitle = pageTitleFor(pathname, store.slug);
  const base = `/${store.slug}`;
  const links = NAV.map(({ path, ...rest }) => ({ ...rest, to: `${base}${path}` }));
  const approved = store.status === 'approved';
  const brandLogo = `${import.meta.env.BASE_URL}images/brand-logo.webp`;

  const alertsQuery = useQuery({
    queryKey: ['vendor-dashboard', '30d'],
    queryFn: ({ signal }) => fetchVendorDashboard('30d', signal),
    staleTime: 60_000,
  });

  const pendingOrders = alertsQuery.data?.kpis.pendingOrders ?? 0;
  const lowStockCount = (alertsQuery.data?.kpis.lowStockCount ?? 0) + (alertsQuery.data?.kpis.outOfStockCount ?? 0);
  const alertCount = (pendingOrders > 0 ? 1 : 0) + (lowStockCount > 0 ? 1 : 0);

  useEffect(() => {
    document.title = `${pageTitle} · ${store.name} · Khushi Seller`;
  }, [pageTitle, store.name]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const badge = STATUS_BADGE[store.status];

  return (
    <div
      className={cx(
        'min-h-dvh bg-[#FAF7F2] text-[#181116] lg:grid',
        collapsed ? 'lg:grid-cols-[4.75rem_minmax(0,1fr)]' : 'lg:grid-cols-[16.5rem_minmax(0,1fr)]',
      )}
    >
      {/* Desktop Sidebar */}
      <aside
        aria-label="Sidebar"
        className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-black/10 bg-[#58152F] text-white lg:flex"
      >
        <div className={cx('flex items-center border-b border-white/10 px-4 py-4', collapsed ? 'justify-center' : 'justify-between')}>
          {!collapsed && (
            <Link to={base} className="flex min-w-0 items-center gap-2.5">
              <img
                src={brandLogo}
                alt="Khushi Collections"
                className="size-9 shrink-0 rounded-full border border-[#D6B44A]/70 bg-[#FAF7F2] object-cover"
              />
              <div className="min-w-0">
                <p className="truncate font-heading text-sm font-semibold tracking-wide text-white">Khushi Collections</p>
                <p className="text-[11px] font-medium tracking-wider text-[#D6B44A] uppercase">Seller Central</p>
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>

        {/* Store identity card */}
        {!collapsed && (
          <div className="mx-3 mt-4 rounded-2xl border border-white/12 bg-black/15 p-3">
            <div className="flex items-center gap-2.5">
              {store.logoUrl ? (
                <img src={store.logoUrl} alt="" className="size-9 shrink-0 rounded-xl border border-[#D6B44A]/40 object-cover" />
              ) : (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#D6B44A]/40 bg-[#D6B44A]/20 font-heading text-sm font-bold text-[#D6B44A]">
                  {store.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{store.name}</p>
                <span className={cx('mt-0.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold', badge.tone)}>
                  <ShieldCheck aria-hidden className="size-2.5" />
                  {badge.label}
                </span>
              </div>
            </div>
          </div>
        )}

        <nav className="mt-4 flex flex-1 flex-col gap-1 px-3">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={collapsed ? label : undefined}
              className={({ isActive }) =>
                cx(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition',
                  collapsed && 'justify-center px-2',
                  isActive
                    ? 'bg-white/15 font-semibold text-white shadow-xs ring-1 ring-[#D6B44A]/40'
                    : 'text-white/80 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <Icon aria-hidden className={cx('size-4 shrink-0', !collapsed && 'text-[#D6B44A]')} />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => void signOut()}
            title={collapsed ? 'Sign out' : undefined}
            className={cx(
              'flex w-full items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-white hover:text-[#58152F]',
              collapsed && 'justify-center px-2',
            )}
          >
            <LogOut aria-hidden className="size-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#58152F] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src={brandLogo}
                  alt="Khushi Collections"
                  className="size-9 rounded-full border border-[#D6B44A]/70 bg-[#FAF7F2] object-cover"
                />
                <div>
                  <p className="font-heading text-sm font-semibold">Khushi Collections</p>
                  <p className="text-[11px] text-[#D6B44A] uppercase">Seller Central</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mx-3 mt-4 rounded-2xl border border-white/12 bg-black/15 p-3">
              <p className="truncate text-sm font-semibold">{store.name}</p>
              <span className={cx('mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold', badge.tone)}>
                {badge.label}
              </span>
            </div>
            <nav className="mt-4 flex flex-1 flex-col gap-1 px-3">
              {links.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cx(
                      'flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition',
                      isActive ? 'bg-white/15 font-semibold text-white' : 'text-white/80 hover:bg-white/10',
                    )
                  }
                >
                  <Icon aria-hidden className="size-4 text-[#D6B44A]" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-white/10 p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#58152F]"
              >
                <LogOut className="size-4" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-[#E8DFD3] bg-white/95 px-4 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] text-[#58152F] lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-heading text-lg font-semibold text-[#181116] sm:text-xl">{pageTitle}</h1>
              <p className="hidden truncate text-xs text-[#5C515B] sm:block">
                {store.name} &middot; {badge.label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {approved && (
              <Link
                to={`${base}/products/new`}
                className="hidden items-center gap-1.5 rounded-full bg-[#58152F] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-110 sm:inline-flex"
              >
                <Plus aria-hidden className="size-3.5" />
                Add Product
              </Link>
            )}

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                className="relative inline-flex size-10 items-center justify-center rounded-full border border-[#E8DFD3] bg-[#FAF7F2] text-[#181116] transition hover:border-[#D6B44A]"
              >
                <Bell className="size-4" />
                {alertCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-[#58152F] text-[10px] font-bold text-white">
                    {alertCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#E8DFD3] bg-white p-3 shadow-xl">
                  <p className="border-b border-[#E8DFD3] pb-2 text-xs font-semibold tracking-wider text-[#5C515B] uppercase">
                    Store Notifications
                  </p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {pendingOrders > 0 && (
                      <li>
                        <Link
                          to={`${base}/orders`}
                          onClick={() => setNotifOpen(false)}
                          className="flex items-start gap-2.5 rounded-xl bg-[#FAF7F2] p-2.5 hover:bg-[#F3ECE0]"
                        >
                          <ShoppingBag className="mt-0.5 size-4 shrink-0 text-[#58152F]" />
                          <span>
                            <strong className="block text-xs font-semibold text-[#181116]">
                              {pendingOrders} pending {pendingOrders === 1 ? 'order' : 'orders'}
                            </strong>
                            <span className="text-xs text-[#5C515B]">Requires packing or dispatch.</span>
                          </span>
                        </Link>
                      </li>
                    )}
                    {lowStockCount > 0 && (
                      <li>
                        <Link
                          to={`${base}/products`}
                          onClick={() => setNotifOpen(false)}
                          className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-2.5 hover:bg-amber-100/70"
                        >
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
                          <span>
                            <strong className="block text-xs font-semibold text-amber-950">
                              {lowStockCount} low/out-of-stock {lowStockCount === 1 ? 'variant' : 'variants'}
                            </strong>
                            <span className="text-xs text-amber-800">Review inventory levels.</span>
                          </span>
                        </Link>
                      </li>
                    )}
                    {alertCount === 0 && (
                      <li className="py-4 text-center text-xs text-[#5C515B]">All caught up — no pending alerts.</li>
                    )}
                  </ul>
                </div>
              )}
            </div>

            {/* Profile & Account Menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                aria-expanded={profileOpen}
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-[#E8DFD3] bg-[#FAF7F2] py-1 pr-3 pl-1.5 text-sm font-medium text-[#181116] transition hover:border-[#D6B44A]"
              >
                {store.logoUrl ? (
                  <img src={store.logoUrl} alt="" className="size-7 rounded-full object-cover" />
                ) : (
                  <span className="flex size-7 items-center justify-center rounded-full bg-[#58152F] text-xs font-semibold text-white">
                    {store.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden max-w-28 truncate sm:inline">{store.name}</span>
                <ChevronDown className="size-3.5 text-[#5C515B]" />
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[#E8DFD3] bg-white p-2 shadow-xl">
                  <div className="border-b border-[#E8DFD3] px-3 py-2">
                    <p className="truncate text-sm font-semibold text-[#181116]">{store.name}</p>
                    <p className="truncate text-xs text-[#5C515B]">{store.email}</p>
                  </div>
                  <div className="mt-1 space-y-0.5 text-sm">
                    <Link
                      to={`${base}/store`}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-[#FAF7F2]"
                    >
                      <StoreIcon className="size-4 text-[#58152F]" />
                      Store Profile
                    </Link>
                    <a
                      href={
                        import.meta.env.DEV && window.location.port === '5176'
                          ? `${window.location.protocol}//${window.location.hostname}:5173/`
                          : '/'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-[#FAF7F2]"
                    >
                      <ExternalLink className="size-4 text-[#58152F]" />
                      View Storefront
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void signOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-danger hover:bg-rose-50"
                    >
                      <LogOut className="size-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {isFetching && (
          <div aria-hidden className="h-0.5 w-full overflow-hidden bg-[#E8DFD3]/60">
            <div className="h-full w-1/2 animate-pulse bg-gradient-to-r from-[#58152F] via-[#D6B44A] to-[#58152F]" />
          </div>
        )}

        <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<PageLoading />}>
            <div key={pathname} className="animate-[fadeIn_180ms_ease-out]">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
