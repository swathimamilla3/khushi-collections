import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { type ReactNode, useEffect, useRef } from 'react';
import { type Customer, useSession } from './session';
import { useWindow } from './window-context';

interface Props {
  /** Names the page while it has nothing else to show. */
  heading: string;
  title: string;
  message: string;
  children: (customer: Customer) => ReactNode;
}

/** Shows a page to customers and asks everybody else to sign in over it. */
export function SignedInOnly({ heading, title, message, children }: Props) {
  const session = useSession();
  // Kept through a failed refresh, so a form in progress is not lost.
  const customer = session.data?.customer;
  if (customer) return children(customer);
  if (session.isPending) {
    return (
      <div role="status" aria-label="Loading" className="page-container space-y-4 py-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!session.data) {
    return (
      <ErrorState
        title="This page could not be loaded"
        message="Please try again."
        actionLabel="Try again"
        onAction={() => void session.refetch()}
      />
    );
  }
  return <AskToSignIn heading={heading} title={title} message={message} />;
}

export function AskToSignIn({ heading, title, message }: Omit<Props, 'children'>) {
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
      <h1 className="sr-only">{heading}</h1>
      <EmptyState title={title} message={message} action={<Button onClick={open}>Sign in</Button>} />
    </div>
  );
}
