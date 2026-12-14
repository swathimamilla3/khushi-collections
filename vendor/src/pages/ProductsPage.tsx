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
import { ExternalLink, Pencil, X } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  deleteVendorProduct,
  fetchVendorProduct,
  fetchVendorProducts,
  PRODUCT_STATUSES,
  type ProductStatus,
  updateVendorProductStatus,
} from '../api/catalogue';
import { useVendorBase, useVendorSession } from '../session';

const STATUS_TONE: Record<ProductStatus, 'gold' | 'dark' | 'muted'> = {
  active: 'gold',
  draft: 'muted',
  inactive: 'dark',
  archived: 'dark',
};

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'draft', label: 'Draft' },
  { value: 'archived', label: 'Archived' },
] as const;

export function ProductsPage() {
  const base = useVendorBase();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const client = useQueryClient();
  const approved = useVendorSession().data?.store?.status === 'approved';
  const storefrontBase =
    import.meta.env.DEV && window.location.port === '5176'
      ? `${window.location.protocol}//${window.location.hostname}:5173`
      : '';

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
    enabled: approved,
    queryFn: ({ signal }) => fetchVendorProducts(listParams, signal),
  });

  const [editingStatusId, setEditingStatusId] = useState<string | null>(null);
  const [viewProductId, setViewProductId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteVendorProduct(id),
    onSuccess: (res) => {
      setDeleteTarget(null);
      client.removeQueries({ queryKey: ['vendor-product', res.id] });
      void client.invalidateQueries({ queryKey: ['vendor-products'] });
      void client.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      toast(
        res.action === 'archived'
          ? 'Product has existing orders and was archived.'
          : 'Product deleted.',
        'success',
      );
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: ProductStatus }) =>
      updateVendorProductStatus(id, nextStatus),
    onSuccess: (updated) => {
      setEditingStatusId(null);
      client.setQueryData(['vendor-product', updated.id], updated);
      void client.invalidateQueries({ queryKey: ['vendor-products'] });
      void client.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      toast(`Status updated to ${updated.status}.`, 'success');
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
    return qs ? `${base}/products?${qs}` : `${base}/products`;
  };

  const hasFilters = Boolean(search || status);

  return (
    <div className="space-y-3 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        <h1 className="font-heading text-xl font-semibold sm:text-2xl">My products</h1>
        {approved && (
          <Link to={`${base}/products/new`} className={buttonClass('primary')}>
            Add product
          </Link>
        )}
      </div>

      <form onSubmit={applyFilters} className="rounded-2xl border border-admin-line bg-white p-2.5 sm:p-3" aria-label="Filter products">
        <div className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-2 sm:gap-3">
          <div className="col-span-2 sm:col-span-1">
            <Input label="Search" placeholder="Name or SKU" value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} />
          </div>
          <Select label="Status" value={status} onChange={(e) => updateParam({ status: e.target.value })} options={STATUS_FILTER_OPTIONS} />
          <div className="sm:col-span-2 sm:flex sm:justify-end">
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </div>
      </form>

      {!approved ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState
            title="Store verification in progress"
            message="Product management unlocks once an admin approves your store. You can complete your Store Profile meanwhile."
            action={
              <Link to={`${base}/store`} className={buttonClass('primary')}>
                Go to Store Profile
              </Link>
            }
          />
        </div>
      ) : productsQuery.isPending ? (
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
                <Link to={`${base}/products/new`} className={buttonClass('primary')}>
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
                      <Link to={`${base}/products/${item.id}`} className="font-semibold text-dark underline-offset-2 hover:underline">
                        {item.name}
                      </Link>
                      {editingStatusId === item.id ? (
                        <select
                          aria-label={`Quick edit status for ${item.name}`}
                          value={item.status}
                          disabled={statusMutation.isPending}
                          onBlur={() => setEditingStatusId(null)}
                          onChange={(e) =>
                            statusMutation.mutate({ id: item.id, nextStatus: e.target.value as ProductStatus })
                          }
                          className="rounded-full border border-brown bg-white px-2.5 py-0.5 text-xs font-semibold text-dark"
                        >
                          {PRODUCT_STATUSES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                          <button
                            type="button"
                            aria-label={`Quick edit status for ${item.name}`}
                            title="Quick edit status"
                            onClick={() => setEditingStatusId(item.id)}
                            className="inline-flex size-7 items-center justify-center rounded-full text-muted transition hover:bg-cream hover:text-button"
                          >
                            <Pencil aria-hidden className="size-3.5" />
                          </button>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">SKU: {item.sku}</p>
                    <p className="text-sm font-semibold">
                      {formatMoney(item.price)} · Stock: {item.totalStock}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`${base}/products/${item.id}`} className={buttonClass('secondary')}>
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => setViewProductId(item.id)}
                    className={buttonClass('secondary')}
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ id: item.id, name: item.name })}
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-danger/50 px-5 py-2 text-sm font-semibold text-danger transition hover:bg-danger/10"
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-admin-line bg-white lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-admin-line bg-admin-page/60 text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">S.No</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-line">
                {productsQuery.data.items.map((item, idx) => (
                  <tr key={item.id} className="hover:bg-admin-page/30">
                    <td className="px-4 py-3 text-muted tabular-nums">
                      {(productsQuery.data.page - 1) * productsQuery.data.pageSize + idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={item.image?.url}
                          alt={item.image?.alt || item.name}
                          className="size-12 shrink-0 rounded-lg border border-admin-line object-cover"
                        />
                        <div className="min-w-0">
                          <Link to={`${base}/products/${item.id}`} className="font-semibold text-dark hover:underline">
                            {item.name}
                          </Link>
                          <p className="text-xs text-muted">SKU: {item.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {editingStatusId === item.id ? (
                        <select
                          aria-label={`Quick edit status for ${item.name}`}
                          value={item.status}
                          disabled={statusMutation.isPending}
                          onBlur={() => setEditingStatusId(null)}
                          onChange={(e) =>
                            statusMutation.mutate({ id: item.id, nextStatus: e.target.value as ProductStatus })
                          }
                          className="rounded-full border border-brown bg-white px-2.5 py-1 text-xs font-semibold text-dark"
                        >
                          {PRODUCT_STATUSES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                          <button
                            type="button"
                            aria-label={`Quick edit status for ${item.name}`}
                            title="Quick edit status"
                            onClick={() => setEditingStatusId(item.id)}
                            className="inline-flex size-7 items-center justify-center rounded-full text-muted transition hover:bg-cream hover:text-button"
                          >
                            <Pencil aria-hidden className="size-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">{formatMoney(item.price)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span>{item.totalStock}</span> <span className="text-xs text-muted">({item.variantCount})</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link to={`${base}/products/${item.id}`} className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream">
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => setViewProductId(item.id)}
                          className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: item.id, name: item.name })}
                          className="rounded-full border border-danger/50 px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/10"
                        >
                          Delete
                        </button>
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

      {viewProductId && (
        <ProductViewModal
          productId={viewProductId}
          base={base}
          storefrontBase={storefrontBase}
          onClose={() => setViewProductId(null)}
        />
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-product-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => {
            if (!deleteMutation.isPending) setDeleteTarget(null);
          }}
        >
          <div
            className="pop-enter w-full max-w-md rounded-2xl border border-admin-line bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-product-title" className="font-heading text-lg font-semibold text-dark">
              Delete product?
            </h2>
            <p className="mt-2 text-sm text-muted">
              Are you sure you want to delete <span className="font-semibold text-dark">{deleteTarget.name}</span>?
              Products linked to existing orders will be archived instead.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={deleteMutation.isPending}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                className="bg-danger hover:bg-danger/90"
                loading={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductViewModal({
  productId,
  base,
  storefrontBase,
  onClose,
}: {
  productId: string;
  base: string;
  storefrontBase: string;
  onClose: () => void;
}) {
  const detailQuery = useQuery({
    queryKey: ['vendor-product', productId],
    queryFn: ({ signal }) => fetchVendorProduct(productId, signal),
  });

  const p = detailQuery.data;
  const totalStock = p ? p.variants.reduce((sum, v) => sum + v.stock, 0) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Product details"
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-admin-line bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-admin-line bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-serif text-lg font-bold text-dark">
              {p ? p.name : 'Product Details'}
            </h2>
            {p && (
              <p className="text-xs text-muted">
                SKU: {p.sku} · {p.variants.length} variant{p.variants.length === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-admin-line text-muted transition hover:bg-cream hover:text-dark"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {detailQuery.isPending && (
            <div className="space-y-3">
              <Skeleton className="h-44 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
          )}

          {detailQuery.isError && (
            <ErrorState
              title="Could not load product"
              message={errorText(detailQuery.error)}
              actionLabel="Try again"
              onAction={() => void detailQuery.refetch()}
            />
          )}

          {p && (
            <>
              <div className="grid gap-5 sm:grid-cols-[180px_minmax(0,1fr)]">
                <SafeImage
                  src={p.images[0]?.url}
                  alt={p.images[0]?.alt || p.name}
                  className="aspect-[3/4] w-full rounded-xl border border-admin-line object-cover"
                />
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge>
                    {p.fabric && (
                      <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-medium text-button">
                        {p.fabric}
                      </span>
                    )}
                    {p.zariType && (
                      <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-medium text-button">
                        {p.zariType}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="font-serif text-2xl font-bold text-dark">{formatMoney(p.price)}</span>
                    {p.mrp > p.price && (
                      <span className="text-sm text-muted line-through">{formatMoney(p.mrp)}</span>
                    )}
                    <span className="text-xs font-medium text-muted">Total stock: {totalStock}</span>
                  </div>

                  {p.description ? (
                    <p className="text-sm leading-relaxed text-dark/85">{p.description}</p>
                  ) : (
                    <p className="text-sm italic text-muted">No description added yet.</p>
                  )}

                  {(p.sareeLength || p.blouseLength) && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-admin-line bg-admin-page/40 p-3 text-xs">
                      {p.sareeLength && (
                        <div>
                          <span className="text-muted">Saree length: </span>
                          <span className="font-medium text-dark">{p.sareeLength}</span>
                        </div>
                      )}
                      {p.hasBlousePiece && p.blouseLength && (
                        <div>
                          <span className="text-muted">Blouse piece: </span>
                          <span className="font-medium text-dark">{p.blouseLength}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {p.images.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {p.images.map((img, i) => (
                    <SafeImage
                      key={img.url + i}
                      src={img.url}
                      alt={img.alt || p.name}
                      className="size-16 rounded-lg border border-admin-line object-cover"
                    />
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-admin-line">
                <div className="border-b border-admin-line bg-admin-page/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  Variants ({p.variants.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-admin-line text-muted">
                      <tr>
                        <th className="px-4 py-2">Colour / Size</th>
                        <th className="px-4 py-2">SKU</th>
                        <th className="px-4 py-2">Price</th>
                        <th className="px-4 py-2 text-right">Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-admin-line">
                      {p.variants.map((v) => (
                        <tr key={v.id}>
                          <td className="px-4 py-2 font-medium text-dark">
                            {v.colour?.name ?? 'Default'} {v.size ? `· ${v.size}` : ''}
                          </td>
                          <td className="px-4 py-2 text-muted">{v.sku}</td>
                          <td className="px-4 py-2 font-semibold">{formatMoney(v.price)}</td>
                          <td className="px-4 py-2 text-right font-semibold">{v.stock}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-admin-line pt-4">
                {p.status !== 'active' ? (
                  <p className="text-xs text-muted">
                    Status is <strong>{p.status}</strong> — set status to <strong>Active</strong> to make it visible on the storefront.
                  </p>
                ) : (
                  <span className="text-xs text-emerald-700 font-medium">Live on Khushi Collections storefront</span>
                )}
                <div className="flex flex-wrap gap-2">
                  <Link to={`${base}/products/${p.id}`} className={buttonClass('secondary')}>
                    Edit Product
                  </Link>
                  {p.status === 'active' && (
                    <a
                      href={`${storefrontBase}/products/${p.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonClass('primary')}
                    >
                      Open on Storefront
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
