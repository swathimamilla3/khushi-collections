import { IconButton, iconButtonClass } from '@shared/ui/IconButton';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreWordmark } from '@shared/ui/StoreName';
import { Coins, Heart, Menu, Search, ShoppingBag, Store, User } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { formatMoney } from '@shared/money';
import { walletQuery } from '../api/wallet';
import { useSession } from '../account/session';
import { type ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AccountLink } from '../account/AccountLink';
import { categoryPath, paths } from '../route-map';
import type { StoreData } from '../store-data';
import { MobileMenu } from './MobileMenu';
import { type NavItem, PriorityNav } from './PriorityNav';
import { SearchForm } from './SearchForm';

export function Header({ data }: { data: StoreData }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const items = useMemo<NavItem[]>(
    () => [
      { label: 'All Products', href: paths.products },
      ...data.categories.slice(0, 6).map((c) => ({ label: c.name, href: categoryPath(c.slug) })),
      { label: 'Bestsellers', href: paths.bestsellers, accent: true },
    ],
    [data.categories],
  );

  const vendorRegisterUrl =
    import.meta.env.DEV && typeof window !== 'undefined' && window.location.port === '5173'
      ? `${window.location.protocol}//${window.location.hostname}:5176/vendor/register`
      : '/vendor/register';

  return (
    <header className="relative z-20 border-b border-line/80 bg-cream/85 backdrop-blur-xl">
      <div className="page-container flex min-h-14 items-center py-1.5 max-sm:px-1 sm:min-h-16 sm:gap-1 sm:py-2 lg:gap-8">
        <IconButton label="Open menu" onClick={() => setMenuOpen(true)} className="sm:-ml-2 lg:hidden">
          <Menu aria-hidden />
        </IconButton>
        <Link to={paths.home} className="group flex min-h-11 min-w-0 flex-1 items-center gap-2.5 lg:max-w-80 lg:flex-none">
          <img
            src={data.logo}
            alt=""
            width={160}
            height={160}
            className="h-9 w-9 shrink-0 rounded-full border border-gold/50 object-cover shadow-sm transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10"
          />
          <StoreWordmark />
        </Link>
        <div className="hidden min-w-0 flex-1 justify-center lg:flex">
          <div className="w-full max-w-xl">
            <SearchForm hints={data.searchHints} />
          </div>
        </div>
        <IconButton label="Search" aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)} className="lg:hidden">
          <Search aria-hidden />
        </IconButton>
        <a
          href={vendorRegisterUrl}
          className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-brown/40 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-button transition hover:border-button hover:bg-button hover:text-white sm:inline-flex"
        >
          <Store aria-hidden className="size-3.5" />
          Register Store
        </a>
        <WalletChip />
        <AccountLink label="Account" className={iconButtonClass}>
          <User aria-hidden />
        </AccountLink>
        <IconLink to={paths.wishlist} label="Wishlist" count={data.wishlistCount}>
          <Heart aria-hidden />
        </IconLink>
        <IconLink to={paths.cart} label="Cart" count={data.cartCount}>
          <ShoppingBag aria-hidden />
        </IconLink>
      </div>
      {searchOpen && (
        <div className="page-container pb-3 lg:hidden">
          <SearchForm hints={data.searchHints} onSearched={() => setSearchOpen(false)} />
        </div>
      )}
      <nav aria-label="Main" className="hidden border-t border-line lg:block">
        <div className="page-container">
          {data.categoriesStatus === 'loading' ? (
            <div role="status" aria-label="Loading categories" className="flex min-h-11 items-center gap-6">
              {[0, 1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-4 w-24" />
              ))}
            </div>
          ) : (
            <PriorityNav items={items} />
          )}
        </div>
      </nav>
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} data={data} />
    </header>
  );
}

/** A small Khushi Wallet balance pill, shown to signed-in customers. */
function WalletChip() {
  const session = useSession();
  const signedIn = Boolean(session.data?.customer);
  const wallet = useQuery({ ...walletQuery, enabled: signedIn });
  if (!signedIn || !wallet.data) return null;
  return (
    <Link
      to={paths.account}
      aria-label={`Khushi Wallet balance ${formatMoney(wallet.data.balance)}`}
      className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-button transition hover:bg-gold/20 sm:inline-flex"
    >
      <Coins aria-hidden className="size-3.5 text-gold-deep" />
      {formatMoney(wallet.data.balance)}
    </Link>
  );
}

interface IconLinkProps {
  to: string;
  label: string;
  count?: number;
  children: ReactNode;
}

function IconLink({ to, label, count = 0, children }: IconLinkProps) {
  const name = count > 0 ? `${label}, ${count} ${count === 1 ? 'item' : 'items'}` : label;
  return (
    <Link to={to} aria-label={name} className={iconButtonClass}>
      {children}
      {count > 0 && (
        <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-button px-1 text-center text-xs leading-5 text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
