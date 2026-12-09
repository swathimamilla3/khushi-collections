import { type ReactNode, useEffect } from 'react';

/** The frame around the vendor sign-in and registration pages. */
export function SignedOutPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Vendor`;
  }, [title]);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-cream via-white to-line/60 p-4">
      <main className="w-full max-w-lg rounded-3xl border border-gold/60 bg-white p-6 shadow-soft sm:p-8">
        <p className="font-heading text-lg font-semibold text-button">
          Khushi Collections <span className="font-normal text-muted">Vendor</span>
        </p>
        <h1 className="mt-4 font-heading text-2xl font-semibold text-dark">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </main>
    </div>
  );
}
