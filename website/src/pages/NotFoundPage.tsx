import { buttonClass } from '@shared/ui/Button';
import { Link } from 'react-router';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <div className="page-container py-16 text-center">
      <p className="eyebrow text-brown">404</p>
      <h1 className="mt-2 text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">The page you are looking for does not exist.</p>
      <Link to={paths.home} className={`mt-6 ${buttonClass()}`}>
        Back to home
      </Link>
    </div>
  );
}
