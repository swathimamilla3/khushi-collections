import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-12 text-center">
      <p className="text-sm text-(--color-muted)">404</p>
      <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Page not found</h1>
      <p className="mt-2 text-(--color-muted)">The page you are looking for does not exist.</p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-(--radius) bg-(--color-primary) px-5 py-3 text-(--color-on-primary)"
      >
        Back to admin home
      </Link>
    </div>
  );
}
