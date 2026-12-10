import { errorText } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MapPin, Package, Truck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  fetchVendorOrder,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  PAYMENT_STATUS_LABELS,
  updateVendorOrderStatus,
} from '../api/portal';
import { useVendorBase, useVendorSession } from '../session';

export function OrderDetailPage() {
  const { number = '' } = useParams();
  const base = useVendorBase();
  const approved = useVendorSession().data?.store?.status === 'approved';
  const toast = useToast();
  const client = useQueryClient();

  const query = useQuery({
    queryKey: ['vendor-order', number],
    queryFn: ({ signal }) => fetchVendorOrder(number, signal),
  });

  const [nextStatus, setNextStatus] = useState<string>('');
  const [tracking, setTracking] = useState<string>('');
  const [syncedVersion, setSyncedVersion] = useState<string>('');

  if (query.data && syncedVersion !== query.data.version) {
    setSyncedVersion(query.data.version);
    setNextStatus(query.data.nextStatuses[0] ?? query.data.status ?? 'new');
    setTracking(query.data.tracking);
  }

  const updateMutation = useMutation({
    mutationFn: () =>
      updateVendorOrderStatus(number, {
        status: (nextStatus || query.data!.status || 'new') as OrderStatus,
        tracking: tracking.trim(),
        version: query.data!.version,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['vendor-order', number] });
      void client.invalidateQueries({ queryKey: ['vendor-orders'] });
      void client.invalidateQueries({ queryKey: ['vendor-dashboard'] });
      void client.invalidateQueries({ queryKey: ['vendor-wallet'] });
      toast('Order updated.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  if (query.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading order" className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        title="Could not load order"
        message={errorText(query.error)}
        actionLabel="Try again"
        onAction={() => void query.refetch()}
      />
    );
  }

  const order = query.data;
  const canUpdate = approved && (order.nextStatuses.length > 0 || tracking.trim() !== order.tracking);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canUpdate || updateMutation.isPending) return;
    updateMutation.mutate();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to={`${base}/orders`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#58152F] hover:underline">
            <ArrowLeft className="size-4" /> Back to orders
          </Link>
          <h2 className="mt-1 font-heading text-2xl font-semibold text-[#181116]">Order {order.number}</h2>
          <p className="text-sm text-[#5C515B]">
            Placed on {new Date(order.placedAt).toLocaleString('en-IN')} &middot; {order.fulfilment.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={order.paymentStatus === 'paid' ? 'gold' : 'muted'}>
            {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'} &middot; {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </Badge>
          <Badge tone="muted">{order.status ? ORDER_STATUS_LABELS[order.status] : 'Pending'}</Badge>
        </div>
      </div>

      {approved && order.nextStatuses.length > 0 && (
        <form onSubmit={onSubmit} className="grid gap-4 rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs md:grid-cols-[1fr_1fr_auto] md:items-end">
          <Select
            label="Update fulfilment status"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value)}
            options={[
              ...(order.status ? [{ value: order.status, label: `${ORDER_STATUS_LABELS[order.status]} (current)` }] : []),
              ...order.nextStatuses.map((s) => ({ value: s, label: ORDER_STATUS_LABELS[s] })),
            ]}
          />
          <Input
            label="Tracking number / carrier note"
            placeholder="e.g. Delhivery AWB123456"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
          />
          <Button type="submit" loading={updateMutation.isPending} disabled={!canUpdate}>
            <Truck aria-hidden className="size-4" /> Save update
          </Button>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
            <Package className="size-4 text-[#58152F]" />
            Your Store Items
          </h3>
          <ul className="mt-4 divide-y divide-[#E8DFD3]">
            {order.lines.map((line) => (
              <li key={line.sku} className="flex items-center gap-3 py-3">
                {line.image ? (
                  <SafeImage src={line.image} alt="" className="size-14 shrink-0 overflow-hidden rounded-xl border border-[#E8DFD3] object-cover" />
                ) : (
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] text-[#58152F]">
                    <Package aria-hidden className="size-6" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[#181116]">{line.name}</p>
                  <p className="text-xs text-[#5C515B]">
                    {[line.sku, line.colour, line.size].filter(Boolean).join(' · ')} &middot; Qty: {line.quantity}
                  </p>
                </div>
                <p className="font-semibold text-[#181116]">{formatMoney(line.lineTotal, order.currency)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between border-t border-[#E8DFD3] pt-3 font-semibold text-[#58152F]">
            <span>Store Subtotal</span>
            <span>{formatMoney(order.vendorTotal, order.currency)}</span>
          </div>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
            <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
              <MapPin className="size-4 text-[#58152F]" />
              Customer &amp; Shipping
            </h3>
            <div className="mt-3 space-y-1 text-sm text-[#181116]">
              <p className="font-semibold">{order.address.recipient || order.contact.name}</p>
              <p className="text-[#5C515B]">{order.address.phone || order.contact.phone}</p>
              {order.contact.email && <p className="text-[#5C515B]">{order.contact.email}</p>}
              <p className="pt-2 whitespace-pre-line">{order.address.address}</p>
              <p>
                {order.address.city}, {order.address.state} &ndash; {order.address.pin}
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
            <h3 className="font-heading text-base font-semibold">Timeline</h3>
            <ol className="mt-3 space-y-2.5 text-sm">
              {order.history.map((h, i) => (
                <li key={i} className="flex items-center justify-between gap-2 border-b border-[#E8DFD3]/60 pb-2 last:border-0">
                  <span className="font-medium text-[#181116]">
                    {h.status ? ORDER_STATUS_LABELS[h.status] : PAYMENT_STATUS_LABELS[h.payment]}
                  </span>
                  <span className="text-xs text-[#5C515B]">{new Date(h.at).toLocaleString('en-IN')}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
