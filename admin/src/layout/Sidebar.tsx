import { cx } from '@shared/cx';
import { Button } from '@shared/ui/Button';
import { StoreName } from '@shared/ui/StoreName';
import { useToast } from '@shared/ui/toast-context';
import { ChevronDown, LogOut } from 'lucide-react';
import { useId, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { type AdminNavGroup, type AdminNavItem, adminHome, adminNav } from '../route-map';
import type { AdminSession } from '../session';

const isWithin = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export function Sidebar({
  session = null,
  onNavigate,
}: {
  session?: AdminSession | null;
  onNavigate?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const signOut = async () => {
    if (!session) return;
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
    <nav aria-label="Admin" className="on-dark flex min-h-full flex-col justify-between p-3 text-navy-muted">
      <div>
        <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-gold/30 bg-white/5 px-3 py-2.5">
          <img
            src={`${import.meta.env.BASE_URL}images/brand-logo.webp`}
            alt=""
            className="size-9 shrink-0 rounded-full border border-gold/60 object-cover"
          />
          <span className="min-w-0 font-heading text-sm font-semibold leading-tight text-white">
            <StoreName /> <span className="font-normal text-gold">Admin</span>
          </span>
        </div>
        <SidebarLink item={adminHome} onNavigate={onNavigate} />
        {adminNav.map((group) => (
          <Group key={group.label} group={group} onNavigate={onNavigate} />
        ))}
      </div>
      {session && (
        <div className="mt-4 border-t border-gold/25 pt-3">
          <p className="mb-2 truncate px-2 text-xs text-navy-muted">{session.name}</p>
          <Button
            variant="secondary"
            loading={busy}
            onClick={() => void signOut()}
            className="w-full justify-center gap-2 border-gold/45 bg-white/10 text-white hover:bg-white/20"
          >
            <LogOut aria-hidden className="size-4" />
            Sign out
          </Button>
        </div>
      )}
    </nav>
  );
}

function Group({ group, onNavigate }: { group: AdminNavGroup; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = group.items.some((item) => isWithin(pathname, item.href));
  // By default only the current page's group is open; a manual toggle then takes over.
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? active;
  const id = useId();
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOverride(!open)}
        className={cx('eyebrow flex min-h-10 w-full items-center justify-between rounded-lg px-3', active && 'text-white')}
      >
        {group.label}
        <ChevronDown aria-hidden className={cx('size-4', open && 'rotate-180')} />
      </button>
      <ul id={id} hidden={!open}>
        {group.items.map((item) => (
          <li key={item.href}>
            <SidebarLink item={item} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function SidebarLink({ item, onNavigate }: { item: AdminNavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.href}
      end={item.href === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        cx(
          'flex min-h-10 items-center rounded-lg px-3',
          isActive ? 'border-l-2 border-gold bg-button text-white' : 'hover:bg-white/10',
        )
      }
    >
      {item.label}
    </NavLink>
  );
}
