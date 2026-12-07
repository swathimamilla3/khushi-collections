import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { paths } from '../route-map';

interface Props {
  className?: string;
  label?: string;
  /** Closes the menu that holds the link. */
  onLeave?: () => void;
  children: ReactNode;
}

/** Leads to the account page (which shows the full-page sign-in/sign-up view when signed out). */
export function AccountLink({ className, label, onLeave, children }: Props) {
  return (
    <Link to={paths.account} aria-label={label} className={className} onClick={() => onLeave?.()}>
      {children}
    </Link>
  );
}
