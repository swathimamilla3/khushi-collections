import { apiRequest } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Link } from 'react-router';
import { parseWishes } from '../api/cart';
import { toCard } from '../catalogue/card';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { useWishlist } from '../store/wishes';

export function WishlistPage() {
  usePageTitle('Wishlist');
  const { ids, toggle, busy, isPending, isError, retry } = useWishlist();
  const currency = usePublicConfig().data?.currency;
  const heading = useRef<HTMLHeadingElement>(null);
  const products = useQuery({
    queryKey: ['wished-products', ids],
    queryFn: ({ signal }) => apiRequest('/wishlist/products', parseWishes, { method: 'POST', body: { ids }, signal }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  // The last answer may still hold one that was removed.
  const wishes = products.data?.filter((wish) => ids.includes(wish.id));

  const body = () => {
    if (isError || (products.isError && !products.data)) {
      return (
        <ErrorState
          title="Your wishlist could not be loaded"
          message="Please try again."
          actionLabel="Try again"
          onAction={() => {
            if (isError) retry();
            if (products.isError) void products.refetch();
          }}
        />
      );
    }
    if (!isPending && ids.length === 0) {
      return (
        <EmptyState
          title="Your wishlist is empty"
          message="Products you like are kept here."
          action={
            <Link to={paths.products} className={buttonClass()}>
              Browse products
            </Link>
          }
        />
      );
    }
    if (isPending || !wishes) {
      return (
        <div role="status" aria-label="Loading your wishlist" className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="aspect-2/3 rounded-card" />
          ))}
        </div>
      );
    }
    return (
      <ul aria-label="Wishlist" className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2 lg:grid-cols-4">
        {wishes.map(({ id, product }) => (
          <li key={id} className="flex flex-col gap-2">
            <div className="flex-1">
              {product ? (
                <ProductCard product={toCard(product, currency)} />
              ) : (
                <div className="flex h-full min-h-40 items-center justify-center rounded-card border border-line bg-white p-5 text-center">
                  This product is no longer available.
                </div>
              )}
            </div>
            <Button
              variant="secondary"
              disabled={busy}
              aria-label={`Remove ${product?.name ?? 'the product that is no longer available'} from your wishlist`}
              onClick={() => void toggle(id).then(() => heading.current?.focus({ preventScroll: true }))}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="page-container py-8">
      <h1 ref={heading} tabIndex={-1} className="mb-6 text-3xl font-semibold outline-none">
        Wishlist
      </h1>
      {body()}
    </div>
  );
}
