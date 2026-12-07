import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { productRowQuery } from '../api/products';
import { LeafFlourish, railSubtitle } from '../home/sections';
import { toCard } from './card';
import { filtersPath, NO_FILTERS } from './filters';

/** A row of products with one flag. Disappears when there is nothing to show. */
export function ProductRow({ title, flag, excludeId }: { title: string; flag: string; excludeId?: string }) {
  const { data, isError, refetch } = useQuery(productRowQuery(flag));
  const currency = usePublicConfig().data?.currency;
  const items = data?.items.filter((p) => p.id !== excludeId).slice(0, 8);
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
