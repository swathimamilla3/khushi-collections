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
import { Pencil, X } from 'lucide-react';
import { type FormEvent, useId, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  type AdminProductListItem,
  type ProductStatus,
  archiveAdminProduct,
  deleteAdminProduct,
  fetchAdminProducts,
  setAdminProductStatus,
  uploadAdminMedia,
} from '../api/catalogue';
import {
  type AdminStore,
  fetchAdminStore,
  fetchStoreStats,
  loginToStore,
  setStoreBanner,
  setStoreCommission,
  setStorePassword,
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

const inr = (n: number) => n.toLocaleString('en-IN');

const PRODUCT_STATUSES: ProductStatus[] = ['draft', 'active', 'inactive', 'archived'];

function ProductStatusCell({ item, storeId }: { item: AdminProductListItem; storeId: string }) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);

  const mutation = useMutation({
    mutationFn: (status: ProductStatus) => setAdminProductStatus(item.id, { status, revision: item.revision }),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['admin-products'] });
      void client.invalidateQueries({ queryKey: ['admin-store-stats', storeId] });
      toast(`Product set to ${updated.status}.`, 'success');
      setEditing(false);
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  if (editing) {
    return (
      <div className="flex items-center gap-1.5">
        <select
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          aria-label={`Set status for ${item.name}`}
          disabled={mutation.isPending}
          defaultValue={item.status}
          onChange={(e) => {
            const next = e.target.value as ProductStatus;
            if (next === item.status) setEditing(false);
            else mutation.mutate(next);
          }}
          className="min-h-9 rounded-full border border-brown bg-white px-3 py-1 text-xs font-semibold text-dark capitalize disabled:opacity-60"
        >
          {PRODUCT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label="Cancel status change"
          onClick={() => setEditing(false)}
          className="rounded-full p-1 text-muted hover:bg-cream hover:text-button"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Badge tone={PRODUCT_STATUS_TONE[item.status]}>{item.status}</Badge>
      <button
        type="button"
        aria-label={`Change status for ${item.name}`}
        onClick={() => setEditing(true)}
        className="rounded-full p-1 text-muted hover:bg-cream hover:text-button"
      >
        <Pencil aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

function ProductActions({ item, storeId }: { item: AdminProductListItem; storeId: string }) {
  const client = useQueryClient();
  const toast = useToast();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const invalidate = () => {
    void client.invalidateQueries({ queryKey: ['admin-products'] });
    void client.invalidateQueries({ queryKey: ['admin-store-stats', storeId] });
  };

  const archiveMutation = useMutation({
    mutationFn: () => archiveAdminProduct(item.id, item.revision),
    onSuccess: () => {
      invalidate();
      toast('Product archived.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAdminProduct(item.id),
    onSuccess: (res) => {
      invalidate();
      toast(
        res.action === 'deleted'
          ? 'Product deleted.'
          : 'Product has orders, so it was archived instead of deleted.',
        'success',
      );
      setConfirmingDelete(false);
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const busy = archiveMutation.isPending || deleteMutation.isPending;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <Link
        to={`/products/${item.id}`}
        className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream"
      >
        Edit
      </Link>
      {item.status !== 'archived' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => archiveMutation.mutate()}
          className="rounded-full border border-admin-line px-3 py-1.5 text-xs font-semibold text-dark hover:bg-cream disabled:opacity-60"
        >
          {archiveMutation.isPending ? 'Archiving…' : 'Archive'}
        </button>
      )}
      {confirmingDelete ? (
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => deleteMutation.mutate()}
            className="rounded-full bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
          >
            {deleteMutation.isPending ? 'Deleting…' : 'Confirm delete'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmingDelete(false)}
            className="rounded-full border border-admin-line px-2.5 py-1.5 text-xs text-muted hover:bg-cream disabled:opacity-60"
          >
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmingDelete(true)}
          className="rounded-full border border-danger/50 px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger/10 disabled:opacity-60"
        >
          Delete
        </button>
      )}
    </div>
  );
}

const PRODUCT_STATUS_FILTER = [
  { value: '', label: 'All (excludes archived)' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
] as const;

export function StoreDetailPage() {
  const { slug = '' } = useParams();

  const storeQuery = useQuery({
    queryKey: ['admin-store', slug],
    queryFn: ({ signal }) => fetchAdminStore(slug, signal),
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

  const [commissionPct, setCommissionPct] = useState(String(store.commissionBps / 100));
  const [syncedBps, setSyncedBps] = useState(store.commissionBps);
  if (syncedBps !== store.commissionBps) {
    setSyncedBps(store.commissionBps);
    setCommissionPct(String(store.commissionBps / 100));
  }
  const commissionDirty = commissionPct.trim() !== String(store.commissionBps / 100);

  const invalidateStore = () => {
    void client.invalidateQueries({ queryKey: ['admin-store'] });
    void client.invalidateQueries({ queryKey: ['admin-stores'] });
  };

  const statusMutation = useMutation({
    mutationFn: (next: StoreStatus) => setStoreStatus(store.id, { status: next, note: '', revision: store.revision }),
    onSuccess: (updated) => {
      invalidateStore();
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

  const [editingPassword, setEditingPassword] = useState(false);
  const [password, setPassword] = useState('');
  const passwordMutation = useMutation({
    mutationFn: (next: string) => setStorePassword(store.id, { password: next, revision: store.revision }),
    onSuccess: () => {
      invalidateStore();
      setEditingPassword(false);
      toast('Password updated. Share the new password with the vendor.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const savePassword = () => {
    if (password.trim().length < 12) {
      toast('Password must be at least 12 characters.', 'error');
      return;
    }
    passwordMutation.mutate(password);
  };

  const loginMutation = useMutation({
    mutationFn: () => loginToStore(store.id),
    onError: (err) => toast(errorText(err), 'error'),
  });

  const openStoreDashboard = async () => {
    try {
      await loginMutation.mutateAsync();
      // Vendor and admin share an origin in production; in local dev the vendor app runs on its own port.
      const vendorUrl =
        window.location.port === '5174'
          ? `${window.location.protocol}//${window.location.hostname}:5176/vendor/`
          : '/vendor/';
      window.open(vendorUrl, '_blank', 'noopener');
    } catch {
      // The mutation's onError already showed the problem.
    }
  };

  const bannerInputId = useId();
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerError, setBannerError] = useState('');

  const bannerMutation = useMutation({
    mutationFn: (body: { bannerUrl: string; bannerPublicId: string | null }) =>
      setStoreBanner(store.id, { ...body, revision: store.revision }),
    onSuccess: (updated) => {
      invalidateStore();
      toast(updated.bannerUrl ? 'Banner updated.' : 'Banner removed.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const onBannerFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setBannerError('');
    try {
      const media = await uploadAdminMedia(file);
      await bannerMutation.mutateAsync({ bannerUrl: media.url, bannerPublicId: media.publicId });
    } catch (err) {
      setBannerError(errorText(err));
    } finally {
      setUploadingBanner(false);
    }
  };

  const listParams = useMemo(
    () => ({ store: store.id, ...(search ? { search } : {}), ...(status ? { status } : {}), page }),
    [store.id, search, status, page],
  );

  const productsQuery = useQuery({
    queryKey: ['admin-products', listParams],
    queryFn: ({ signal }) => fetchAdminProducts(listParams, signal),
  });

  const statsQuery = useQuery({
    queryKey: ['admin-store-stats', store.id],
    queryFn: ({ signal }) => fetchStoreStats(store.id, signal),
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
    return qs ? `/stores/${store.slug}?${qs}` : `/stores/${store.slug}`;
  };

  const hasFilters = Boolean(search || status);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link to="/stores" className="text-sm font-semibold text-button hover:underline">
          ← Back to stores
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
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
          <Button
            variant="secondary"
            loading={loginMutation.isPending}
            disabled={store.status === 'suspended'}
            onClick={() => void openStoreDashboard()}
          >
            Log in to store ↗
          </Button>
        </div>
      </div>

      {/* Store dashboard */}
      {statsQuery.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : statsQuery.isError ? null : (
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {(
            [
              ['Total amount', formatMoney(statsQuery.data.soldAmount), `${inr(statsQuery.data.soldPieces)} pieces · ${inr(statsQuery.data.soldOrders)} orders`],
              ['Sold today', formatMoney(statsQuery.data.soldToday), `${inr(statsQuery.data.soldTodayPieces)} pieces · ${inr(statsQuery.data.soldTodayOrders)} orders`],
              ['Commission earned', formatMoney(statsQuery.data.commissionEarned), `at ${statsQuery.data.commissionBps / 100}% of sales`],
              ['Net payout', formatMoney(statsQuery.data.netPayout), 'owed to the vendor'],
              ['Total products', inr(statsQuery.data.totalProducts), `${inr(statsQuery.data.activeProducts)} active in the shop`],
              ['Orders', inr(statsQuery.data.soldOrders), 'with this store’s products'],
            ] as const
          ).map(([label, value, note]) => (
            <div key={label} className="rounded-2xl border border-admin-line bg-white p-4">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold wrap-anywhere">{value}</dd>
              <dd className="text-sm text-muted">{note}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Store banner */}
      <section className="space-y-3 rounded-2xl border border-admin-line bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Store banner</h2>
            <p className="text-xs text-muted">Wide image shown across the top of the store. Recommended 1600×400.</p>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor={bannerInputId}
              className={`${buttonClass('secondary')} ${uploadingBanner || bannerMutation.isPending ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}
            >
              {store.bannerUrl ? 'Replace banner' : 'Upload banner'}
            </label>
            <input
              id={bannerInputId}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="sr-only"
              disabled={uploadingBanner || bannerMutation.isPending}
              onChange={(e) => {
                const files = e.target.files;
                void onBannerFile(files).finally(() => {
                  e.target.value = '';
                });
              }}
            />
            {store.bannerUrl && (
              <Button
                variant="secondary"
                loading={bannerMutation.isPending && bannerMutation.variables?.bannerUrl === ''}
                onClick={() => bannerMutation.mutate({ bannerUrl: '', bannerPublicId: null })}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
        {uploadingBanner && <p className="text-sm text-muted">Uploading…</p>}
        {bannerError && (
          <p role="alert" className="text-sm text-danger">
            {bannerError}
          </p>
        )}
        {store.bannerUrl ? (
          <SafeImage
            src={store.bannerUrl}
            alt={`${store.name} banner`}
            className="h-40 w-full rounded-xl border border-admin-line object-cover"
          />
        ) : (
          <div className="flex h-40 w-full items-center justify-center rounded-xl border border-dashed border-admin-line bg-admin-page/40 text-sm text-muted">
            No banner yet
          </div>
        )}
      </section>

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

        <div className="space-y-2 border-t border-admin-line pt-4">
          <p className="text-sm font-semibold">Sign-in password</p>
          <p className="text-xs text-muted">
            Sign-in email: <span className="font-semibold">{store.email}</span>
          </p>
          {editingPassword ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-64">
                <Input
                  label="New password"
                  type="text"
                  autoComplete="off"
                  placeholder="At least 12 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <Button disabled={password.trim().length < 12} loading={passwordMutation.isPending} onClick={savePassword}>
                Save
              </Button>
              <button
                type="button"
                className="rounded-full p-2 text-muted hover:bg-cream hover:text-button"
                title="Cancel"
                onClick={() => setEditingPassword(false)}
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm text-muted">••••••••••••</span>
              <button
                type="button"
                className="rounded-full p-1.5 text-muted hover:bg-cream hover:text-button"
                title="Reset password"
                onClick={() => {
                  setPassword('');
                  setEditingPassword(true);
                }}
              >
                <Pencil className="size-4" />
              </button>
            </div>
          )}
        </div>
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
                            className="size-12 shrink-0 overflow-hidden rounded-lg border border-admin-line object-cover [&>span]:hidden"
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
                        <ProductStatusCell item={item} storeId={store.id} />
                      </td>
                      <td className="px-4 py-3 font-semibold">{formatMoney(item.price)}</td>
                      <td className="px-4 py-3">
                        <span>{item.totalStock}</span> <span className="text-xs text-muted">({item.variantCount})</span>
                      </td>
                      <td className="px-4 py-3">
                        <ProductActions item={item} storeId={store.id} />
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
