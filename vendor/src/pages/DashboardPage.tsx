import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { ErrorState } from '@shared/ui/ErrorState';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  Package,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  type DateRange,
  fetchVendorDashboard,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../api/portal';
import type { Store } from '../api/store';
import { RevenueChart } from '../components/RevenueChart';
import { useVendorBase, useVendorSession } from '../session';

const RANGES: { value: DateRange; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

function StatusBanner({ store }: { store: Store }) {
  if (store.status === 'approved') {
    return null;
  }
  if (store.status === 'suspended') {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-4 text-danger">
        <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="font-semibold">Your store is suspended</p>
          <p className="text-sm">{store.statusNote || 'Please contact the admin team to restore your store.'}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
      <Clock aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="font-semibold">Store verification in progress</p>
        <p className="text-sm">
          An admin is reviewing your store. Complete your Store Profile meanwhile; product uploads unlock once approved.
        </p>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const base = useVendorBase();
  const store = useVendorSession().data?.store;
  const [range, setRange] = useState<DateRange>('30d');

  const query = useQuery({
    queryKey: ['vendor-dashboard', range],
    queryFn: ({ signal }) => fetchVendorDashboard(range, signal),
  });

  if (!store) return null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <StatusBanner store={store} />

      {/* Date Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#181116]">Sales &amp; Store Overview</h2>
          <p className="text-sm text-[#5C515B]">Live performance metrics for {store.name}</p>
        </div>
        <div role="group" aria-label="Date range" className="inline-flex flex-wrap rounded-full border border-[#E8DFD3] bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRange(r.value)}
              className={cx(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                range === r.value ? 'bg-[#58152F] text-white shadow-xs' : 'text-[#5C515B] hover:text-[#181116]',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {query.isPending ? (
        <div aria-busy="true" aria-label="Loading dashboard" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-28 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load dashboard metrics"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : (
        <>
          {/* 4 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Revenue"
              value={formatMoney(query.data.kpis.totalRevenue)}
              sub={RANGES.find((r) => r.value === range)?.label ?? ''}
              icon={<IndianRupee className="size-5 text-[#58152F]" />}
              accent="border-[#D6B44A]/50"
            />
            <KpiCard
              label="Total Orders"
              value={String(query.data.kpis.totalOrders)}
              sub="Non-cancelled orders"
              icon={<ShoppingBag className="size-5 text-[#58152F]" />}
            />
            <KpiCard
              label="Active Products"
              value={String(query.data.kpis.activeProducts)}
              sub={`${query.data.kpis.totalProducts} total · ${query.data.kpis.draftProducts} draft`}
              icon={<Package className="size-5 text-[#58152F]" />}
            />
            <KpiCard
              label="Pending Orders"
              value={String(query.data.kpis.pendingOrders)}
              sub="Awaiting packing or delivery"
              icon={<Clock className="size-5 text-[#9A7220]" />}
            />
          </div>

          {/* Chart + Inventory Alerts */}
          <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-base font-semibold text-[#181116]">
                    <TrendingUp className="size-4 text-[#58152F]" />
                    Revenue Performance
                  </h3>
                  <p className="text-xs text-[#5C515B]">Daily revenue from your store items</p>
                </div>
                <Link to={`${base}/analytics`} className="text-xs font-semibold text-[#58152F] hover:underline">
                  Full analytics &rarr;
                </Link>
              </div>
              <RevenueChart series={query.data.series} />
            </section>

            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-heading text-base font-semibold text-[#181116]">
                    <AlertTriangle className="size-4 text-amber-600" />
                    Inventory Alerts
                  </h3>
                  <p className="text-xs text-[#5C515B]">
                    {query.data.kpis.outOfStockCount} out of stock &middot; {query.data.kpis.lowStockCount} low stock
                  </p>
                </div>
                <Link to={`${base}/products`} className="text-xs font-semibold text-[#58152F] hover:underline">
                  Manage &rarr;
                </Link>
              </div>
              {query.data.inventoryAlerts.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-[#E8DFD3] bg-[#FAF7F2]/60 p-4 text-center">
                  <CheckCircle2 className="mb-2 size-7 text-emerald-700" />
                  <p className="text-sm font-semibold text-[#181116]">Inventory levels look healthy</p>
                  <p className="mt-1 text-xs text-[#5C515B]">No variants are low or out of stock.</p>
                </div>
              ) : (
                <ul className="max-h-60 divide-y divide-[#E8DFD3] overflow-y-auto pr-1 text-sm">
                  {query.data.inventoryAlerts.map((alert) => (
                    <li key={alert.sku} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <Link
                          to={`${base}/products/${alert.productId}`}
                          className="block truncate font-medium text-[#181116] hover:text-[#58152F] hover:underline"
                        >
                          {alert.productName}
                        </Link>
                        <p className="truncate text-xs text-[#5C515B]">
                          {[alert.sku, alert.colour, alert.size].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Badge tone={alert.stock === 0 ? 'dark' : 'gold'}>
                        {alert.stock === 0 ? 'Out of stock' : `${alert.stock} left`}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Recent Orders + Top Selling Products */}
          <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h3 className="font-heading text-base font-semibold text-[#181116]">Recent Orders</h3>
                <Link to={`${base}/orders`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#58152F] hover:underline">
                  View all <ArrowRight className="size-3.5" />
                </Link>
              </div>
              {query.data.recentOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E8DFD3] bg-[#FAF7F2]/60 py-10 text-center">
                  <ShoppingBag className="mx-auto mb-2 size-7 text-[#9A7220]/70" />
                  <p className="text-sm font-semibold text-[#181116]">No orders yet</p>
                  <p className="mt-1 text-xs text-[#5C515B]">Orders containing your products will appear here.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#E8DFD3] text-xs font-semibold text-[#5C515B] uppercase">
                      <tr>
                        <th className="py-2 pr-3">Order</th>
                        <th className="py-2 pr-3">Customer</th>
                        <th className="py-2 pr-3 text-right">Amount</th>
                        <th className="py-2 pr-3">Payment</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8DFD3]">
                      {query.data.recentOrders.map((o) => (
                        <tr key={o.number} className="hover:bg-[#FAF7F2]/60">
                          <td className="py-2.5 pr-3 font-medium whitespace-nowrap">
                            <Link to={`${base}/orders/${o.number}`} className="text-[#58152F] hover:underline">
                              {o.number}
                            </Link>
                          </td>
                          <td className="max-w-36 truncate py-2.5 pr-3 text-[#181116]">{o.customerName}</td>
                          <td className="py-2.5 pr-3 text-right font-medium whitespace-nowrap">
                            {formatMoney(o.vendorTotal, o.currency)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <Badge tone={o.paymentStatus === 'paid' ? 'gold' : 'muted'}>
                              {o.paymentMethod === 'cod' ? 'COD' : PAYMENT_STATUS_LABELS[o.paymentStatus]}
                            </Badge>
                          </td>
                          <td className="py-2.5 whitespace-nowrap">
                            <Badge tone="muted">
                              {o.status ? ORDER_STATUS_LABELS[o.status] : 'Pending'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h3 className="font-heading text-base font-semibold text-[#181116]">Top-Selling Products</h3>
                <Link to={`${base}/products`} className="text-xs font-semibold text-[#58152F] hover:underline">
                  Catalogue &rarr;
                </Link>
              </div>
              {query.data.topProducts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E8DFD3] bg-[#FAF7F2]/60 py-10 text-center">
                  <Package className="mx-auto mb-2 size-7 text-[#9A7220]/70" />
                  <p className="text-sm font-semibold text-[#181116]">No product sales yet</p>
                  <p className="mt-1 text-xs text-[#5C515B]">Top performers will rank here as orders arrive.</p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E8DFD3] text-sm">
                  {query.data.topProducts.map((item) => (
                    <li key={item.productId} className="flex items-center gap-3 py-2.5">
                      {item.image ? (
                        <SafeImage
                          src={item.image}
                          alt=""
                          className="size-11 shrink-0 overflow-hidden rounded-xl border border-[#E8DFD3] object-cover"
                        />
                      ) : (
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DFD3] bg-[#FAF7F2] text-[#58152F]">
                          <Package aria-hidden className="size-5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`${base}/products/${item.productId}`}
                          className="block truncate font-medium text-[#181116] hover:text-[#58152F] hover:underline"
                        >
                          {item.name}
                        </Link>
                        <p className="text-xs text-[#5C515B]">
                          {item.unitsSold} {item.unitsSold === 1 ? 'unit' : 'units'} sold
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold whitespace-nowrap text-[#58152F]">
                        {formatMoney(item.revenue)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className={cx('rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs transition hover:shadow-md', accent)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#5C515B] uppercase">{label}</p>
          <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">{value}</p>
          {sub && <p className="mt-1 text-xs text-[#5C515B]">{sub}</p>}
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#D6B44A]/35 bg-[#FAF7F2]">
          {icon}
        </span>
      </div>
    </div>
  );
}
