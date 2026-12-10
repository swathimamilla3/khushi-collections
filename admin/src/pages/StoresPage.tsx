import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select, Textarea } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  type AdminStore,
  createAdminStore,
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
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Vendor stores</h1>
          <p className="mt-1 text-sm text-muted">Create, approve, suspend stores, and set each store's commission.</p>
        </div>
        <Button onClick={() => setShowCreate((s) => !s)}>{showCreate ? 'Close' : 'Create store'}</Button>
      </div>

      {showCreate && (
        <CreateStorePanel
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            void client.invalidateQueries({ queryKey: ['admin-stores'] });
          }}
        />
      )}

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

function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$%';
  const nums = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(nums, (n) => chars[n % chars.length]).join('');
}

function CreateStorePanel({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: '',
    company: '',
    email: '',
    phone: '',
    line: '',
    city: '',
    state: '',
    pin: '',
    description: '',
  });
  const [password, setPassword] = useState(generatePassword);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const mutation = useMutation({
    mutationFn: () =>
      createAdminStore({
        name: form.name.trim(),
        company: form.company.trim(),
        email: form.email.trim(),
        password,
        phone: form.phone.trim(),
        address: { line: form.line.trim(), city: form.city.trim(), state: form.state.trim(), pin: form.pin.trim() },
        description: form.description.trim(),
      }),
    onSuccess: (store) => {
      toast('Store created and approved.', 'success');
      setCreated({ email: store.email, password });
      onCreated();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    mutation.mutate();
  };

  if (created) {
    return (
      <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <h2 className="text-lg font-semibold text-emerald-900">Store created</h2>
        <p className="text-sm text-emerald-900">
          Share these sign-in details with the seller. They sign in at <strong>/vendor</strong>. Save the password now — it
          is not shown again.
        </p>
        <dl className="grid gap-1 text-sm">
          <div className="flex gap-2">
            <dt className="font-semibold">Email:</dt>
            <dd className="font-mono">{created.email}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-semibold">Password:</dt>
            <dd className="font-mono">{created.password}</dd>
          </div>
        </dl>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setCreated(null);
              setForm({ name: '', company: '', email: '', phone: '', line: '', city: '', state: '', pin: '', description: '' });
              setPassword(generatePassword());
            }}
          >
            Create another
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-admin-line bg-white p-5" aria-label="Create a store">
      <h2 className="text-lg font-semibold">Create a store</h2>
      <p className="text-sm text-muted">The store is created already approved. A password is generated for the seller.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Store name" required maxLength={120} placeholder="e.g. Lakshmi Silks" value={form.name} onChange={set('name')} />
        <Input label="Company / legal name" maxLength={160} placeholder="As on GST / invoices" value={form.company} onChange={set('company')} />
        <Input label="Email (sign-in)" type="email" required maxLength={254} placeholder="seller@example.com" value={form.email} onChange={set('email')} />
        <Input label="Phone" type="tel" required maxLength={20} placeholder="10-digit mobile" value={form.phone} onChange={set('phone')} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <Input label="Generated password" value={password} readOnly hint="Share this with the seller." />
        </div>
        <Button variant="secondary" onClick={() => setPassword(generatePassword())}>
          Regenerate
        </Button>
      </div>
      <Input label="Address line" required maxLength={200} placeholder="Shop / building, street" value={form.line} onChange={set('line')} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="City" required maxLength={80} value={form.city} onChange={set('city')} />
        <Input label="State" required maxLength={80} value={form.state} onChange={set('state')} />
        <Input label="PIN" required maxLength={10} placeholder="6-digit" value={form.pin} onChange={set('pin')} />
      </div>
      <Textarea label="About the store (optional)" rows={2} maxLength={2000} value={form.description} onChange={set('description')} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          Create store
        </Button>
      </div>
    </form>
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
