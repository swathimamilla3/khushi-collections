import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { Accordion } from '@shared/ui/Accordion';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { fetchFaqs } from '../api/content';
import { SanitisedHtml } from '../components/SanitisedHtml';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';

export function FaqsPage() {
  usePageTitle('Frequently Asked Questions');
  const [params, setParams] = useSearchParams();
  const activeCategory = params.get('category') ?? '';

  const query = useQuery({
    queryKey: ['content', 'faqs', activeCategory],
    queryFn: ({ signal }) => fetchFaqs(activeCategory || undefined, signal),
  });

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'FAQs' }]} />

      <header>
        <p className="eyebrow text-brown">Help Centre</p>
        <h1 className="mt-1 text-3xl font-semibold text-button">Frequently Asked Questions</h1>
      </header>

      {query.isPending ? (
        <div role="status" aria-label="Loading FAQs" className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load FAQs"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {query.data.categories.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="FAQ categories">
              <button
                type="button"
                onClick={() => setParams({})}
                className={cx(
                  'min-h-10 rounded-full border px-4 py-1.5 text-sm font-semibold',
                  !activeCategory ? 'border-button bg-button text-white' : 'border-brown bg-white text-button',
                )}
              >
                All
              </button>
              {query.data.categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setParams({ category: cat })}
                  className={cx(
                    'min-h-10 rounded-full border px-4 py-1.5 text-sm font-semibold',
                    activeCategory === cat ? 'border-button bg-button text-white' : 'border-brown bg-white text-button',
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {query.data.items.length === 0 ? (
            <EmptyState title="No FAQs yet" message="Questions and answers will appear here soon." />
          ) : (
            <div className="rounded-card border border-line bg-white px-6 py-4">
              {query.data.items.map((item) => (
                <Accordion key={item.id} title={item.question}>
                  <SanitisedHtml html={item.answerHtml} />
                </Accordion>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
