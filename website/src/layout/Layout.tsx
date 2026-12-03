import { usePublicConfig } from '@shared/api/public-config';
import { ErrorState } from '@shared/ui/ErrorState';
import { SkipLink } from '@shared/ui/SkipLink';
import { useEffect } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';
import { type StoreData, storeData } from '../store-data';
import { Footer } from './Footer';
import { Header } from './Header';
import { FloatingSocial } from './social';

export function Layout({ data = storeData }: { data?: StoreData }) {
  const config = usePublicConfig();
  const storeName = config.data?.storeName;
  useEffect(() => {
    if (storeName) document.title = storeName;
  }, [storeName]);

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <Header data={data} />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {config.isError ? (
          <ErrorState
            title="The store is unavailable"
            message="We could not load the store. Please try again."
            actionLabel="Try again"
            onAction={() => void config.refetch()}
          />
        ) : (
          <Outlet />
        )}
      </main>
      <FloatingSocial social={data.social} />
      <Footer data={data} />
      <ScrollRestoration />
    </div>
  );
}
