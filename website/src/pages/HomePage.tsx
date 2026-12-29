import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreName } from '@shared/ui/StoreName';
import { useQuery } from '@tanstack/react-query';
import { cx } from '@shared/cx';
import { ChevronLeft, ChevronRight, Headphones, ShieldCheck, Truck } from 'lucide-react';
import { startTransition, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { type HomeData, homeQuery } from '../api/home';
import { categoriesQuery } from '../api/store';
import { ProductRow } from '../catalogue/ProductRow';
import { HeroSlider } from '../home/HeroSlider';
import { MobileHero } from '../home/MobileHero';
// import { StoreRails } from '../home/StoreRails'; // Stores near you — hidden for now
import { SectionBoundary } from '../home/SectionBoundary';
import { CategoryTicker } from '../home/Tickers';
// FounderSection is temporarily hidden (see below); re-add to this import to restore it.
import { Categories, PriceStrip, Row, SocialFeed, Values } from '../home/sections';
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
  const { data: categoryTree } = useQuery(categoriesQuery);
  const later = useLater();
  const retry = { retry: () => void refetch(), retrying: isFetching };

  const tickerCategories = useMemo(() => {
    if (categoryTree && categoryTree.length > 0) {
      const subs = categoryTree.flatMap((cat) => (cat.children.length > 0 ? cat.children : [cat]));
      if (subs.length > 0) return subs;
    }
    return data?.categories?.items ?? [];
  }, [categoryTree, data?.categories?.items]);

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
      {hasGoods && <NewYearBannerCarousel />}
      {tickerCategories.length > 0 && (
        <SectionBoundary>
          <CategoryTicker items={tickerCategories} />
        </SectionBoundary>
      )}
      {hasGoods && <TrustStrip />}
      {data.prices && hasGoods && (
        <SectionBoundary>
          <PriceStrip data={data.prices} />
        </SectionBoundary>
      )}
      {data.slides.length > 0 && (
        <SectionBoundary>
          {/* Phones get the pre-composed festive banners; md+ keeps the dynamic slider. */}
          <MobileHero />
          <div className="max-md:hidden lg:hidden">
            <HeroSlider slides={data.slides} />
          </div>
        </SectionBoundary>
      )}
      {data.categories && (
        <SectionBoundary>
          <Categories data={data.categories} {...retry} />
        </SectionBoundary>
      )}
      {/* Stores near you — hidden for now
      <SectionBoundary>
        <StoreRails />
      </SectionBoundary>
      */}
      {!hasGoods && <EmptyState title="Our collection is on its way" message="Please visit again soon." />}
      {later && <Below data={data} {...retry} />}
    </>
  );
}

const HERO_BANNERS = [
  {
    src: '/images/new-year-banner.jpg',
    to: '/products',
    label: 'New Year 2027 Grand Sale — Up to 90% off across dresses, frocks and festive wear. Extra 20% off with code NEWYEAR27. Shop the deals.',
    alt: 'New Year 2027 Grand Sale — Up to 90% off across dresses, frocks and festive wear. Code NEWYEAR27.',
  },
  {
    src: '/images/new-year-banner-dresses.jpg',
    to: '/products?category=dresses',
    label: 'New Year 2027 Dress Edit — Flat 70% off on Mul Chanderi, Silk and Cotton Dresses. Extra 20% off with code NEWYEAR27.',
    alt: 'New Year 2027 Dress Edit — Mul Chanderi, Silk and Cotton Dresses Flat 70% off.',
  },
  {
    src: '/images/new-year-banner-frocks.jpg',
    to: '/products?category=frock',
    label: 'Festive Frocks and Co-ord Sets — New Year 2027 Special Collection up to 70% off on Vichitra Silk, Cotton Frocks and Kids Wear.',
    alt: 'Festive Frocks and Co-ord Sets — New Year 2027 Special Collection up to 70% off.',
  },
] as const;

function NewYearBannerCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = HERO_BANNERS.length;

  useEffect(() => {
    if (paused || count <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % count);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, count]);

  const go = (next: number) => setIndex((next + count) % count);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="New Year 2027 Grand Sale highlights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="group relative overflow-hidden bg-[#3b0b20]"
    >
      <div
        className="flex transition-transform duration-700 ease-out"
        style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
      >
        {HERO_BANNERS.map((banner, i) => (
          <Link
            key={banner.src}
            to={banner.to}
            aria-label={banner.label}
            aria-hidden={i !== index}
            tabIndex={i === index ? 0 : -1}
            className="block w-full shrink-0"
          >
            <img
              src={banner.src}
              alt={banner.alt}
              width={1344}
              height={440}
              fetchPriority={i === 0 ? 'high' : 'auto'}
              loading={i === 0 ? 'eager' : 'lazy'}
              className="block aspect-[1344/440] w-full object-cover object-center"
            />
          </Link>
        ))}
      </div>

      {/* Prev / Next arrows */}
      <button
        type="button"
        onClick={() => go(index - 1)}
        aria-label="Previous banner"
        className="absolute top-1/2 left-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-gold/50 bg-button/75 text-gold shadow-md backdrop-blur-sm transition hover:bg-button sm:left-4 sm:size-11"
      >
        <ChevronLeft aria-hidden className="size-5" />
      </button>
      <button
        type="button"
        onClick={() => go(index + 1)}
        aria-label="Next banner"
        className="absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-gold/50 bg-button/75 text-gold shadow-md backdrop-blur-sm transition hover:bg-button sm:right-4 sm:size-11"
      >
        <ChevronRight aria-hidden className="size-5" />
      </button>

      {/* Gold dot indicators */}
      <div className="absolute inset-x-0 bottom-2.5 flex items-center justify-center gap-2 sm:bottom-4">
        {HERO_BANNERS.map((banner, i) => (
          <button
            key={banner.src}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Go to slide ${i + 1}`}
            aria-current={i === index}
            className={cx(
              'h-2 rounded-full transition-all duration-300',
              i === index ? 'w-7 bg-gold shadow-sm' : 'w-2 bg-white/60 hover:bg-white',
            )}
          />
        ))}
      </div>
    </section>
  );
}

const TRUST = [
  { icon: Truck, title: 'Free Shipping', note: 'Above ₹999' },
  { icon: ShieldCheck, title: 'Secure', note: 'Payments' },
  { icon: Headphones, title: '24×7', note: 'Support' },
] as const;

/** Compact reassurance row shown on phones in place of the scrolling offer ticker. */
function TrustStrip() {
  return (
    <div className="border-b border-line bg-[#f8ebe5] lg:bg-gradient-to-b lg:from-[#fbf1ec] lg:to-[#f6e6df]">
      <ul className="page-container mx-auto flex items-stretch py-2.5 text-dark max-sm:px-2 md:max-w-3xl lg:max-w-5xl lg:py-4">
        {TRUST.map(({ icon: Icon, title, note }, i) => (
          <li
            key={title}
            className={cx(
              'flex flex-1 items-center justify-center gap-1.5 lg:gap-3.5',
              i > 0 && 'border-l border-line/70 lg:border-gold/30',
            )}
          >
            <span className="flex items-center justify-center text-button lg:size-11 lg:rounded-full lg:bg-button/10 lg:ring-1 lg:ring-gold/30">
              <Icon aria-hidden className="size-4 shrink-0 lg:size-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] font-semibold lg:text-[15px]">{title}</span>
              <span className="block text-[10px] text-muted lg:text-xs">{note}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const EXTRA_RAILS = [
  { flag: 'bestseller', title: 'Top Selling Products' },
  { flag: 'new-arrival', title: 'New Arrivals' },
  { flag: 'trending', title: 'Trending Now' },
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
      {/* Founder section hidden for now — re-enable by uncommenting.
      <SectionBoundary>
        <FounderSection />
      </SectionBoundary>
      */}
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
