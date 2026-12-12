import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select, Textarea } from '@shared/ui/Field';
import { normalizeMobileInput } from '@shared/phone';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, X } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  type AdminStore,
  createAdminStore,
  fetchAdminStores,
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Vendor stores</h1>
          <p className="mt-1 text-sm text-muted">Create stores, then open one to manage it and its products.</p>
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
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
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
            message={hasFilters ? 'Try clearing or adjusting your filters.' : 'Create a store, or wait for a seller to register.'}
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

          <div className="overflow-x-auto rounded-2xl border border-admin-line bg-white">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-admin-line bg-admin-page/60 text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-2 py-2.5 text-right">#</th>
                  <th className="px-2.5 py-2.5">Store</th>
                  <th className="px-2.5 py-2.5">Contact</th>
                  <th className="px-2.5 py-2.5">Location</th>
                  <th className="px-2.5 py-2.5">Status</th>
                  <th className="px-2 py-2.5 text-right">Products</th>
                  <th className="px-2 py-2.5 text-right">Commission</th>
                  <th className="px-2.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-line">
                {storesQuery.data.stores.map((store, i) => (
                  <tr key={store.id} className="hover:bg-admin-page/30">
                    <td className="px-2 py-2.5 text-right text-muted tabular-nums">
                      {(storesQuery.data.page - 1) * storesQuery.data.pageSize + i + 1}
                    </td>
                    <td className="px-2.5 py-2.5">
                      <Link to={`/stores/${store.slug}`} className="flex items-center gap-2.5 font-semibold text-dark hover:underline">
                        {store.logoUrl ? (
                          <img
                            src={store.logoUrl}
                            alt={`${store.name} logo`}
                            className="size-8 shrink-0 rounded-lg border border-admin-line object-cover"
                          />
                        ) : (
                          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-admin-line bg-[#58152F] text-[11px] font-bold text-[#D6B44A]">
                            {store.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className="min-w-0 break-words">{store.name}</span>
                      </Link>
                    </td>
                    <td className="px-2.5 py-2.5 text-muted">
                      <p className="text-xs break-all">{store.email}</p>
                      <p className="text-[11px]">{store.phone || 'no phone'}</p>
                    </td>
                    <td className="px-2.5 py-2.5 text-muted">
                      {store.address.city || '—'}
                      {store.address.state ? `, ${store.address.state}` : ''}
                    </td>
                    <td className="px-2.5 py-2.5">
                      <StoreStatusCell store={store} />
                    </td>
                    <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{store.productCount}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{(store.commissionBps / 100).toFixed(2)}%</td>
                    <td className="px-2.5 py-2.5">
                      <div className="flex justify-end">
                        <Link
                          to={`/stores/${store.slug}`}
                          className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream"
                        >
                          View
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

function StoreStatusCell({ store }: { store: AdminStore }) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);

  const mutation = useMutation({
    mutationFn: (next: StoreStatus) => setStoreStatus(store.id, { status: next, note: '', revision: store.revision }),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['admin-stores'] });
      toast(`Store ${STATUS_LABEL[updated.status].toLowerCase()}.`, 'success');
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
          aria-label={`Set status for ${store.name}`}
          disabled={mutation.isPending}
          defaultValue={store.status}
          onChange={(e) => {
            const next = e.target.value as StoreStatus;
            if (next === store.status) setEditing(false);
            else mutation.mutate(next);
          }}
          className="min-h-9 rounded-full border border-brown bg-white px-3 py-1 text-xs font-semibold text-dark disabled:opacity-60"
        >
          <option value="approved">Approved</option>
          <option value="pending">Pending</option>
          <option value="suspended">Suspended</option>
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
      <Badge tone={STATUS_TONE[store.status]}>{STATUS_LABEL[store.status]}</Badge>
      <button
        type="button"
        aria-label={`Change status for ${store.name}`}
        onClick={() => setEditing(true)}
        className="rounded-full p-1 text-muted hover:bg-cream hover:text-button"
      >
        <Pencil aria-hidden className="size-3.5" />
      </button>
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
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: key === 'phone' ? normalizeMobileInput(e.target.value) : e.target.value }));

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
    <form onSubmit={submit} className="compact-form space-y-2.5 rounded-2xl border border-admin-line bg-white p-4" aria-label="Create a store">
      <h2 className="text-lg font-semibold">Create a store</h2>
      <p className="-mt-1 text-sm text-muted">The store is created already approved. A password is generated for the seller.</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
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
      <div className="grid gap-2.5 sm:grid-cols-3">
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
