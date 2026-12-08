import { usePublicConfig } from '@shared/api/public-config';
import { StoreName } from '@shared/ui/StoreName';
import { type ReactNode, useEffect } from 'react';

/** The frame of the pages around sign-in. */
export function SignedOutPage({ title, children }: { title: string; children: ReactNode }) {
  const storeName = usePublicConfig().data?.storeName;
  useEffect(() => {
    document.title = storeName ? `${title} | ${storeName}` : title;
  }, [title, storeName]);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-cream via-white to-line/60 p-4">
      <main className="w-full max-w-md rounded-3xl border border-gold/60 bg-white p-6 shadow-soft sm:p-8">
        <div className="flex items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}images/brand-logo.webp`}
            alt=""
            className="size-11 shrink-0 rounded-full border border-gold/60 object-cover shadow-xs"
          />
          <p className="font-heading text-lg font-semibold text-button wrap-anywhere">
            <StoreName /> <span className="font-normal text-muted">Admin</span>
          </p>
        </div>
        <h1 className="mt-4 mb-5 font-heading text-2xl font-semibold text-dark">{title}</h1>
        {children}
      </main>
    </div>
  );
}
