import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, MapPin, Package, Search, ShoppingBag, Truck } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  fetchVendorOrder,
  fetchVendorOrders,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  PAYMENT_STATUS_LABELS,
  updateVendorOrderStatus,
} from '../api/portal';
import { useVendorBase, useVendorSession } from '../session';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'new', label: 'New Order' },
  { value: 'packed', label: 'Accepted' },
  { value: 'shipped', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PAYMENT_OPTIONS = [
  { value: '', label: 'All payments' },
  ...Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const VENDOR_MANAGE_STATUSES: { value: OrderStatus; label: string }[] = [
  { value: 'packed', label: 'Accepted' },
  { value: 'shipped', label: 'Dispatched' },
  { value: 'delivered', label: 'Delivered' },
];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function OrdersPage() {
  const base = useVendorBase();
  const [params, setParams] = useSearchParams();
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);

  const search = params.get('search') ?? '';
  const status = params.get('status') ?? '';
  const paymentStatus = params.get('paymentStatus') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [synced, setSynced] = useState(search);
  if (synced !== search) {
    setSynced(search);
    setDraftSearch(search);
  }

  const queryParams = useMemo(
    () => ({
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      page,
    }),
    [search, status, paymentStatus, page],
  );

  const query = useQuery({
    queryKey: ['vendor-orders', queryParams],
    queryFn: ({ signal }) => fetchVendorOrders(queryParams, signal),
  });

  const updateParam = (updates: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in updates)) next.delete('page');
    setParams(next);
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    updateParam({ search: draftSearch.trim() });
  };

  const hrefForPage = (target: number) => {
    const next = new URLSearchParams(params);
    if (target <= 1) next.delete('page');
    else next.set('page', String(target));
    const qs = next.toString();
    return qs ? `${base}/orders?${qs}` : `${base}/orders`;
  };

  const hasFilters = Boolean(search || status || paymentStatus);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="font-heading text-xl font-semibold text-[#181116]">Orders</h2>
        <p className="text-sm text-[#5C515B]">Track and manage customer orders containing your products</p>
      </div>

      <form
        onSubmit={onSearch}
        className="grid gap-3 rounded-2xl border border-[#E8DFD3] bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto]"
      >
        <Input
          label="Search orders"
          placeholder="Order #, customer name, or product…"
          value={draftSearch}
          onChange={(e) => setDraftSearch(e.target.value)}
        />
        <Select
          label="Fulfilment status"
          value={status}
          onChange={(e) => updateParam({ status: e.target.value })}
          options={STATUS_OPTIONS}
        />
        <Select
          label="Payment status"
          value={paymentStatus}
          onChange={(e) => updateParam({ paymentStatus: e.target.value })}
          options={PAYMENT_OPTIONS}
        />
        <div className="flex items-end gap-2">
          <Button type="submit" className="min-h-11">
            <Search aria-hidden className="size-4" /> Search
          </Button>
          {hasFilters && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDraftSearch('');
                setParams(new URLSearchParams());
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </form>

      {query.isPending ? (
        <div aria-busy="true" aria-label="Loading orders" className="space-y-3 rounded-2xl border border-[#E8DFD3] bg-white p-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load orders"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <div className="rounded-2xl border border-[#E8DFD3] bg-white p-6">
          <EmptyState
            icon={<ShoppingBag aria-hidden className="size-6" />}
            title={hasFilters ? 'No matching orders' : 'No orders yet'}
            message={
              hasFilters
                ? 'Try adjusting your search or filter criteria.'
                : 'Customer orders containing your products will appear here.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={() => setParams(new URLSearchParams())}>
                  Reset filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 lg:hidden">
            {query.data.items.map((o, idx) => {
              const sno = (query.data.page - 1) * query.data.pageSize + idx + 1;
              return (
                <article key={o.number} className="space-y-3 rounded-2xl border border-[#E8DFD3] bg-white p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#5C515B]">#{sno}</p>
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(o.number)}
                        className="font-heading text-base font-semibold text-[#58152F] underline"
                      >
                        {o.number}
                      </button>
                      <p className="text-xs text-[#5C515B]">{fmtDate(o.placedAt)}</p>
                    </div>
                    <p className="font-semibold text-[#181116]">{formatMoney(o.vendorTotal, o.currency)}</p>
                  </div>
                  <div className="text-sm">
                    <p className="font-medium text-[#181116]">{o.customerName}</p>
                    <p className="text-xs text-[#5C515B]">
                      {[o.city, o.state].filter(Boolean).join(', ')} &middot; {o.vendorQuantity}{' '}
                      {o.vendorQuantity === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8DFD3] pt-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={o.paymentStatus === 'paid' ? 'gold' : 'muted'}>
                        {o.paymentMethod === 'cod' ? 'COD' : PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      </Badge>
                      <Badge tone="muted">{o.status ? ORDER_STATUS_LABELS[o.status] : 'Pending'}</Badge>
                    </div>
                    <Button variant="secondary" onClick={() => setSelectedOrder(o.number)} className="min-h-8 px-3 py-1 text-xs">
                      <Eye aria-hidden className="size-3.5" /> View
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E8DFD3] bg-white shadow-xs lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E8DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#5C515B] uppercase">
                <tr>
                  <th className="px-3 py-3 whitespace-nowrap">S.No</th>
                  <th className="px-3 py-3 whitespace-nowrap">Order ID</th>
                  <th className="px-3 py-3 whitespace-nowrap">Date</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Products</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Amount</th>
                  <th className="px-3 py-3 whitespace-nowrap">Payment</th>
                  <th className="px-3 py-3 whitespace-nowrap">Status</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFD3]">
                {query.data.items.map((o, idx) => {
                  const sno = (query.data.page - 1) * query.data.pageSize + idx + 1;
                  return (
                    <tr key={o.number} className="hover:bg-[#FAF7F2]/60">
                      <td className="px-3 py-3 font-medium whitespace-nowrap text-[#5C515B]">{sno}</td>
                      <td className="px-3 py-3 font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(o.number)}
                          className="text-[#58152F] hover:underline"
                        >
                          {o.number}
                        </button>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#5C515B]">{fmtDate(o.placedAt)}</td>
                      <td className="max-w-44 px-3 py-3">
                        <p className="truncate font-medium text-[#181116]">{o.customerName}</p>
                        <p className="truncate text-xs text-[#5C515B]">{[o.city, o.state].filter(Boolean).join(', ')}</p>
                      </td>
                      <td className="max-w-56 px-3 py-3">
                        <p className="truncate text-[#181116]">
                          {o.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}
                        </p>
                        <p className="text-xs text-[#5C515B]">
                          {o.vendorQuantity} total {o.vendorQuantity === 1 ? 'unit' : 'units'}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">
                        {formatMoney(o.vendorTotal, o.currency)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge tone={o.paymentStatus === 'paid' ? 'gold' : 'muted'}>
                          {o.paymentMethod === 'cod' ? 'COD' : PAYMENT_STATUS_LABELS[o.paymentStatus]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge tone="muted">{o.status ? ORDER_STATUS_LABELS[o.status] : 'Pending'}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(o.number)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#58152F]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#58152F] transition hover:bg-[#58152F] hover:text-white"
                        >
                          <Eye aria-hidden className="size-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3">
            <Pagination page={query.data.page} pageCount={query.data.pageCount} hrefFor={hrefForPage} />
            <PageSummary page={query.data.page} pageCount={query.data.pageCount} shown={query.data.items.length} total={query.data.total} unit="orders" />
          </div>
        </>
      )}

      <OrderViewModal orderNumber={selectedOrder} onClose={() => setSelectedOrder(null)} />
    </div>
  );
}

function OrderViewModal({ orderNumber, onClose }: { orderNumber: string | null; onClose: () => void }) {
  const approved = useVendorSession().data?.store?.status === 'approved';
  const toast = useToast();
  const client = useQueryClient();

  const query = useQuery({
    queryKey: ['vendor-order', orderNumber],
    enabled: Boolean(orderNumber),
    queryFn: ({ signal }) => fetchVendorOrder(orderNumber!, signal),
  });

  const [chosenStatus, setChosenStatus] = useState<OrderStatus | ''>('');
  const [tracking, setTracking] = useState('');
  const [syncedKey, setSyncedKey] = useState('');

  if (query.data && syncedKey !== `${orderNumber}:${query.data.version}`) {
    setSyncedKey(`${orderNumber}:${query.data.version}`);
    setChosenStatus(query.data.nextStatuses[0] ?? '');
    setTracking(query.data.tracking);
  }

  const updateMutation = useMutation({
    mutationFn: (targetStatus: OrderStatus) =>
      updateVendorOrderStatus(orderNumber!, {
        status: targetStatus,
        tracking: tracking.trim(),
        version: query.data!.version,
      }),
    onSuccess: (updated) => {
      void client.invalidateQueries({ queryKey: ['vendor-order', orderNumber] });
      void client.invalidateQueries({ queryKey: ['vendor-orders'] });
      void client.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      void client.invalidateQueries({ queryKey: ['vendor-wallet'] });
      toast(`Order marked as ${ORDER_STATUS_LABELS[updated.status ?? 'new']}.`, 'success');
      if (updated.nextStatuses.length === 0) onClose();
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const order = query.data;

  return (
    <Modal wide open={Boolean(orderNumber)} onClose={onClose} title={orderNumber ? `Order ${orderNumber}` : 'Order details'}>
      {query.isPending ? (
        <div aria-busy="true" className="space-y-3 py-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : query.isError || !order ? (
        <ErrorState
          title="Could not load order details"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : (
        <div className="space-y-5 text-sm">
          {/* Header summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E8DFD3] bg-[#FAF7F2] px-4 py-3">
            <div>
              <p className="text-xs text-[#5C515B]">Placed on {new Date(order.placedAt).toLocaleString('en-IN')}</p>
              <p className="font-medium text-[#181116]">{order.fulfilment.name}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone={order.paymentStatus === 'paid' ? 'gold' : 'muted'}>
                {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'} &middot; {PAYMENT_STATUS_LABELS[order.paymentStatus]}
              </Badge>
              <Badge tone="muted">{order.status ? ORDER_STATUS_LABELS[order.status] : 'Pending'}</Badge>
            </div>
          </div>

          {/* Customer Details + Product Commission Breakdown */}
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-4">
              <h3 className="flex items-center gap-2 font-heading text-sm font-semibold text-[#58152F] uppercase">
                <MapPin aria-hidden className="size-4" /> Customer Details
              </h3>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div>
                  <dt className="text-xs text-[#5C515B]">Name</dt>
                  <dd className="font-semibold text-[#181116]">{order.address.recipient || order.contact.name || '–'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5C515B]">Phone</dt>
                  <dd className="text-[#181116]">{order.address.phone || order.contact.phone || '–'}</dd>
                </div>
                {order.contact.email && (
                  <div>
                    <dt className="text-xs text-[#5C515B]">Email</dt>
                    <dd className="text-[#181116] wrap-anywhere">{order.contact.email}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-[#5C515B]">Delivery Address</dt>
                  <dd className="whitespace-pre-line text-[#181116]">
                    {order.address.address}
                    {'\n'}
                    {[order.address.city, order.address.state, order.address.pin].filter(Boolean).join(', ')}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-4">
              <h3 className="flex items-center gap-2 font-heading text-sm font-semibold text-[#58152F] uppercase">
                <Package aria-hidden className="size-4" /> Price &amp; Store Commission
              </h3>
              <dl className="mt-3 space-y-2 border-b border-[#E8DFD3] pb-3">
                <div className="flex justify-between">
                  <dt className="text-[#5C515B]">Total Product Price</dt>
                  <dd className="font-semibold text-[#181116]">{formatMoney(order.vendorTotal, order.currency)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C515B]">
                    Store Commission ({(order.commissionBps / 100).toFixed(1)}%)
                  </dt>
                  <dd className="font-semibold text-danger">-{formatMoney(order.commissionAmount, order.currency)}</dd>
                </div>
              </dl>
              <div className="mt-3 flex justify-between text-base font-bold text-[#58152F]">
                <span>Net Store Payout</span>
                <span>{formatMoney(order.netPayout, order.currency)}</span>
              </div>
            </section>
          </div>

          {/* Product Items */}
          <section className="rounded-2xl border border-[#E8DFD3] bg-white p-4">
            <h3 className="font-heading text-sm font-semibold text-[#58152F] uppercase">Products in Order</h3>
            <ul className="mt-2 divide-y divide-[#E8DFD3]">
              {order.lines.map((line) => (
                <li key={line.sku} className="flex items-center gap-3 py-2.5">
                  {line.image ? (
                    <SafeImage src={line.image} alt="" className="size-12 shrink-0 overflow-hidden rounded-xl border border-[#E8DFD3] object-cover" />
                  ) : (
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] text-[#58152F]">
                      <Package aria-hidden className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#181116]">{line.name}</p>
                    <p className="text-xs text-[#5C515B]">
                      {[line.sku, line.colour, line.size].filter(Boolean).join(' · ')} &middot; Qty: {line.quantity}
                    </p>
                  </div>
                  <span className="font-semibold whitespace-nowrap text-[#181116]">
                    {formatMoney(line.lineTotal, order.currency)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Manage Status: Accepted, Dispatched, Delivered */}
          {approved && (
            <section className="rounded-2xl border border-[#D6B44A]/50 bg-[#FAF7F2] p-4">
              <h3 className="flex items-center gap-2 font-heading text-sm font-semibold text-[#58152F] uppercase">
                <Truck aria-hidden className="size-4" /> Manage Order Status
              </h3>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {VENDOR_MANAGE_STATUSES.map((step) => {
                  const isCurrent = order.status === step.value;
                  const canMoveTo = order.nextStatuses.includes(step.value);
                  const isDone =
                    (order.status === 'shipped' && step.value === 'packed') ||
                    (order.status === 'delivered' && (step.value === 'packed' || step.value === 'shipped'));
                  return (
                    <button
                      key={step.value}
                      type="button"
                      disabled={!canMoveTo || updateMutation.isPending}
                      onClick={() => setChosenStatus(step.value)}
                      className={cx(
                        'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition',
                        chosenStatus === step.value && canMoveTo
                          ? 'border-[#58152F] bg-[#58152F] text-white shadow-xs'
                          : isCurrent || isDone
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : canMoveTo
                              ? 'border-[#E8DFD3] bg-white text-[#181116] hover:border-[#58152F]'
                              : 'cursor-not-allowed border-[#E8DFD3] bg-white/50 text-[#5C515B]/60',
                      )}
                    >
                      {(isCurrent || isDone) && <CheckCircle2 aria-hidden className="size-3.5" />}
                      {step.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <Input
                    label="Tracking number (optional)"
                    placeholder="e.g. Delhivery AWB123456"
                    value={tracking}
                    onChange={(e) => setTracking(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  loading={updateMutation.isPending}
                  disabled={!chosenStatus || !order.nextStatuses.includes(chosenStatus)}
                  onClick={() => chosenStatus && updateMutation.mutate(chosenStatus)}
                >
                  Update Status
                </Button>
              </div>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
