import { ApiError, errorText } from '@shared/api/client';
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
import { Link, useParams, useSearchParams } from 'react-router';
import { type ProductStatus, fetchAdminProducts } from '../api/catalogue';
import {
  type AdminStore,
  fetchAdminStore,
  setStoreCommission,
  setStoreStatus,
  type StoreStatus,
} from '../api/stores';

const STORE_STATUS_TONE: Record<StoreStatus, 'gold' | 'dark' | 'muted'> = {
  approved: 'gold',
  pending: 'muted',
  suspended: 'dark',
};

const STORE_STATUS_LABEL: Record<StoreStatus, string> = {
  approved: 'Approved',
  pending: 'Pending',
  suspended: 'Suspended',
};

const PRODUCT_STATUS_TONE: Record<ProductStatus, 'gold' | 'dark' | 'muted'> = {
  active: 'gold',
  draft: 'muted',
  inactive: 'dark',
  archived: 'dark',
};

const PRODUCT_STATUS_FILTER = [
  { value: '', label: 'All (excludes archived)' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
] as const;

export function StoreDetailPage() {
  const { id = '' } = useParams();

  const storeQuery = useQuery({
    queryKey: ['admin-store', id],
    queryFn: ({ signal }) => fetchAdminStore(id, signal),
  });

  if (storeQuery.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading store" className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (storeQuery.isError) {
    if (storeQuery.error instanceof ApiError && storeQuery.error.status === 404) {
      return (
        <EmptyState
          title="Store not found"
          message="This store does not exist or may have been removed."
          action={
            <Link to="/stores" className={buttonClass('primary')}>
              Back to stores
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        title="Could not load store"
        message={errorText(storeQuery.error)}
        actionLabel="Try again"
        onAction={() => void storeQuery.refetch()}
      />
    );
  }

  return <StoreDetail store={storeQuery.data} />;
}

function StoreDetail({ store }: { store: AdminStore }) {
  const toast = useToast();
  const client = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const search = searchParams.get('search') ?? '';
  const status = searchParams.get('status') ?? '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [syncedKey, setSyncedKey] = useState(search);
  if (syncedKey !== search) {
    setSyncedKey(search);
    setDraftSearch(search);
  }

  const [note, setNote] = useState('');
  const [commissionPct, setCommissionPct] = useState(String(store.commissionBps / 100));
  const commissionDirty = commissionPct.trim() !== String(store.commissionBps / 100);

  const invalidateStore = () => {
    void client.invalidateQueries({ queryKey: ['admin-store', store.id] });
    void client.invalidateQueries({ queryKey: ['admin-stores'] });
  };

  const statusMutation = useMutation({
    mutationFn: (next: StoreStatus) => setStoreStatus(store.id, { status: next, note: note.trim(), revision: store.revision }),
    onSuccess: (updated) => {
      invalidateStore();
      setNote('');
      toast(`Store ${STORE_STATUS_LABEL[updated.status].toLowerCase()}.`, 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const commissionMutation = useMutation({
    mutationFn: (commissionBps: number) => setStoreCommission(store.id, { commissionBps, revision: store.revision }),
    onSuccess: () => {
      invalidateStore();
      toast('Commission updated.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const saveCommission = () => {
    const pct = Number(commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      toast('Commission must be between 0 and 100%.', 'error');
      return;
    }
    commissionMutation.mutate(Math.round(pct * 100));
  };

  const listParams = useMemo(
    () => ({ store: store.id, ...(search ? { search } : {}), ...(status ? { status } : {}), page }),
    [store.id, search, status, page],
  );

  const productsQuery = useQuery({
    queryKey: ['admin-products', listParams],
    queryFn: ({ signal }) => fetchAdminProducts(listParams, signal),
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

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    updateParam({ search: draftSearch.trim() });
  };

  const hrefForPage = (targetPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (targetPage <= 1) next.delete('page');
    else next.set('page', String(targetPage));
    const qs = next.toString();
    return qs ? `/stores/${store.id}?${qs}` : `/stores/${store.id}`;
  };

  const hasFilters = Boolean(search || status);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link to="/stores" className="text-sm font-semibold text-button hover:underline">
          ← Back to stores
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{store.name}</h1>
          <Badge tone={STORE_STATUS_TONE[store.status]}>{STORE_STATUS_LABEL[store.status]}</Badge>
        </div>
        <p className="text-sm text-muted">
          {store.company || '—'} · {store.email} · {store.phone || 'no phone'}
        </p>
        <p className="text-xs text-muted">
          {[store.address.line, store.address.city, store.address.state, store.address.pin].filter(Boolean).join(', ')}
        </p>
        {store.description && <p className="max-w-2xl pt-1 text-sm text-dark">{store.description}</p>}
      </div>

      {/* Store management */}
      <section className="space-y-4 rounded-2xl border border-admin-line bg-white p-5">
        <h2 className="text-lg font-semibold">Manage store</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Input
              label="Commission (%)"
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={commissionPct}
              onChange={(e) => setCommissionPct(e.target.value)}
            />
          </div>
          <Button variant="secondary" disabled={!commissionDirty} loading={commissionMutation.isPending} onClick={saveCommission}>
            Save commission
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-admin-line pt-4">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <Input label="Reason / note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shown to the vendor" />
          </div>
          {store.status !== 'approved' && (
            <Button loading={statusMutation.isPending} onClick={() => statusMutation.mutate('approved')}>
              Approve
            </Button>
          )}
          {store.status === 'approved' && (
            <Button variant="secondary" loading={statusMutation.isPending} onClick={() => statusMutation.mutate('suspended')}>
              Suspend
            </Button>
          )}
          {store.status === 'suspended' && (
            <Button variant="secondary" loading={statusMutation.isPending} onClick={() => statusMutation.mutate('pending')}>
              Move to pending
            </Button>
          )}
        </div>
        {store.statusNote && <p className="text-xs text-muted">Current note: {store.statusNote}</p>}
      </section>

      {/* Products */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Products in this store</h2>
          <Link to={`/products/new?store=${store.id}`} className={buttonClass('primary')}>
            Add product
          </Link>
        </div>

        <form onSubmit={applySearch} className="flex flex-wrap items-end gap-3 rounded-2xl border border-admin-line bg-white p-3" aria-label="Filter products">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <Input label="Search" placeholder="Name, SKU, fabric, tag" value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} />
          </div>
          <div className="w-full sm:w-56">
            <Select label="Status" value={status} onChange={(e) => updateParam({ status: e.target.value })} options={PRODUCT_STATUS_FILTER} />
          </div>
          <Button type="submit">Search</Button>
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
              title={hasFilters ? 'No matching products' : 'No products in this store yet'}
              message={hasFilters ? 'Try clearing or adjusting your filters.' : 'Add the store’s first product.'}
              action={
                hasFilters ? undefined : (
                  <Link to={`/products/new?store=${store.id}`} className={buttonClass('primary')}>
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
            <div className="overflow-x-auto rounded-2xl border border-admin-line bg-white">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-admin-line bg-admin-page/60 text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3 text-right">#</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Stock</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-admin-line">
                  {productsQuery.data.items.map((item, i) => (
                    <tr key={item.id} className="hover:bg-admin-page/30">
                      <td className="px-4 py-3 text-right text-muted tabular-nums">
                        {(productsQuery.data.page - 1) * productsQuery.data.pageSize + i + 1}
                      </td>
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
                        <Badge tone={PRODUCT_STATUS_TONE[item.status]}>{item.status}</Badge>
                      </td>
                      <td className="px-4 py-3 font-semibold">{formatMoney(item.price)}</td>
                      <td className="px-4 py-3">
                        <span>{item.totalStock}</span> <span className="text-xs text-muted">({item.variantCount})</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          <Link
                            to={`/products/${item.id}`}
                            className="rounded-full border border-brown px-4 py-1.5 text-xs font-semibold text-button hover:bg-cream"
                          >
                            Edit
                          </Link>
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
      </section>
    </div>
  );
}
