import type { MouseEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { paths } from '../route-map';
import { useSession } from './session';
import { useWindow } from './window-context';

interface Props {
  className?: string;
  label?: string;
  /** Closes the menu that holds the link. */
  onLeave?: () => void;
  children: ReactNode;
}

/** Leads to the account or, when signed out, opens sign-in over the current page. */
export function AccountLink({ className, label, onLeave, children }: Props) {
  const session = useSession();
  const { signIn } = useWindow();
  // While this is unknown the link leads to the account page, which finds out.
  const signedOut = session.isSuccess && session.data.customer === null;

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!signedOut || newTab) {
      onLeave?.();
      return;
    }
    event.preventDefault();
    // Safari does not focus a link that is clicked, and the window returns focus to where it was.
    event.currentTarget.focus({ preventScroll: true });
    // The menu first gives focus back to its own button.
    if (onLeave) flushSync(onLeave);
    signIn();
  };

  return (
    <Link to={paths.account} aria-label={label} aria-haspopup={signedOut ? 'dialog' : undefined} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}
