import { errorText } from '@shared/api/client';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { fetchStaticPage } from '../api/content';
import { isNotFound } from '../api/products';
import { SanitisedHtml } from '../components/SanitisedHtml';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { NotFoundPage } from './NotFoundPage';

export function PolicyPage({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ['content', 'page', slug],
    queryFn: ({ signal }) => fetchStaticPage(slug, signal),
  });

  usePageTitle(query.data?.title ?? 'Store Policy');

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading page" className="page-container space-y-6 py-10">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full rounded-card" />
      </div>
    );
  }

  if (isNotFound(query.error)) return <NotFoundPage />;

  if (query.isError) {
    return (
      <ErrorState
        title="Could not load this page"
        message={errorText(query.error)}
        actionLabel="Try again"
        onAction={() => void query.refetch()}
      />
    );
  }

  const page = query.data;

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: page.title }]} />

      <article className="mx-auto max-w-3xl space-y-6 rounded-card border border-line bg-white p-6 md:p-10">
        <h1 className="text-3xl font-semibold text-button">{page.title}</h1>
        {page.isPlaceholder && (
          <p role="note" className="rounded-2xl border border-gold bg-cream p-4 text-sm text-dark">
            Placeholder policy text: the store owner must replace this text before launch.
          </p>
        )}
        <SanitisedHtml html={page.bodyHtml} />
      </article>
    </div>
  );
}
