import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  type AdminStore,
  fetchAdminStores,
  setStoreCommission,
  setStoreStatus,
  STORE_STATUS_FILTER,
  type StoreStatus,
} from '../api/stores';

const STATUS_TONE: Record<StoreStatus, 'gold' | 'dark' | 'muted'> = {
  approved: 'gold',
  pending: 'muted',
  suspended: 'dark',
};

const STATUS_LABEL: Record<StoreStatus, string> = {
  approved: 'Approved',
  pending: 'Pending',
  suspended: 'Suspended',
};

export function StoresPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const client = useQueryClient();

  const status = searchParams.get('status') ?? '';
  const search = searchParams.get('search') ?? '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [syncedKey, setSyncedKey] = useState(search);
  if (syncedKey !== search) {
    setSyncedKey(search);
    setDraftSearch(search);
  }

  const listParams = useMemo(
    () => ({ ...(status ? { status } : {}), ...(search ? { search } : {}), page }),
    [status, search, page],
  );

  const storesQuery = useQuery({
    queryKey: ['admin-stores', listParams],
    queryFn: ({ signal }) => fetchAdminStores(listParams, signal),
  });

  const statusMutation = useMutation({
    mutationFn: ({ store, next, note }: { store: AdminStore; next: StoreStatus; note?: string }) =>
      setStoreStatus(store.id, { status: next, note: note ?? '', revision: store.revision }),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['admin-stores'] });
      toast(`Store ${STATUS_LABEL[updated.status].toLowerCase()}.`, 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const commissionMutation = useMutation({
    mutationFn: ({ store, commissionBps }: { store: AdminStore; commissionBps: number }) =>
      setStoreCommission(store.id, { commissionBps, revision: store.revision }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-stores'] });
      toast('Commission updated.', 'success');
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

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    updateParam({ search: draftSearch.trim() });
  };

  const hrefForPage = (targetPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (targetPage <= 1) next.delete('page');
    else next.set('page', String(targetPage));
    const qs = next.toString();
    return qs ? `/stores?${qs}` : '/stores';
  };

  const hasFilters = Boolean(status || search);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Vendor stores</h1>
        <p className="mt-1 text-sm text-muted">Approve sellers, suspend stores, and set each store's commission.</p>
      </div>

      <form onSubmit={applySearch} className="flex flex-wrap items-end gap-3 rounded-2xl border border-admin-line bg-white p-3" aria-label="Filter stores">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Input label="Search" placeholder="Name, company or email" value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} />
        </div>
        <div className="w-full sm:w-52">
          <Select label="Status" value={status} onChange={(e) => updateParam({ status: e.target.value })} options={STORE_STATUS_FILTER} />
        </div>
        <Button type="submit">Search</Button>
      </form>

      {storesQuery.isPending ? (
        <div aria-busy="true" aria-label="Loading stores" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : storesQuery.isError ? (
        <ErrorState
          title="Could not load stores"
          message={errorText(storesQuery.error)}
          actionLabel="Try again"
          onAction={() => void storesQuery.refetch()}
        />
      ) : storesQuery.data.stores.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState
            title={hasFilters ? 'No matching stores' : 'No vendor stores yet'}
            message={hasFilters ? 'Try clearing or adjusting your filters.' : 'Stores appear here when sellers register.'}
          />
        </div>
      ) : (
        <>
          <PageSummary
            page={storesQuery.data.page}
            pageCount={Math.max(1, Math.ceil(storesQuery.data.total / storesQuery.data.pageSize))}
            shown={storesQuery.data.stores.length}
            total={storesQuery.data.total}
            unit="stores"
          />
          <div className="space-y-3">
            {storesQuery.data.stores.map((store) => (
              <StoreRow
                key={store.id}
                store={store}
                statusBusy={statusMutation.isPending && statusMutation.variables?.store.id === store.id}
                commissionBusy={commissionMutation.isPending && commissionMutation.variables?.store.id === store.id}
                onStatus={(next, note) => statusMutation.mutate({ store, next, note })}
                onCommission={(commissionBps) => commissionMutation.mutate({ store, commissionBps })}
              />
            ))}
          </div>
          <Pagination
            page={storesQuery.data.page}
            pageCount={Math.max(1, Math.ceil(storesQuery.data.total / storesQuery.data.pageSize))}
            hrefFor={hrefForPage}
          />
        </>
      )}
    </div>
  );
}

function StoreRow({
  store,
  statusBusy,
  commissionBusy,
  onStatus,
  onCommission,
}: {
  store: AdminStore;
  statusBusy: boolean;
  commissionBusy: boolean;
  onStatus: (next: StoreStatus, note?: string) => void;
  onCommission: (commissionBps: number) => void;
}) {
  const [note, setNote] = useState('');
  const [commissionPct, setCommissionPct] = useState(String(store.commissionBps / 100));
  const commissionDirty = commissionPct.trim() !== String(store.commissionBps / 100);

  const saveCommission = () => {
    const pct = Number(commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return;
    onCommission(Math.round(pct * 100));
  };

  return (
    <article className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-dark">{store.name}</h2>
            <Badge tone={STATUS_TONE[store.status]}>{STATUS_LABEL[store.status]}</Badge>
          </div>
          <p className="text-sm text-muted">
            {store.company || '—'} · {store.email} · {store.phone || 'no phone'}
          </p>
          <p className="text-xs text-muted">
            {store.address.city}
            {store.address.state ? `, ${store.address.state}` : ''} {store.address.pin}
          </p>
          {store.statusNote && <p className="mt-1 text-xs text-muted">Note: {store.statusNote}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-t border-admin-line pt-3">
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
        <Button variant="secondary" disabled={!commissionDirty} loading={commissionBusy} onClick={saveCommission}>
          Save commission
        </Button>

        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Input label="Reason / note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shown to the vendor" />
        </div>
        {store.status !== 'approved' && (
          <Button loading={statusBusy} onClick={() => onStatus('approved', note)}>
            Approve
          </Button>
        )}
        {store.status === 'approved' && (
          <Button variant="secondary" loading={statusBusy} onClick={() => onStatus('suspended', note)}>
            Suspend
          </Button>
        )}
        {store.status === 'suspended' && (
          <Button variant="secondary" loading={statusBusy} onClick={() => onStatus('pending', note)}>
            Move to pending
          </Button>
        )}
      </div>
    </article>
  );
}
