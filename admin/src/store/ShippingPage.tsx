import { apiRequest, errorText, noContent } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Checkbox, Input, Select } from '@shared/ui/Field';
import { IconButton } from '@shared/ui/IconButton';
import { useToast } from '@shared/ui/toast-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { ConfirmButton } from '../operations/people';
import { type Column, Failed, Heading, Loading, SuperAdminOnly, Table } from '../operations/ui';
import { hundredths, parseMethod, parseMethods, type ShippingMethod, typedHundredths } from './api';
import { EditDialog } from './EditDialog';

export function ShippingPage() {
  return (
    <SuperAdminOnly title="Shipping">
      <Methods />
    </SuperAdminOnly>
  );
}

const KEY = ['admin', 'shipping-methods'];

function Methods() {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<ShippingMethod | 'new' | null>(null);
  const [stateFilter, setStateFilter] = useState('');
  const moving = useRef(false);
  const list = useQuery({ queryKey: KEY, queryFn: ({ signal }) => apiRequest('/admin/shipping-methods', parseMethods, { signal }) });
  const methods = list.data ?? [];
  const shown = methods.filter((m) => (stateFilter === 'active' ? m.active : stateFilter === 'disabled' ? !m.active : true));

  const move = async (index: number, by: -1 | 1) => {
    if (moving.current || !methods[index + by]) return;
    const ids = methods.map((m) => m.id);
    const [id] = ids.splice(index, 1);
    if (id === undefined) return;
    ids.splice(index + by, 0, id);
    moving.current = true;
    try {
      await client.cancelQueries({ queryKey: KEY });
      client.setQueryData(KEY, await apiRequest('/admin/shipping-methods/order', parseMethods, { method: 'PUT', body: { ids } }));
    } catch (error) {
      toast(errorText(error), 'error');
      await client.invalidateQueries({ queryKey: KEY });
    }
    moving.current = false;
  };

  const columns: readonly Column<ShippingMethod>[] = [
    {
      head: 'Order',
      cell: (m) => {
        const index = methods.indexOf(m);
        return (
          <div className="flex">
            {/* Not disabled at the ends: that would take the focus away. */}
            <IconButton label={`Move ${m.name} up`} aria-disabled={index === 0} onClick={() => void move(index, -1)} className="aria-disabled:opacity-30">
              <ArrowUp aria-hidden />
            </IconButton>
            <IconButton
              label={`Move ${m.name} down`}
              aria-disabled={index === methods.length - 1}
              onClick={() => void move(index, 1)}
              className="aria-disabled:opacity-30"
            >
              <ArrowDown aria-hidden />
            </IconButton>
          </div>
        );
      },
    },
    { head: 'Name', cell: (m) => m.name },
    { head: 'Cost for each piece', right: true, cell: (m) => (m.cost === 0 ? 'Free' : formatMoney(m.cost)) },
    { head: 'Time', cell: (m) => m.time || '–' },
    { head: 'Description', cell: (m) => m.description || '–' },
    { head: 'State', cell: (m) => <Badge tone={m.active ? 'gold' : 'muted'}>{m.active ? 'Active' : 'Disabled'}</Badge> },
    {
      head: 'Change',
      cell: (m) => (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" aria-label={`Edit ${m.name}`} onClick={() => setEditing(m)}>
            Edit
          </Button>
          <ConfirmButton
            label="Delete"
            title="Delete shipping method"
            confirm="Delete"
            done="The shipping method was deleted."
            work={() => apiRequest(`/admin/shipping-methods/${m.id}?revision=${m.revision}`, noContent, { method: 'DELETE' })}
          >
            <p>
              Delete <strong className="wrap-anywhere">{m.name}</strong>? Orders that use it keep its name and cost.
            </p>
          </ConfirmButton>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading>Shipping</Heading>
        <Button onClick={() => setEditing('new')}>Add method</Button>
      </div>
      <p className="mt-2 text-sm text-muted">Customers see the active ones in this order. Delivery By Rapido is set under Service Cities.</p>
      {list.data && list.data.length > 0 && (
        <div className="mt-5 w-full sm:w-52">
          <Select
            label="Status"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            options={[
              { value: '', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'disabled', label: 'Disabled' },
            ]}
          />
        </div>
      )}
      <div className="mt-5">
        {list.data ? (
          list.data.length === 0 ? (
            <EmptyState title="No shipping methods" message="Without one, customers can only order with Delivery By Rapido." />
          ) : shown.length > 0 ? (
            <Table label="Shipping methods" columns={columns} rows={shown} keyOf={(m) => m.id} startIndex={0} />
          ) : (
            <EmptyState title="No shipping methods" message="None match this status filter." />
          )
        ) : list.isError ? (
          <Failed error={list.error} retry={() => void list.refetch()} />
        ) : (
          <Loading what="shipping methods" />
        )}
      </div>
      {editing && <MethodDialog method={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const MAX_COST = 100_000_000;

function MethodDialog({ method, onClose }: { method: ShippingMethod | null; onClose: () => void }) {
  return (
    <EditDialog
      title={method ? 'Edit shipping method' : 'Add shipping method'}
      onClose={onClose}
      start={{
        name: method?.name ?? '', cost: method ? typedHundredths(method.cost) : '', time: method?.time ?? '', description: method?.description ?? '',
        active: method?.active ?? true,
      }}
      check={(f) => ({
        name: f.name.trim() ? undefined : 'Enter a name',
        cost: hundredths(f.cost, MAX_COST) === null ? 'Enter an amount such as 99 or 99.50; 0 is free' : undefined,
      })}
      save={(f) => {
        const body = { ...f, cost: hundredths(f.cost, MAX_COST) };
        return method
          ? apiRequest(`/admin/shipping-methods/${method.id}`, parseMethod, { method: 'PUT', body: { ...body, revision: method.revision } })
          : apiRequest('/admin/shipping-methods', parseMethod, { method: 'POST', body });
      }}
    >
      {({ form, set, problems }) => (
        <>
          <Input label="Name" maxLength={60} value={form.name} error={problems.name} onChange={(e) => set({ name: e.target.value })} />
          <Input label="Cost for each piece, in rupees" inputMode="decimal" maxLength={12} value={form.cost} error={problems.cost} onChange={(e) => set({ cost: e.target.value })} />
          <Input label="Time (optional)" hint="Such as 4 to 6 days" maxLength={60} value={form.time} onChange={(e) => set({ time: e.target.value })} />
          <Input label="Description (optional)" maxLength={200} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          <Checkbox label="Active" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
        </>
      )}
    </EditDialog>
  );
}
