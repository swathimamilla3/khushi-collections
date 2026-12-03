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
    <div className="flex min-h-dvh items-center justify-center bg-admin-page p-4">
      <main className="w-full max-w-md rounded-3xl border border-admin-line bg-white p-6 sm:p-8">
        <p className="font-heading font-semibold wrap-anywhere">
          <StoreName /> <span className="text-muted">Admin</span>
        </p>
        <h1 className="mt-2 mb-5 text-2xl font-semibold">{title}</h1>
        {children}
      </main>
    </div>
  );
}
