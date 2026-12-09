import { errorText } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { archiveVendorProduct, fetchVendorProducts, type ProductListItem, type ProductStatus } from '../api/catalogue';
import { useVendorSession } from '../session';

const STATUS_TONE: Record<ProductStatus, 'gold' | 'dark' | 'muted'> = {
  active: 'gold',
  draft: 'muted',
  inactive: 'dark',
  archived: 'dark',
};

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All (excludes archived)' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
] as const;

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const client = useQueryClient();
  const approved = useVendorSession().data?.store?.status === 'approved';

  const search = searchParams.get('search') ?? '';
  const status = searchParams.get('status') ?? '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [syncedKey, setSyncedKey] = useState(search);
  if (syncedKey !== search) {
    setSyncedKey(search);
    setDraftSearch(search);
  }

  const listParams = useMemo(
    () => ({ ...(search ? { search } : {}), ...(status ? { status } : {}), page }),
    [search, status, page],
  );

  const productsQuery = useQuery({
    queryKey: ['vendor-products', listParams],
    queryFn: ({ signal }) => fetchVendorProducts(listParams, signal),
  });

  const archiveMutation = useMutation({
    mutationFn: (item: ProductListItem) => archiveVendorProduct(item.id, item.revision),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['vendor-products'] });
      toast('Product archived.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const updateParam = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in updates)) next.delete('page');
    setSearchParams(next);
  };

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    updateParam({ search: draftSearch.trim() });
  };

  const hrefForPage = (targetPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (targetPage <= 1) next.delete('page');
    else next.set('page', String(targetPage));
    const qs = next.toString();
    return qs ? `/products?${qs}` : '/products';
  };

  const hasFilters = Boolean(search || status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold">My products</h1>
        {approved && (
          <Link to="/products/new" className={buttonClass('primary')}>
            Add product
          </Link>
        )}
      </div>

      <form onSubmit={applyFilters} className="space-y-3 rounded-2xl border border-admin-line bg-white p-3" aria-label="Filter products">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Search" placeholder="Name or SKU" value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} />
          <Select label="Status" value={status} onChange={(e) => updateParam({ status: e.target.value })} options={STATUS_FILTER_OPTIONS} />
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="primary">
            Apply
          </Button>
        </div>
      </form>

      {productsQuery.isPending ? (
        <div aria-busy="true" aria-label="Loading products" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : productsQuery.isError ? (
        <ErrorState
          title="Could not load products"
          message={errorText(productsQuery.error)}
          actionLabel="Try again"
          onAction={() => void productsQuery.refetch()}
        />
      ) : productsQuery.data.items.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState
            title={hasFilters ? 'No matching products' : 'No products yet'}
            message={
              hasFilters
                ? 'Try clearing or adjusting your filters.'
                : approved
                  ? 'Add your first product to start selling.'
                  : 'Product uploads unlock once an admin approves your store.'
            }
            action={
              !hasFilters && approved ? (
                <Link to="/products/new" className={buttonClass('primary')}>
                  Add product
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <PageSummary
            page={productsQuery.data.page}
            pageCount={productsQuery.data.pageCount}
            shown={productsQuery.data.items.length}
            total={productsQuery.data.total}
            unit="products"
          />

          <div className="space-y-3 lg:hidden">
            {productsQuery.data.items.map((item) => (
              <article key={item.id} className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
                <div className="flex items-start gap-3">
                  <SafeImage
                    src={item.image?.url}
                    alt={item.image?.alt || item.name}
                    className="size-16 shrink-0 rounded-xl border border-admin-line object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/products/${item.id}`} className="font-semibold text-dark underline-offset-2 hover:underline">
                        {item.name}
                      </Link>
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                    </div>
                    <p className="text-xs text-muted">SKU: {item.sku}</p>
                    <p className="text-sm font-semibold">
                      {formatMoney(item.price)} · Stock: {item.totalStock}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/products/${item.id}`} className={buttonClass('secondary')}>
                    Edit
                  </Link>
                  {item.status !== 'archived' && (
                    <Button
                      variant="secondary"
                      onClick={() => archiveMutation.mutate(item)}
                      loading={archiveMutation.isPending && archiveMutation.variables?.id === item.id}
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-admin-line bg-white lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-admin-line bg-admin-page/60 text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-line">
                {productsQuery.data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-admin-page/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={item.image?.url}
                          alt={item.image?.alt || item.name}
                          className="size-12 shrink-0 rounded-lg border border-admin-line object-cover"
                        />
                        <div className="min-w-0">
                          <Link to={`/products/${item.id}`} className="font-semibold text-dark hover:underline">
                            {item.name}
                          </Link>
                          <p className="text-xs text-muted">SKU: {item.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatMoney(item.price)}</td>
                    <td className="px-4 py-3">
                      <span>{item.totalStock}</span> <span className="text-xs text-muted">({item.variantCount})</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link to={`/products/${item.id}`} className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream">
                          Edit
                        </Link>
                        {item.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => archiveMutation.mutate(item)}
                            disabled={archiveMutation.isPending}
                            className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream disabled:opacity-60"
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination page={productsQuery.data.page} pageCount={productsQuery.data.pageCount} hrefFor={hrefForPage} />
        </>
      )}
    </div>
  );
}
