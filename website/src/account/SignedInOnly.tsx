import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { Crown, Gift, Truck, Zap } from 'lucide-react';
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
      <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-gold/40 bg-[#FCF9F6] shadow-soft lg:grid lg:grid-cols-[0.88fr_1.12fr]">
        <div className="on-dark relative flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#4E0D26] via-[#3E081D] to-[#290412] p-7 text-white sm:p-9 lg:p-10">
          {/* Subtle top-left botanical accent */}
          <svg
            aria-hidden
            viewBox="0 0 120 120"
            className="pointer-events-none absolute -top-2 -left-2 size-28 text-white/10"
            fill="currentColor"
          >
            <path d="M18 8c18 14 30 34 32 58-22-4-40-18-48-40C-2 16 8 4 18 8zm38 20c14 14 22 32 22 52-18-4-32-16-38-34-4-12 6-24 16-18z" />
          </svg>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_18%,rgba(212,175,55,0.16),transparent_58%)]"
          />

          <div className="relative flex flex-col items-start">
            <div className="flex w-full flex-col items-center text-center">
              <img
                src="/images/brand-logo.webp"
                alt=""
                className="size-16 rounded-full border border-gold/70 bg-cream object-cover shadow-md"
              />
              <p className="mt-2.5 font-heading text-xl font-semibold tracking-[0.18em] uppercase text-white">
                Khushi
              </p>
              <p className="mt-0.5 text-[10px] tracking-[0.32em] uppercase text-gold">
                &mdash; Collections &mdash;
              </p>
            </div>

            <div className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-black/25 px-3.5 py-1 text-[11px] font-semibold tracking-[0.14em] uppercase text-gold">
              <Crown aria-hidden className="size-3.5" />
              Member Access
            </div>

            <h2 className="mt-4 font-heading text-3xl font-semibold leading-tight text-white">{title}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-white/80">{message}</p>
          </div>

          <ul className="relative mt-8 space-y-3.5 border-t border-white/15 pt-6 pb-8 text-sm text-white/90">
            <li className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gold/30 bg-white/10 text-gold">
                <Zap aria-hidden className="size-4" />
              </span>
              <span>Instant &amp; secure SMS OTP verification</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gold/30 bg-white/10 text-gold">
                <Gift aria-hidden className="size-4" />
              </span>
              <span>Unlock exclusive festive coupons &amp; member offers</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gold/30 bg-white/10 text-gold">
                <Truck aria-hidden className="size-4" />
              </span>
              <span>Track orders, save addresses &amp; manage your wishlist</span>
            </li>
          </ul>

          {/* Decorative silk drape border along bottom */}
          <svg
            aria-hidden
            viewBox="0 0 400 44"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 w-full opacity-80"
          >
            <path d="M0 16 Q110 42 220 18 T400 26 L400 44 L0 44 Z" fill="#6F1436" />
            <path
              d="M0 16 Q110 42 220 18 T400 26"
              fill="none"
              stroke="#D4AF37"
              strokeWidth="2.5"
              strokeDasharray="4 3"
            />
          </svg>
        </div>

        <div className="relative bg-[#FCF9F6] p-6 sm:p-8 lg:p-10">
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            className="pointer-events-none absolute top-3 right-3 size-20 text-button/5"
            fill="currentColor"
          >
            <path d="M80 12c-16 8-28 22-32 40 16-2 30-12 36-28 4-10 2-16-4-12zm-28 22c-12 10-20 22-22 36 12-2 22-10 26-24 2-8 0-16-4-12z" />
          </svg>
          <div className="relative">
            <SignInFlow onDone={() => undefined} embedded />
          </div>
        </div>
      </div>
    </div>
  );
}
