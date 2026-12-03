import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Pagination } from '@shared/ui/Pagination';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { fetchBlogs } from '../api/content';
import { usePageTitle } from '../page-title';
import { blogPath, paths } from '../route-map';

export function BlogsPage() {
  usePageTitle('Blogs');
  const [params, setParams] = useSearchParams();
  const tag = params.get('tag') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const query = useQuery({
    queryKey: ['content', 'blogs', { tag, page }],
    queryFn: ({ signal }) => fetchBlogs({ ...(tag ? { tag } : {}), page }, signal),
  });

  const hrefFor = (nextPage: number) => {
    const sp = new URLSearchParams(params);
    if (nextPage <= 1) sp.delete('page');
    else sp.set('page', String(nextPage));
    const qs = sp.toString();
    return qs ? `${paths.blogs}?${qs}` : paths.blogs;
  };

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'Blogs' }]} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow text-brown">Stories & Guides</p>
          <h1 className="mt-1 text-3xl font-semibold text-button">Journal</h1>
        </div>
        {tag && (
          <Button variant="secondary" onClick={() => setParams({})}>
            Clear tag: {tag}
          </Button>
        )}
      </div>

      {query.isPending ? (
        <div role="status" aria-label="Loading articles" className="grid gap-6 md:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-72 rounded-card" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load articles"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          title="No articles yet"
          message={tag ? 'No articles match this tag.' : 'Articles will appear here once published.'}
        />
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {query.data.items.map((post) => (
              <article key={post.id} className="flex flex-col overflow-hidden rounded-card border border-line bg-white">
                {post.coverImage && (
                  <SafeImage src={post.coverImage} alt={post.title} className="aspect-16/10 w-full object-cover" />
                )}
                <div className="flex flex-1 flex-col justify-between gap-4 p-6">
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {post.tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setParams({ tag: t })}
                          className="rounded-full"
                        >
                          <Badge tone="muted">{t}</Badge>
                        </button>
                      ))}
                    </div>
                    <h2 className="text-xl font-semibold text-button">
                      <Link to={blogPath(post.slug)} className="hover:underline">
                        {post.title}
                      </Link>
                    </h2>
                    {post.excerpt && <p className="text-sm text-muted">{post.excerpt}</p>}
                  </div>
                  <p className="text-xs text-muted">
                    {post.author ? `${post.author} · ` : ''}
                    {new Date(post.publishedAt).toLocaleDateString('en-IN')}
                  </p>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={query.data.page} pageCount={query.data.pageCount} hrefFor={hrefFor} />
        </>
      )}
    </div>
  );
}
