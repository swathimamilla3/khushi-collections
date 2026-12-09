import { ErrorState } from '@shared/ui/ErrorState';
import { Navigate, useLocation } from 'react-router';
import { useVendorAuth, useVendorSession } from '../session';
import { Layout } from './Layout';

/** Hides pages from signed-out vendors. The server is what actually protects the data. */
export function RequireVendor() {
  const session = useVendorSession();
  const { signOut } = useVendorAuth();
  const location = useLocation();

  if (session.isPending) {
    return (
      <div role="status" className="p-8">
        <p>Loading…</p>
      </div>
    );
  }
  if (session.isError) {
    return (
      <main className="p-8">
        <ErrorState
          title="The vendor dashboard is unavailable"
          message="We could not load the dashboard. Please try again."
          actionLabel="Try again"
          onAction={() => void session.refetch()}
        />
      </main>
    );
  }
  const store = session.data?.store ?? null;
  if (!store) {
    const from = location.pathname + location.search;
    return <Navigate to="/sign-in" replace state={{ from }} />;
  }
  return <Layout store={store} signOut={signOut} />;
}
