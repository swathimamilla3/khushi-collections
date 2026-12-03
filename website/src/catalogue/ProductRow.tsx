import { usePublicConfig } from '@shared/api/public-config';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { productRowQuery } from '../api/products';
import { toCard } from './card';

/** A row of products with one flag. Disappears when there is nothing to show. */
export function ProductRow({ title, flag, excludeId }: { title: string; flag: string; excludeId?: string }) {
  const { data, isError, refetch } = useQuery(productRowQuery(flag));
  const currency = usePublicConfig().data?.currency;
  const items = data?.items.filter((p) => p.id !== excludeId).slice(0, 8);
  if (items?.length === 0) return null;
  return (
    <section className="py-8">
      <h2 className="mb-4 text-2xl font-semibold">{title}</h2>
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
            <Skeleton key={n} className="aspect-3/4 rounded-card" />
          ))}
        </div>
      )}
    </section>
  );
}
