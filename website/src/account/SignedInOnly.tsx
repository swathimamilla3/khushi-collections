import { usePublicConfig } from '@shared/api/public-config';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { type ReactNode, useEffect } from 'react';
import { type Customer, useSession } from './session';
import { SignInFlow, SignInHero } from './SignInFlow';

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
  const storeName = usePublicConfig().data?.storeName ?? 'Khushi Collections';
  // While the sign-in screen is up, hide the footer below it so the card stays the focus.
  useEffect(() => {
    document.body.classList.add('auth-only');
    return () => document.body.classList.remove('auth-only');
  }, []);
  return (
    <div className="page-container py-8 md:py-12">
      <h1 className="sr-only">{heading}</h1>
      <div className="mx-auto max-w-md overflow-hidden rounded-3xl border border-gold/40 bg-white shadow-soft">
        <SignInHero storeName={storeName} title={title} subtitle={message} flush />
        <div className="p-5 sm:p-6">
          <SignInFlow onDone={() => undefined} embedded />
        </div>
      </div>
    </div>
  );
}
