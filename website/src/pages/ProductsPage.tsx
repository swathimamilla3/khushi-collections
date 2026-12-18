import { usePublicConfig } from '@shared/api/public-config';
import { Breadcrumb, type Crumb } from '@shared/ui/Breadcrumb';
import { Button, buttonClass } from '@shared/ui/Button';
import { Drawer } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { ProductCard } from '@shared/ui/ProductCard';
import { Skeleton } from '@shared/ui/Skeleton';
import { useInfiniteQuery } from '@tanstack/react-query';
import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { isNotFound, productListInfiniteQuery } from '../api/products';
import { toCard } from '../catalogue/card';
import { FilterPanel } from '../catalogue/FilterPanel';
import { apiQueryBase, type Filters, filtersPath, FLAGS, NO_FILTERS, readFilters } from '../catalogue/filters';
import { SortMenu } from '../catalogue/SortMenu';
import { usePageTitle } from '../page-title';
import { categoryPath, paths } from '../route-map';
import { type CategoryNode, useStoreData } from '../store-data';

function findPath(nodes: readonly CategoryNode[], slug: string): CategoryNode[] {
  for (const node of nodes) {
    if (node.slug === slug) return [node];
    const below = findPath(node.children, slug);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}

const count = (total: number) => (total === 1 ? '1 product' : `${total} products`);

export function ProductsPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const filters = readFilters(params);
  const store = useStoreData();
  const currency = usePublicConfig().data?.currency;
  const {
    data,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery(productListInfiniteQuery(apiQueryBase(filters)));

  const pages = data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const total = pages[0]?.total ?? 0;

  // Load the next page automatically when the sentinel scrolls into view.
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

  const trail = findPath(store.categories, filters.category);
  const title = trail.at(-1)?.name ?? (filters.search ? `Results for “${filters.search}”` : 'All Products');
  usePageTitle(title);

  const go = (next: Filters) => void navigate(filtersPath(next), { preventScrollReset: true });
  const change = (part: Partial<Filters>) => go({ ...filters, ...part, page: 1 });
  const reset = () => go({ ...NO_FILTERS, sort: filters.sort });

  const crumbs: Crumb[] = [
    { label: 'Home', href: paths.home },
    trail.length > 0 ? { label: 'Products', href: paths.products } : { label: 'Products' },
    ...trail.map((node, i) =>
      i === trail.length - 1 ? { label: node.name } : { label: node.name, href: categoryPath(node.slug) },
    ),
  ];

  const panel = (
    <FilterPanel filters={filters} onChange={change} onReset={reset} store={store} currency={currency} />
  );

  const activeChips: { key: string; label: string; clear: () => void }[] = [
    ...(filters.search ? [{ key: 'search', label: `Search: “${filters.search}”`, clear: () => change({ search: '' }) }] : []),
    ...(filters.category
      ? [{ key: 'category', label: `Category: ${trail.at(-1)?.name ?? filters.category}`, clear: () => change({ category: '' }) }]
      : []),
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
    <div className="page-container py-8">
      <Breadcrumb items={crumbs} />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold wrap-anywhere">{title}</h1>
          <p role="status" className="mt-1 min-h-6 text-muted">
            {data && !error && count(total)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="secondary" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
            <SlidersHorizontal aria-hidden className="size-4" /> Filters
          </Button>
          <SortMenu value={filters.sort} onChange={(sort) => change({ sort })} />
        </div>
      </div>
      <div className="mt-6 gap-8 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <aside
          aria-label="Filters"
          className="hidden lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:pr-2"
        >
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
              <button
                type="button"
                onClick={reset}
                className="text-xs font-semibold text-button underline underline-offset-2 hover:text-dark"
              >
                Clear all
              </button>
            </div>
          )}
          {error ? (
            isNotFound(error) ? (
              <EmptyState
                title="This category is not available"
                message="It may have been removed or renamed."
                action={
                  <Link to={paths.products} className={buttonClass()}>
                    View all products
                  </Link>
                }
              />
            ) : (
              <ErrorState
                title="Products could not be loaded"
                message="Please try again."
                actionLabel="Try again"
                onAction={() => void refetch()}
              />
            )
          ) : !data ? (
            <div role="status" aria-label="Loading products" className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <Skeleton key={n} className="aspect-2/3 rounded-card" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title="No products found"
              message="Try removing a filter or searching for something else."
              action={<Button onClick={reset}>Reset filters</Button>}
            />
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
              {/* Sentinel: loads the next page automatically on scroll. */}
              <div ref={sentinel} aria-hidden className="h-px" />
              <div className="mt-10 space-y-4 text-center">
                {hasNextPage ? (
                  <Button
                    variant="secondary"
                    onClick={() => void fetchNextPage()}
                    disabled={isFetchingNextPage}
                  >
                    {isFetchingNextPage ? 'Loading…' : 'Load more'}
                  </Button>
                ) : (
                  items.length >= 24 && (
                    <p className="text-sm text-muted">You&rsquo;ve reached the end.</p>
                  )
                )}
                <p role="status" className="text-sm text-muted">
                  Showing {items.length} of {count(total)}
                </p>
              </div>
            </>
          )}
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
