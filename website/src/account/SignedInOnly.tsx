import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreName } from '@shared/ui/StoreName';
import { Gift, ShieldCheck, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { type Customer, useSession } from './session';
import { SignInFlow } from './SignInFlow';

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
  return (
    <div className="page-container py-8 md:py-12">
      <h1 className="sr-only">{heading}</h1>
      <div className="mx-auto max-w-5xl overflow-hidden rounded-[2rem] border border-gold/55 bg-white shadow-soft lg:grid lg:grid-cols-[0.95fr_1.15fr]">
        <div className="on-dark relative flex flex-col justify-between bg-gradient-to-br from-[#1b0d15] via-[#341023] to-button p-7 text-white sm:p-9 lg:p-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(212,175,55,0.18),transparent_60%)]"
          />
          <div className="relative">
            <div className="flex items-center gap-3">
              <img
                src="/images/brand-logo.webp"
                alt=""
                className="size-12 shrink-0 rounded-full border border-gold/70 bg-cream object-cover"
              />
              <div>
                <p className="eyebrow flex items-center gap-1.5 text-gold">
                  <Sparkles aria-hidden className="size-3.5" />
                  Member Access
                </p>
                <p className="font-heading text-lg font-semibold text-white">
                  <StoreName />
                </p>
              </div>
            </div>
            <h2 className="mt-6 font-heading text-2xl font-semibold leading-tight text-white sm:text-3xl">{title}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-line/90">{message}</p>
          </div>

          <ul className="relative mt-8 space-y-3 border-t border-gold/25 pt-6 text-sm text-line/95">
            <li className="flex items-center gap-2.5">
              <ShieldCheck aria-hidden className="size-4 shrink-0 text-gold" />
              <span>Instant &amp; secure SMS OTP verification</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Gift aria-hidden className="size-4 shrink-0 text-gold" />
              <span>Unlock exclusive festive coupons &amp; member offers</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Sparkles aria-hidden className="size-4 shrink-0 text-gold" />
              <span>Track orders, save addresses &amp; manage your wishlist</span>
            </li>
          </ul>
        </div>

        <div className="p-6 sm:p-8 lg:p-10">
          <SignInFlow onDone={() => undefined} embedded />
        </div>
      </div>
    </div>
  );
}
