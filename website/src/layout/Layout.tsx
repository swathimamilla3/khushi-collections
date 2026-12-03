import { usePublicConfig } from '@shared/api/public-config';
import { ErrorState } from '@shared/ui/ErrorState';
import { SkipLink } from '@shared/ui/SkipLink';
import { Outlet, ScrollRestoration } from 'react-router';
import { SignInProvider } from '../account/SignInProvider';
import { useFavicon, useStoreData } from '../store-data';
import { useGuestMerge } from '../store/merge';
import { useTabSync } from '../store/tabs';
import { Footer } from './Footer';
import { Header } from './Header';
import { FloatingSocial } from './social';

export function Layout() {
  const data = useStoreData();
  const config = usePublicConfig();
  useFavicon();
  useTabSync();
  useGuestMerge();

  return (
    <SignInProvider>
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
    </SignInProvider>
  );
}
