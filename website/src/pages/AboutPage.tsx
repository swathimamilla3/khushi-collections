import { errorText } from '@shared/api/client';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { fetchAboutPage } from '../api/content';
import { SanitisedHtml } from '../components/SanitisedHtml';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';

export function AboutPage() {
  usePageTitle('About Us');
  const query = useQuery({
    queryKey: ['content', 'about'],
    queryFn: ({ signal }) => fetchAboutPage(signal),
  });

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading about page" className="page-container space-y-6 py-10">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-40 w-full rounded-card" />
        <Skeleton className="h-40 w-full rounded-card" />
      </div>
    );
  }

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

  const data = query.data;
  const sections = [
    { title: data.heritageTitle, html: data.heritageBodyHtml },
    { title: data.artisanTitle, html: data.artisanBodyHtml },
    { title: data.storyTitle, html: data.storyBodyHtml },
  ].filter((s) => s.title || s.html);

  return (
    <div className="page-container space-y-10 py-8">
      <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'About Us' }]} />

      <header className="rounded-card border border-line bg-white p-6 md:p-10">
        <p className="eyebrow text-brown">Our Story</p>
        <h1 className="mt-2 text-3xl font-semibold text-button md:text-4xl">{data.heroTitle}</h1>
        {data.heroSubtitle && <p className="mt-3 max-w-2xl text-muted">{data.heroSubtitle}</p>}
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        {sections.map((section) => (
          <section key={section.title} className="rounded-3xl border border-line bg-white p-6">
            {section.title && <h2 className="text-xl font-semibold text-button">{section.title}</h2>}
            {section.html && <SanitisedHtml html={section.html} className="mt-3 text-sm" />}
          </section>
        ))}
      </div>

      {data.footerNote && (
        <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">{data.footerNote}</p>
      )}
    </div>
  );
}
