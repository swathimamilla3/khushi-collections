import { ErrorState } from '@shared/ui/ErrorState';
import { StoreName } from '@shared/ui/StoreName';
import { usePublicConfig } from '@shared/api/public-config';
import { Navigate, useLocation } from 'react-router';
import { useAdminAuth, useAdminSession } from '../session';
import { Layout } from './Layout';

/** Hides pages from people who are not signed in. What protects the data is the server. */
export function RequireAdmin() {
  const session = useAdminSession();
  const config = usePublicConfig();
  const { signOut } = useAdminAuth();
  const location = useLocation();

  if (session.isPending) {
    return (
      <div role="status" className="p-8">
        <StoreName />
        <p>Loading…</p>
      </div>
    );
  }
  if (!session.data) {
    return (
      <main>
        <ErrorState
          title="The admin panel is unavailable"
          message="We could not load the admin panel. Please try again."
          actionLabel="Try again"
          onAction={() => {
            void session.refetch();
            if (config.isError) void config.refetch();
          }}
        />
      </main>
    );
  }
  const { admin } = session.data;
  if (!admin) {
    const from = location.pathname + location.search;
    return <Navigate to="/sign-in" replace state={{ from }} />;
  }
  return <Layout session={{ name: admin.name, signOut }} />;
}
