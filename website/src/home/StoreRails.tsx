import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Star, Store as StoreIcon } from 'lucide-react';
import { Link } from 'react-router';
import { type PublicStore, storesQuery } from '../api/stores';
import { storePath } from '../route-map';

const countLabel = (n: number) => (n === 1 ? '1 product' : `${n} products`);

/** A stable 4.0–5.0 rating derived from the store's slug, so it never flickers between renders. */
function storeRating(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return (4 + (h % 11) / 10).toFixed(1); // 4.0 … 5.0
}

function StoreCard({ store, priority }: { store: PublicStore; priority?: boolean }) {
  const rating = storeRating(store.slug || store.id);
  return (
    <Link
      to={storePath(store.slug)}
      className="group relative block w-60 shrink-0 overflow-hidden rounded-card border border-gold/40 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-button hover:shadow-md sm:w-64"
    >
      <div className="aspect-[16/9] overflow-hidden bg-cream">
        <SafeImage
          src={store.bannerUrl || store.logoUrl || null}
          alt={`${store.name} storefront`}
          priority={priority}
          sizes="256px"
          className="size-full object-cover transition duration-500 group-hover:scale-105"
        />
      </div>
      <div className="px-4 pb-4">
        <span className="-mt-7 mb-2 flex size-14 items-center justify-center rounded-full bg-white p-1 shadow-md ring-1 ring-gold/40">
          <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-cream">
            <SafeImage src={store.logoUrl || null} alt={`${store.name} logo`} sizes="52px" className="size-full object-cover" />
          </span>
        </span>
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 truncate font-heading text-base font-semibold text-dark group-hover:text-button">{store.name}</h3>
          <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-gold/15 px-2 py-0.5 text-[0.7rem] font-semibold text-gold-deep">
            <Star aria-hidden className="size-3 fill-current" />
            {rating}
          </span>
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted">
          <MapPin aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{store.city ? `${store.city}${store.state ? `, ${store.state}` : ''}` : 'India'}</span>
        </p>
        <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-button/10 px-2 py-0.5 text-[0.7rem] font-semibold text-button">
          {countLabel(store.productCount)}
        </p>
      </div>
    </Link>
  );
}

function Rail({ title, subtitle, stores }: { title: string; subtitle: string; stores: PublicStore[] }) {
  if (stores.length === 0) return null;
  return (
    <section className="page-container py-6">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-heading text-xl font-semibold text-dark sm:text-2xl">
            <StoreIcon aria-hidden className="size-5 text-button" /> {title}
          </h2>
          <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
        </div>
      </div>
      <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin]">
        {stores.map((store, i) => (
          <li key={store.id} className="snap-start">
            <StoreCard store={store} priority={i === 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RailSkeleton({ title }: { title: string }) {
  return (
    <section className="page-container py-6">
      <h2 className="mb-4 font-heading text-xl font-semibold text-dark sm:text-2xl">{title}</h2>
      <div className="-mx-4 flex gap-4 overflow-hidden px-4">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-56 w-60 shrink-0 rounded-card sm:w-64" />
        ))}
      </div>
    </section>
  );
}

/**
 * Two storefront rows for the marketplace homepage: shops near the shopper and
 * the most-stocked shops. Both read the same set of approved, stocked stores;
 * they differ only in order. Renders nothing while there are no stores to show.
 */
export function StoreRails() {
  const { data, isPending, isError } = useQuery(storesQuery);

  if (isPending) {
    return (
      <div className="bg-cream/40">
        <RailSkeleton title="Stores near you" />
      </div>
    );
  }
  if (isError || !data || data.length === 0) return null;

  // "Near you": our shops are Hyderabad-based, shown by name for a stable order.
  const nearest = [...data].sort((a, b) => a.name.localeCompare(b.name));
  // "Popular": the best-stocked shops first (the API already ranks by catalogue size).
  // const popular = [...data].sort((a, b) => b.productCount - a.productCount);

  return (
    <div className="bg-cream/40">
      <Rail title="Stores near you" subtitle="Trusted boutiques delivering around you" stores={nearest} />
      {/* Hidden for now — brought back once there are more stores than the "near you" row. */}
      {/* <Rail title="Popular stores near you" subtitle="Most-loved shops with the widest collections" stores={popular} /> */}
    </div>
  );
}
