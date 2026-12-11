import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { productRowQuery } from '../api/products';
import { LeafFlourish, railSubtitle } from '../home/sections';
import { toCard } from './card';
import { filtersPath, NO_FILTERS } from './filters';

/**
 * A stable, seeded shuffle: the same seed always yields the same order (so a rail
 * does not reshuffle on every render), while different seeds give different orders.
 */
function seededShuffle<T>(list: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = (h ^= h >>> 16) >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/** A row of products with one flag. Disappears when there is nothing to show. */
export function ProductRow({ title, flag, excludeId }: { title: string; flag: string; excludeId?: string }) {
  const { data, isError, refetch } = useQuery(productRowQuery(flag));
  const currency = usePublicConfig().data?.currency;
  // Shuffle per flag so rails that share products still look distinct.
  const items = useMemo(() => {
    if (!data) return undefined;
    const pool = data.items.filter((p) => p.id !== excludeId);
    return seededShuffle(pool, flag).slice(0, 8);
  }, [data, excludeId, flag]);
  if (items?.length === 0) return null;
  const subtitle = railSubtitle(flag);
  return (
    <section className="py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-button wrap-anywhere md:text-3xl">{title}</h2>
            <LeafFlourish className="hidden h-5 w-10 text-gold sm:block" />
          </div>
          <span aria-hidden className="mt-2 block h-0.5 w-14 rounded-full bg-gradient-to-r from-gold to-gold/0" />
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
        </div>
        {items && items.length > 0 && (
          <Link
            to={filtersPath({ ...NO_FILTERS, flags: [flag] })}
            className="group inline-flex min-h-11 items-center gap-1.5 rounded-full border border-button/30 px-4 py-2 text-sm font-semibold text-button transition hover:border-button hover:bg-button hover:text-white"
          >
            View All<span className="sr-only"> {title}</span>
            <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
      {items ? (
        <Carousel label={title}>
          {items.map((p) => (
            <ProductCard key={p.id} product={toCard(p, currency)} />
          ))}
        </Carousel>
      ) : isError ? (
        <div>
          <p className="text-muted">These products could not be loaded.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div role="status" aria-label={`Loading ${title}`} className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="aspect-4/5 rounded-card" />
          ))}
        </div>
      )}
    </section>
  );
}
