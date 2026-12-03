import { cx } from '@shared/cx';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { type AdminNavGroup, type AdminNavItem, adminHome, adminNav } from '../route-map';

const isWithin = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin" className="on-dark p-3 text-navy-muted">
      <SidebarLink item={adminHome} onNavigate={onNavigate} />
      {adminNav.map((group) => (
        <Group key={group.label} group={group} onNavigate={onNavigate} />
      ))}
    </nav>
  );
}

function Group({ group, onNavigate }: { group: AdminNavGroup; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = group.items.some((item) => isWithin(pathname, item.href));
  // Open until the user chooses otherwise, so every page is one click away.
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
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
        cx('flex min-h-10 items-center rounded-lg px-3', isActive ? 'bg-brown text-white' : 'hover:bg-white/10')
      }
    >
      {item.label}
    </NavLink>
  );
}
