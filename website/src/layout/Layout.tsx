import { usePublicConfig } from '@shared/api/public-config';
import { ErrorState } from '@shared/ui/ErrorState';
import { SkipLink } from '@shared/ui/SkipLink';
import { PageLoading } from '@shared/ui/PageLoading';
import { Suspense, useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { SignInProvider } from '../account/SignInProvider';
import { useFavicon, useStoreData } from '../store-data';
import { useGuestMerge } from '../store/merge';
import { useTabSync } from '../store/tabs';
import { captureTrackingRef } from '../store/tracking';
import { ChristmasGiftDrop } from './ChristmasGiftDrop';
import { FloatingCart } from './FloatingCart';
import { Footer } from './Footer';
import { Header } from './Header';
import { NewsletterPlace } from './newsletter-place';

/** What the server wrote into the head describes the page it answered with, not the next one. */
function useOwnHead() {
  const { pathname, search } = useLocation();
  const first = useRef(pathname + search);
  useEffect(() => {
    if (first.current !== pathname + search) document.querySelectorAll('head [data-page]').forEach((element) => element.remove());
  }, [pathname, search]);
}

/** Discourage casual image saving: block the context menu and dragging on images.
 *  (Not real protection — anything on screen can still be captured — but it stops the easy right-click → Save.) */
function useImageGuard() {
  useEffect(() => {
    const isImage = (target: EventTarget | null) => target instanceof Element && target.closest('img, picture');
    const onContextMenu = (event: MouseEvent) => {
      if (isImage(event.target)) event.preventDefault();
    };
    const onDragStart = (event: DragEvent) => {
      if (isImage(event.target)) event.preventDefault();
    };
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('dragstart', onDragStart);
    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('dragstart', onDragStart);
    };
  }, []);
}

export function Layout() {
  const { pathname, search } = useLocation();
  const data = useStoreData();
  const config = usePublicConfig();
  useFavicon();
  useOwnHead();
  useTabSync();
  useGuestMerge();
  useImageGuard();
  useEffect(() => {
    captureTrackingRef(search);
  }, [search]);

  return (
    <SignInProvider>
      <NewsletterPlace>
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
              <Suspense fallback={<PageLoading />}>
                <div key={pathname} className="page-enter">
                  <Outlet />
                </div>
              </Suspense>
            )}
          </main>
          <Footer data={data} />
          <FloatingCart />
          <ChristmasGiftDrop />
          <ScrollRestoration />
        </div>
      </NewsletterPlace>
    </SignInProvider>
  );
}
