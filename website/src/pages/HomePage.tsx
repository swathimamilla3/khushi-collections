import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreName } from '@shared/ui/StoreName';
import { useQuery } from '@tanstack/react-query';
import { Gift, Snowflake, Sparkles } from 'lucide-react';
import { startTransition, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { type HomeData, homeQuery } from '../api/home';
import { ProductRow } from '../catalogue/ProductRow';
import { HeroSlider } from '../home/HeroSlider';
import { SectionBoundary } from '../home/SectionBoundary';
import { CategoryTicker, OfferTicker } from '../home/Tickers';
import { Categories, PriceStrip, Row, SocialFeed, StorySection, Values } from '../home/sections';
import { usePageTitle } from '../page-title';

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
      {hasGoods && <ChristmasBanner />}
      {hasGoods && <OfferTicker />}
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
      {data.categories && data.categories.items.length > 0 && (
        <SectionBoundary>
          <CategoryTicker items={data.categories.items} />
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

function ChristmasBanner() {
  return (
    <div className="on-dark relative overflow-hidden border-b border-gold/40 bg-gradient-to-r from-[#123524] via-button to-[#123524] text-white">
      <div className="page-container flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 py-2 text-xs sm:text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide text-gold">
          <Snowflake aria-hidden className="size-4" />
          CHRISTMAS GRAND SALE
        </span>
        <span className="text-white/95">Up to 90% Off across Sarees, Half Sarees &amp; Dresses</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-gold/70 bg-black/25 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-gold">
          <Gift aria-hidden className="size-3.5" />
          CODE: XMAS90
        </span>
        <Link to="/products?flag=festive" className="inline-flex items-center gap-1 font-semibold text-gold underline underline-offset-4 hover:text-white">
          Shop Deals <Sparkles aria-hidden className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

const EXTRA_RAILS = [
  { flag: 'new-arrival', title: 'New Arrivals' },
  { flag: 'trending', title: 'Trending Now' },
  { flag: 'bestseller', title: 'Favourites & Bestsellers' },
  { flag: 'festive', title: 'Festive Collection' },
  { flag: 'weekend-sale', title: 'Weekend Sale' },
  { flag: 'regular', title: 'Regular Collection' },
] as const;

function Below({ data, ...retry }: { data: HomeData; retry: () => void; retrying: boolean }) {
  const shownFlags = new Set(data.rows.map((r) => r.flag));
  const extraRails = EXTRA_RAILS.filter((rail) => !shownFlags.has(rail.flag));
  return (
    <>
      {data.rows.map((row) => (
        <SectionBoundary key={row.flag}>
          <Row data={row} {...retry} />
        </SectionBoundary>
      ))}
      {extraRails.map((rail) => (
        <SectionBoundary key={rail.flag}>
          <div className="page-container">
            <ProductRow title={rail.title} flag={rail.flag} />
          </div>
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
