import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { StoreName } from '@shared/ui/StoreName';
import { useQuery } from '@tanstack/react-query';
import { cx } from '@shared/cx';
import { ArrowRight, Check, Gift, Headphones, ShieldCheck, Snowflake, Truck } from 'lucide-react';
import { startTransition, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { type HomeData, homeQuery } from '../api/home';
import { ProductRow } from '../catalogue/ProductRow';
import { HeroSlider } from '../home/HeroSlider';
import { MobileHero } from '../home/MobileHero';
import { SectionBoundary } from '../home/SectionBoundary';
import { CategoryTicker } from '../home/Tickers';
import { Categories, FounderSection, PriceStrip, Row, SocialFeed, Values } from '../home/sections';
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
          <div className="max-md:hidden">
            <HeroSlider slides={data.slides} />
          </div>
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
  const [copied, setCopied] = useState(false);
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText('XMAS90');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard unavailable (e.g. insecure context); ignore. */
    }
  };
  return (
    <div className="relative overflow-hidden border-b border-gold/30 bg-gradient-to-b from-[#7c1738] via-[#6b1430] to-[#4e1024] text-white">
      {/* A soft light sheen sweeps across the banner. */}
      <span aria-hidden className="banner-sheen pointer-events-none absolute inset-0" />
      {/* Warm gold glows in the corners, evoking hanging ornaments. */}
      <span aria-hidden className="glow-pulse pointer-events-none absolute -top-6 -left-6 size-24 rounded-full bg-gold/20 blur-2xl" />
      <span
        aria-hidden
        className="glow-pulse pointer-events-none absolute -top-6 -right-6 size-24 rounded-full bg-gold/20 blur-2xl"
        style={{ animationDelay: '1.8s' }}
      />
      {/* Hanging ornaments in each top corner, gently swaying. */}
      <span aria-hidden className="ornament-sway pointer-events-none absolute top-0 left-4 flex flex-col items-center sm:left-10">
        <span className="h-3.5 w-px bg-gold/60" />
        <span className="size-2.5 rounded-full bg-gold shadow-sm" />
      </span>
      <span
        aria-hidden
        className="ornament-sway pointer-events-none absolute top-0 left-9 flex flex-col items-center sm:left-16"
        style={{ animationDelay: '0.5s' }}
      >
        <span className="h-5 w-px bg-gold/50" />
        <span className="size-2 rounded-full bg-gold/80" />
      </span>
      <span
        aria-hidden
        className="ornament-sway pointer-events-none absolute top-0 right-4 flex flex-col items-center sm:right-10"
        style={{ animationDelay: '0.9s' }}
      >
        <span className="h-3.5 w-px bg-gold/60" />
        <span className="size-2.5 rounded-full bg-gold shadow-sm" />
      </span>
      <span
        aria-hidden
        className="ornament-sway pointer-events-none absolute top-0 right-9 flex flex-col items-center sm:right-16"
        style={{ animationDelay: '0.3s' }}
      >
        <span className="h-5 w-px bg-gold/50" />
        <span className="size-2 rounded-full bg-gold/80" />
      </span>
      <div className="page-container relative flex flex-col items-center gap-1.5 py-2.5 text-center sm:py-3.5">
        <p className="flex items-center gap-2 font-heading text-base font-bold tracking-wide text-gold sm:text-xl">
          <Snowflake aria-hidden className="twinkle size-3.5 sm:size-4" />
          CHRISTMAS GRAND SALE
          <Snowflake aria-hidden className="twinkle size-3.5 sm:size-4" style={{ animationDelay: '1.3s' }} />
        </p>
        <p className="text-[13px] text-white/90 sm:text-sm">Up to 90% Off across Sarees, Half Sarees &amp; Dresses</p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void copyCode()}
            aria-label={copied ? 'Promo code XMAS90 copied' : 'Copy promo code XMAS90'}
            className="inline-flex items-center gap-1.5 rounded-full border border-gold/70 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-gold transition hover:bg-gold/10 sm:text-xs"
          >
            {copied ? <Check aria-hidden className="size-3.5" /> : <Gift aria-hidden className="size-3.5" />}
            {copied ? 'COPIED!' : 'CODE: XMAS90'}
          </button>
          <Link
            to="/products?flag=festive"
            className="inline-flex items-center gap-1.5 rounded-full bg-gold px-4 py-1.5 text-[11px] font-bold text-button shadow-sm transition hover:brightness-105 sm:text-xs"
          >
            Shop Deals
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </div>
      </div>
    </div>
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
    <div className="border-b border-line bg-[#f8ebe5]">
      <ul className="page-container mx-auto flex items-stretch py-2.5 text-dark max-sm:px-2 md:max-w-3xl">
        {TRUST.map(({ icon: Icon, title, note }, i) => (
          <li
            key={title}
            className={cx('flex flex-1 items-center justify-center gap-1.5', i > 0 && 'border-l border-line/70')}
          >
            <Icon aria-hidden className="size-4 shrink-0 text-button" />
            <span className="leading-tight">
              <span className="block text-[11px] font-semibold">{title}</span>
              <span className="block text-[10px] text-muted">{note}</span>
            </span>
          </li>
        ))}
      </ul>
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
      <SectionBoundary>
        <FounderSection />
      </SectionBoundary>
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
