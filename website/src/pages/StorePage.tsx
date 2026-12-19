import { usePublicConfig } from '@shared/api/public-config';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button, buttonClass } from '@shared/ui/Button';
import { Drawer } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { ProductCard } from '@shared/ui/ProductCard';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MapPin, SlidersHorizontal, Store as StoreIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { isNotFound, productListInfiniteQuery } from '../api/products';
import { isStoreNotFound, storeQuery } from '../api/stores';
import { toCard } from '../catalogue/card';
import { FilterPanel } from '../catalogue/FilterPanel';
import { apiQueryBase, type Filters, filtersPath, FLAGS, NO_FILTERS, readFilters } from '../catalogue/filters';
import { SortMenu } from '../catalogue/SortMenu';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';
import { useStoreData } from '../store-data';

const count = (total: number) => (total === 1 ? '1 product' : `${total} products`);

export function StorePage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const filters = readFilters(params);
  const siteData = useStoreData();
  const currency = usePublicConfig().data?.currency;

  const storeResult = useQuery(storeQuery(slug));
  const store = storeResult.data;

  // Products are scoped to this store by appending `&store=<slug>` to the shared query.
  const { data, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery(
    productListInfiniteQuery(`${apiQueryBase(filters)}&store=${encodeURIComponent(slug)}`),
  );

  const pages = data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const total = pages[0]?.total ?? 0;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  usePageTitle(store?.name ?? 'Store');

  const go = (next: Filters) => void navigate(`${filtersPath(next).replace(paths.products, `/store/${slug}`)}`, { preventScrollReset: true });
  const change = (part: Partial<Filters>) => go({ ...filters, ...part, page: 1 });
  const reset = () => go({ ...NO_FILTERS, sort: filters.sort });

  if (storeResult.isError) {
    return (
      <div className="page-container py-16">
        {isStoreNotFound(storeResult.error) ? (
          <EmptyState
            title="Store not found"
            message="This shop may have closed or been renamed."
            action={<Link to={paths.home} className={buttonClass()}>Back to home</Link>}
          />
        ) : (
          <ErrorState title="This store could not be loaded" message="Please try again." actionLabel="Try again" onAction={() => void storeResult.refetch()} />
        )}
      </div>
    );
  }

  const panel = <FilterPanel filters={filters} onChange={change} onReset={reset} store={siteData} currency={currency} />;

  const activeChips: { key: string; label: string; clear: () => void }[] = [
    ...(filters.search ? [{ key: 'search', label: `Search: “${filters.search}”`, clear: () => change({ search: '' }) }] : []),
    ...(filters.minPrice || filters.maxPrice
      ? [
          {
            key: 'price',
            label:
              filters.minPrice && filters.maxPrice
                ? `₹${filters.minPrice} – ₹${filters.maxPrice}`
                : filters.minPrice
                  ? `₹${filters.minPrice}+`
                  : `Up to ₹${filters.maxPrice}`,
            clear: () => change({ minPrice: '', maxPrice: '' }),
          },
        ]
      : []),
    ...filters.flags.map((flagValue) => ({
      key: `flag-${flagValue}`,
      label: FLAGS.find((f) => f.value === flagValue)?.label ?? flagValue,
      clear: () => change({ flags: filters.flags.filter((f) => f !== flagValue) }),
    })),
  ];

  return (
    <div className="pb-8">
      {/* Store banner + identity */}
      <div className="relative">
        <div className="aspect-[16/5] max-h-72 w-full overflow-hidden bg-cream sm:aspect-[21/6]">
          {store ? (
            <SafeImage src={store.bannerUrl || store.logoUrl || null} alt={`${store.name} banner`} priority sizes="100vw" className="size-full object-cover" />
          ) : (
            <Skeleton className="size-full rounded-none" />
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent">
          <div className="page-container flex items-end gap-4 py-4">
            <span className="size-20 shrink-0 overflow-hidden rounded-xl border-2 border-white bg-white shadow-md sm:size-24">
              {store ? (
                <SafeImage src={store.logoUrl || null} alt={`${store.name} logo`} sizes="96px" className="size-full object-cover" />
              ) : (
                <Skeleton className="size-full" />
              )}
            </span>
            <div className="min-w-0 pb-1 text-white">
              <h1 className="truncate font-heading text-2xl font-semibold drop-shadow sm:text-3xl">{store?.name ?? '…'}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-white/90">
                {store?.city && (
                  <span className="flex items-center gap-1">
                    <MapPin aria-hidden className="size-4" /> {store.city}
                    {store.state ? `, ${store.state}` : ''}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <StoreIcon aria-hidden className="size-4" /> {store ? count(store.productCount) : ''}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="page-container pt-4">
        <Breadcrumb items={[{ label: 'Home', href: paths.home }, { label: 'Stores' }, { label: store?.name ?? 'Store' }]} />
        {store?.description && <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{store.description}</p>}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="min-h-6 text-muted">
            {data && !error && `Showing ${count(total)} from this store`}
          </p>
          <div className="flex items-center gap-3">
            <Button variant="secondary" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
              <SlidersHorizontal aria-hidden className="size-4" /> Filters
            </Button>
            <SortMenu value={filters.sort} onChange={(sort) => change({ sort })} />
          </div>
        </div>

        <div className="mt-6 gap-8 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
          <aside aria-label="Filters" className="hidden lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:pr-2">
            {panel}
          </aside>
          <div aria-busy={isFetchingNextPage}>
            {activeChips.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.clear}
                    className="inline-flex items-center gap-1.5 rounded-full border border-gold/60 bg-white px-3 py-1 text-xs font-medium text-dark hover:border-button"
                  >
                    <span>{chip.label}</span>
                    <X aria-hidden className="size-3.5 text-muted" />
                  </button>
                ))}
                <button type="button" onClick={reset} className="text-xs font-semibold text-button underline underline-offset-2 hover:text-dark">
                  Clear all
                </button>
              </div>
            )}
            {error ? (
              isNotFound(error) ? (
                <EmptyState title="Nothing to show" message="Try removing a filter." action={<Button onClick={reset}>Reset filters</Button>} />
              ) : (
                <ErrorState title="Products could not be loaded" message="Please try again." actionLabel="Try again" onAction={() => void refetch()} />
              )
            ) : !data ? (
              <div role="status" aria-label="Loading products" className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <Skeleton key={n} className="aspect-2/3 rounded-card" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState title="No products found" message="Try removing a filter." action={<Button onClick={reset}>Reset filters</Button>} />
            ) : (
              <>
                <h2 className="sr-only">Products</h2>
                <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                  {items.map((product, index) => (
                    <li key={product.id}>
                      <ProductCard product={toCard(product, currency)} priority={index === 0} />
                    </li>
                  ))}
                  {isFetchingNextPage &&
                    [0, 1, 2, 3, 4].map((n) => (
                      <li key={`sk-${n}`} aria-hidden>
                        <Skeleton className="aspect-2/3 rounded-card" />
                      </li>
                    ))}
                </ul>
                <div ref={sentinel} aria-hidden className="h-px" />
                <div className="mt-10 space-y-4 text-center">
                  {hasNextPage ? (
                    <Button variant="secondary" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
                      {isFetchingNextPage ? 'Loading…' : 'Load more'}
                    </Button>
                  ) : (
                    items.length >= 24 && <p className="text-sm text-muted">You&rsquo;ve reached the end.</p>
                  )}
                  <p role="status" className="text-sm text-muted">
                    Showing {items.length} of {count(total)}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Filters">
        {panel}
        <Button className="mt-6 w-full" onClick={() => setDrawerOpen(false)}>
          {data && !error ? `Show ${count(total)}` : 'Show products'}
        </Button>
      </Drawer>
    </div>
  );
}
