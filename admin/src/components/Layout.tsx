import { useEffect } from 'react';
import { Link, Outlet } from 'react-router';
import { usePublicConfig } from '../api/public-config';
import { ErrorMessage } from './ErrorMessage';
import { StoreName } from './StoreName';

const container = 'mx-auto w-full max-w-(--page-width) px-4 md:px-8';

export function Layout() {
  const { data, isError, refetch } = usePublicConfig();
  useEffect(() => {
    if (data) document.title = `Admin | ${data.storeName}`;
  }, [data]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-(--color-bg) focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-(--color-border)">
        <div className={`${container} flex min-h-16 items-center py-3`}>
          <Link to="/" className="text-xl font-semibold">
            <StoreName /> <span className="text-(--color-muted)">Admin</span>
          </Link>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={`${container} flex-1 py-8 outline-none`}>
        {isError ? (
          <ErrorMessage
            title="The admin panel is unavailable"
            message="We could not load the admin panel. Please try again."
            actionLabel="Try again"
            onAction={() => void refetch()}
          />
        ) : (
          <Outlet />
        )}
      </main>
      <footer className="border-t border-(--color-border) bg-(--color-surface)">
        <div className={`${container} py-6 text-sm text-(--color-muted)`}>
          © {new Date().getFullYear()} <StoreName />
        </div>
      </footer>
    </div>
  );
}
