import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreName } from '@shared/ui/StoreName';
import { useQuery } from '@tanstack/react-query';
import { startTransition, useEffect, useState } from 'react';
import { type HomeData, homeQuery } from '../api/home';
import { HeroSlider } from '../home/HeroSlider';
import { SectionBoundary } from '../home/SectionBoundary';
import { Categories, Newsletter, PriceStrip, Row, SocialFeed, StorySection, Values } from '../home/sections';
import { usePageTitle } from '../page-title';
import { useStoreData } from '../store-data';

let visited = false;

/** Someone who comes new sees the top first; what is below follows without holding up the page. */
function useLater(): boolean {
  const [now, setNow] = useState(() => {
    const [entry] = performance.getEntriesByType?.('navigation') ?? [];
    // Whoever comes back is taken to where they were, so everything must be there.
    return visited || !(entry && 'type' in entry && entry.type === 'navigate');
  });
  useEffect(() => {
    visited = true;
    startTransition(() => setNow(true));
  }, []);
  return now;
}

export function HomePage() {
  usePageTitle();
  const { data, isError, isFetching, refetch } = useQuery(homeQuery);
  const later = useLater();
  const retry = { retry: () => void refetch(), retrying: isFetching };

  if (!data) {
    return (
      <>
        <Welcome hidden={!isError} />
        {isError ? (
          <ErrorState title="The home page could not be loaded" message="Please try again." actionLabel="Try again" onAction={retry.retry} />
        ) : (
          <div role="status" aria-label="Loading home page">
            <Skeleton className="h-27 rounded-none md:h-19" />
            <Skeleton className="mt-px h-[26rem] rounded-none md:h-[34rem]" />
            <div className="page-container grid grid-cols-2 gap-4 py-12 md:grid-cols-4">
              {[0, 1, 2, 3].map((n) => (
                <Skeleton key={n} className="aspect-square rounded-card" />
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  const hasGoods = data.slides.length > 0 || data.categories !== null || data.rows.length > 0;
  return (
    <>
      {/* The one main heading: shown only when no slide introduces the store. */}
      <Welcome hidden={data.slides.length > 0} />
      {data.prices && hasGoods && (
        <SectionBoundary>
          <PriceStrip data={data.prices} />
        </SectionBoundary>
      )}
      {data.slides.length > 0 && (
        <SectionBoundary>
          <HeroSlider slides={data.slides} />
        </SectionBoundary>
      )}
      {data.categories && (
        <SectionBoundary>
          <Categories data={data.categories} {...retry} />
        </SectionBoundary>
      )}
      {!hasGoods && <EmptyState title="Our collection is on its way" message="Please visit again soon." />}
      {later && <Below data={data} {...retry} />}
    </>
  );
}

function Below({ data, ...retry }: { data: HomeData; retry: () => void; retrying: boolean }) {
  const { subscribe } = useStoreData();
  return (
    <>
      {data.rows.map((row) => (
        <SectionBoundary key={row.flag}>
          <Row data={row} {...retry} />
        </SectionBoundary>
      ))}
      {data.story && (
        <SectionBoundary>
          <StorySection data={data.story} />
        </SectionBoundary>
      )}
      {data.social && (
        <SectionBoundary>
          <SocialFeed data={data.social} />
        </SectionBoundary>
      )}
      {data.values && (
        <SectionBoundary>
          <Values data={data.values} />
        </SectionBoundary>
      )}
      {data.newsletter && subscribe && (
        <SectionBoundary>
          <Newsletter data={data.newsletter} subscribe={subscribe} />
        </SectionBoundary>
      )}
    </>
  );
}

function Welcome({ hidden }: { hidden: boolean }) {
  return (
    <div className={hidden ? 'sr-only' : 'page-container py-12 text-center md:py-16'}>
      <p className="eyebrow text-brown">Welcome to</p>
      <h1 className="mt-2 text-4xl font-semibold text-button md:text-5xl">
        <StoreName />
      </h1>
    </div>
  );
}
