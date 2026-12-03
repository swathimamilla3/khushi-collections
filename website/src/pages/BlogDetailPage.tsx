import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { ErrorState } from '@shared/ui/ErrorState';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { fetchBlogDetail } from '../api/content';
import { isNotFound } from '../api/products';
import { SanitisedHtml } from '../components/SanitisedHtml';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { NotFoundPage } from './NotFoundPage';

export function BlogDetailPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['content', 'blog', slug],
    queryFn: ({ signal }) => fetchBlogDetail(slug, signal),
  });

  usePageTitle(query.data?.title ?? 'Article');

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading article" className="page-container space-y-6 py-10">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    );
  }

  if (isNotFound(query.error)) return <NotFoundPage />;

  if (query.isError) {
    return (
      <ErrorState
        title="Could not load this article"
        message={errorText(query.error)}
        actionLabel="Try again"
        onAction={() => void query.refetch()}
      />
    );
  }

  const post = query.data;

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: paths.home },
          { label: 'Blogs', href: paths.blogs },
          { label: post.title },
        ]}
      />

      <article className="mx-auto max-w-3xl space-y-6 rounded-card border border-line bg-white p-6 md:p-10">
        <header className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {post.tags.map((t) => (
              <Link key={t} to={`${paths.blogs}?tag=${encodeURIComponent(t)}`}>
                <Badge tone="muted">{t}</Badge>
              </Link>
            ))}
          </div>
          <h1 className="text-3xl font-semibold text-button md:text-4xl">{post.title}</h1>
          <p className="text-sm text-muted">
            {post.author ? `By ${post.author} · ` : ''}
            {new Date(post.publishedAt).toLocaleDateString('en-IN')}
          </p>
        </header>

        {post.coverImage && (
          <SafeImage src={post.coverImage} alt={post.title} className="aspect-16/9 w-full rounded-3xl object-cover" />
        )}

        <SanitisedHtml html={post.bodyHtml} />
      </article>
    </div>
  );
}
