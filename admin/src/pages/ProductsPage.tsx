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
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  type AdminProductListItem,
  archiveAdminProduct,
  deleteAdminProduct,
  duplicateAdminProduct,
  fetchAdminCategories,
  fetchAdminProducts,
  PRODUCT_FLAGS,
  type ProductStatus,
  rupeesToPaise,
} from '../api/catalogue';
import { ConfirmModal } from '../components/ConfirmModal';

const STATUS_TONE: Record<ProductStatus, 'gold' | 'dark' | 'muted'> = {
  active: 'gold',
  draft: 'muted',
  inactive: 'dark',
  archived: 'dark',
};

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'name-asc', label: 'Name (A–Z)' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'stock-asc', label: 'Stock: low to high' },
  { value: 'stock-desc', label: 'Stock: high to low' },
] as const;

const STOCK_OPTIONS = [
  { value: '', label: 'All stock levels' },
  { value: 'in-stock', label: 'In stock' },
  { value: 'low-stock', label: 'Low stock (1–5)' },
  { value: 'out-of-stock', label: 'Out of stock' },
] as const;

const IMAGE_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'with', label: 'With image' },
  { value: 'missing', label: 'Missing image' },
] as const;

// Archived products are hidden from the default list; this filter is the only way to see them.
const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All (excludes archived)' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived products' },
] as const;

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const client = useQueryClient();

  const search = searchParams.get('search') ?? '';
  const category = searchParams.get('category') ?? '';
  const status = searchParams.get('status') ?? '';
  const flag = searchParams.get('flag') ?? '';
  const tag = searchParams.get('tag') ?? '';
  const stock = searchParams.get('stock') ?? '';
  const image = searchParams.get('image') ?? '';
  const minPrice = searchParams.get('minPrice') ?? '';
  const maxPrice = searchParams.get('maxPrice') ?? '';
  const sort = searchParams.get('sort') ?? 'newest';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [draftTag, setDraftTag] = useState(tag);
  const [draftMinPrice, setDraftMinPrice] = useState(minPrice);
  const [draftMaxPrice, setDraftMaxPrice] = useState(maxPrice);

  // Keep the free-text inputs in step with the address, e.g. after Reset or browser back/forward.
  const urlKey = `${search}|${tag}|${minPrice}|${maxPrice}`;
  const [syncedKey, setSyncedKey] = useState(urlKey);
  if (syncedKey !== urlKey) {
    setSyncedKey(urlKey);
    setDraftSearch(search);
    setDraftTag(tag);
    setDraftMinPrice(minPrice);
    setDraftMaxPrice(maxPrice);
  }
  const [confirmDelete, setConfirmDelete] = useState<AdminProductListItem | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const minPaise = minPrice ? rupeesToPaise(minPrice) : null;
  const maxPaise = maxPrice ? rupeesToPaise(maxPrice) : null;

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories', 'all'],
    queryFn: ({ signal }) => fetchAdminCategories({}, signal),
  });

  const listParams = useMemo(
    () => ({
      ...(search ? { search } : {}),
      ...(category ? { category } : {}),
      ...(status ? { status } : {}),
      ...(flag ? { flag } : {}),
      ...(tag ? { tag } : {}),
      ...(stock ? { stock } : {}),
      ...(image ? { image } : {}),
      ...(minPaise !== null ? { minPrice: String(minPaise) } : {}),
      ...(maxPaise !== null ? { maxPrice: String(maxPaise) } : {}),
      ...(sort !== 'newest' ? { sort } : {}),
      page,
    }),
    [search, category, status, flag, tag, stock, image, minPaise, maxPaise, sort, page],
  );

  const productsQuery = useQuery({
    queryKey: ['admin-products', listParams],
    queryFn: ({ signal }) => fetchAdminProducts(listParams, signal),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateAdminProduct(id),
    onSuccess: (copy) => {
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      toast('Product duplicated as draft.', 'success');
      void navigate(`/products/${copy.id}`);
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const archiveMutation = useMutation({
    mutationFn: (item: AdminProductListItem) => archiveAdminProduct(item.id, item.revision),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      toast('Product archived.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminProduct(id),
    onSuccess: (result) => {
      setConfirmDelete(null);
      setDeleteError('');
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      toast(
        result.action === 'archived'
          ? 'Product appears in past orders and was archived.'
          : 'Product deleted.',
        'success',
      );
    },
    onError: (err) => setDeleteError(errorText(err)),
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
    updateParam({
      search: draftSearch.trim(),
      tag: draftTag.trim(),
      minPrice: draftMinPrice.trim(),
      maxPrice: draftMaxPrice.trim(),
    });
  };

  const resetFilters = () => {
    setDraftSearch('');
    setDraftTag('');
    setDraftMinPrice('');
    setDraftMaxPrice('');
    setSearchParams({});
  };

  const hrefForPage = (targetPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (targetPage <= 1) next.delete('page');
    else next.set('page', String(targetPage));
    const qs = next.toString();
    return qs ? `/products?${qs}` : '/products';
  };

  const categoryOptions = [
    { value: '', label: 'All categories' },
    ...(categoriesQuery.data ?? []).map((c) => ({
      value: c.id,
      label: `${c.level === 'sub' ? '— ' : c.level === 'child' ? '—— ' : ''}${c.name}`,
    })),
  ];

  const hasFilters = Boolean(search || category || status || flag || tag || stock || image || minPrice || maxPrice);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Products</h1>
        </div>
        <Link to="/products/new" className={buttonClass('primary')}>
          Add product
        </Link>
      </div>

      <form
        onSubmit={applyFilters}
        className="space-y-3 rounded-2xl border border-admin-line bg-white p-3"
        aria-label="Filter products"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          <Input
            label="Search"
            placeholder="Name, SKU, fabric, tag"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
          <Select
            label="Category"
            value={category}
            onChange={(e) => updateParam({ category: e.target.value })}
            options={categoryOptions}
          />
          <Select
            label="Status"
            value={status}
            onChange={(e) => updateParam({ status: e.target.value })}
            options={STATUS_FILTER_OPTIONS}
          />
          <Select
            label="Curation flag"
            value={flag}
            onChange={(e) => updateParam({ flag: e.target.value })}
            options={[{ value: '', label: 'All flags' }, ...PRODUCT_FLAGS]}
          />
          <Select
            label="Stock"
            value={stock}
            onChange={(e) => updateParam({ stock: e.target.value })}
            options={STOCK_OPTIONS}
          />
          <Select
            label="Image"
            value={image}
            onChange={(e) => updateParam({ image: e.target.value })}
            options={IMAGE_OPTIONS}
          />
          <Input
            label="Tag"
            placeholder="e.g. silk"
            value={draftTag}
            onChange={(e) => setDraftTag(e.target.value)}
          />
          <Input
            label="Min price (₹)"
            type="number"
            min="1"
            step="1"
            value={draftMinPrice}
            onChange={(e) => setDraftMinPrice(e.target.value)}
          />
          <Input
            label="Max price (₹)"
            type="number"
            min="1"
            step="1"
            value={draftMaxPrice}
            onChange={(e) => setDraftMaxPrice(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-56">
            <Select
              label="Sort by"
              value={sort}
              onChange={(e) => updateParam({ sort: e.target.value })}
              options={SORT_OPTIONS}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            {hasFilters && (
              <Button variant="secondary" onClick={resetFilters}>
                Reset filters
              </Button>
            )}
            <Button type="submit" variant="primary">
              Apply filters
            </Button>
          </div>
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
                : 'Create your first product to start building the catalogue.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={resetFilters}>
                  Reset filters
                </Button>
              ) : (
                <Link to="/products/new" className={buttonClass('primary')}>
                  Add product
                </Link>
              )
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

          {/* Mobile card list (360px & 768px) */}
          <div className="space-y-3 lg:hidden">
            {productsQuery.data.items.map((item, i) => (
              <article key={item.id} className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
                <div className="flex items-start gap-3">
                  <span className="shrink-0 pt-1 text-xs font-semibold text-muted tabular-nums">
                    {(productsQuery.data.page - 1) * 20 + i + 1}.
                  </span>
                  <SafeImage
                    src={item.image?.url}
                    alt={item.image?.alt || item.name}
                    className="size-16 shrink-0 overflow-hidden rounded-xl border border-admin-line object-cover [&>span]:hidden"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/products/${item.id}`} className="font-semibold text-dark underline-offset-2 hover:underline">
                        {item.name}
                      </Link>
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                    </div>
                    <p className="text-xs text-muted">
                      SKU: {item.sku} {item.categoryName ? `· ${item.categoryName}` : ''}
                    </p>
                    <p className="text-xs text-muted">
                      Store:{' '}
                      {item.storeName ? (
                        <Link to={`/stores/${item.storeSlug ?? item.store}`} className="font-semibold text-button hover:underline">
                          {item.storeName}
                        </Link>
                      ) : (
                        <span className="font-semibold">Khushi Collections</span>
                      )}
                    </p>
                    <p className="text-sm font-semibold">
                      {formatMoney(item.price)} · Stock: {item.totalStock} ({item.variantCount}{' '}
                      {item.variantCount === 1 ? 'variant' : 'variants'})
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/products/${item.id}`} className={buttonClass('secondary')}>
                    Edit
                  </Link>
                  <Button
                    variant="secondary"
                    onClick={() => duplicateMutation.mutate(item.id)}
                    loading={duplicateMutation.isPending && duplicateMutation.variables === item.id}
                  >
                    Duplicate
                  </Button>
                  {item.status !== 'archived' && (
                    <Button
                      variant="secondary"
                      onClick={() => archiveMutation.mutate(item)}
                      loading={archiveMutation.isPending && archiveMutation.variables?.id === item.id}
                    >
                      Archive
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDeleteError('');
                      setConfirmDelete(item);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop table (1024px & 1440px) */}
          <div className="hidden overflow-x-auto rounded-2xl border border-admin-line bg-white lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-admin-line bg-admin-page/60 text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3 text-right">#</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-line">
                {productsQuery.data.items.map((item, i) => (
                  <tr key={item.id} className="hover:bg-admin-page/30">
                    <td className="px-4 py-3 text-right text-muted tabular-nums">{(productsQuery.data.page - 1) * 20 + i + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={item.image?.url}
                          alt={item.image?.alt || item.name}
                          className="size-12 shrink-0 overflow-hidden rounded-lg border border-admin-line object-cover [&>span]:hidden"
                        />
                        <div className="min-w-0">
                          <Link to={`/products/${item.id}`} className="font-semibold text-dark hover:underline">
                            {item.name}
                          </Link>
                          <p className="text-xs text-muted">SKU: {item.sku}</p>
                          <p className="text-xs text-muted">
                            Store:{' '}
                            {item.storeName ? (
                              <Link
                                to={`/stores/${item.storeSlug ?? item.store}`}
                                className="font-semibold text-button hover:underline"
                              >
                                {item.storeName}
                              </Link>
                            ) : (
                              <span className="font-semibold">Khushi Collections</span>
                            )}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted">{item.categoryName ?? 'Uncategorised'}</td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold">{formatMoney(item.price)}</td>
                    <td className="px-4 py-3">
                      <span>{item.totalStock}</span>{' '}
                      <span className="text-xs text-muted">({item.variantCount})</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link to={`/products/${item.id}`} className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream">
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => duplicateMutation.mutate(item.id)}
                          disabled={duplicateMutation.isPending}
                          className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream disabled:opacity-60"
                        >
                          Duplicate
                        </button>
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
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError('');
                            setConfirmDelete(item);
                          }}
                          className="rounded-full border border-danger px-3 py-1.5 text-xs font-semibold text-danger hover:bg-cream"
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

          <Pagination
            page={productsQuery.data.page}
            pageCount={productsQuery.data.pageCount}
            hrefFor={hrefForPage}
          />
        </>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete product"
        message={
          confirmDelete
            ? `Delete "${confirmDelete.name}"? If this product appears in past orders, it will be archived instead.`
            : ''
        }
        confirmLabel="Delete product"
        busy={deleteMutation.isPending}
        error={deleteError}
        onConfirm={() => {
          if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
        }}
        onCancel={() => {
          setConfirmDelete(null);
          setDeleteError('');
        }}
      />
    </div>
  );
}
