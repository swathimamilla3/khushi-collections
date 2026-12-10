import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { ErrorState } from '@shared/ui/ErrorState';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, IndianRupee, Package, ShoppingBag, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { type DateRange, fetchVendorDashboard, ORDER_STATUS_LABELS } from '../api/portal';
import { RevenueChart } from '../components/RevenueChart';
import { useVendorBase } from '../session';

const RANGES: { value: DateRange; label: string }[] = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: 'all', label: 'All Time' },
];

export function AnalyticsPage() {
  const base = useVendorBase();
  const [range, setRange] = useState<DateRange>('30d');

  const query = useQuery({
    queryKey: ['vendor-dashboard', range],
    queryFn: ({ signal }) => fetchVendorDashboard(range, signal),
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#181116]">Store Analytics</h2>
          <p className="text-sm text-[#5C515B]">Revenue, order distribution, and top-performing catalogue items</p>
        </div>
        <div role="group" aria-label="Analytics range" className="inline-flex rounded-full border border-[#E8DFD3] bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRange(r.value)}
              className={cx(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                range === r.value ? 'bg-[#58152F] text-white' : 'text-[#5C515B] hover:text-[#181116]',
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {query.isPending ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load analytics"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5C515B] uppercase">
                <span>Period Revenue</span>
                <IndianRupee className="size-4 text-[#58152F]" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">
                {formatMoney(query.data.kpis.totalRevenue)}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5C515B] uppercase">
                <span>Completed &amp; Active Orders</span>
                <ShoppingBag className="size-4 text-[#58152F]" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">{query.data.kpis.totalOrders}</p>
            </div>
            <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5C515B] uppercase">
                <span>Average Order Value</span>
                <TrendingUp className="size-4 text-[#9A7220]" />
              </div>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">
                {query.data.kpis.totalOrders > 0
                  ? formatMoney(Math.round(query.data.kpis.totalRevenue / query.data.kpis.totalOrders))
                  : formatMoney(0)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
            <h3 className="mb-4 flex items-center gap-2 font-heading text-base font-semibold">
              <BarChart3 className="size-4 text-[#58152F]" />
              Revenue Trend
            </h3>
            <RevenueChart series={query.data.series} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <h3 className="mb-4 font-heading text-base font-semibold">Orders by Status</h3>
              {query.data.orderBreakdown.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#5C515B]">No orders recorded in this period.</p>
              ) : (
                <div className="space-y-3">
                  {query.data.orderBreakdown.map((item) => {
                    const total = query.data.orderBreakdown.reduce((s, x) => s + x.count, 0) || 1;
                    const pct = Math.round((item.count / total) * 100);
                    return (
                      <div key={item.status} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="font-medium text-[#181116]">{ORDER_STATUS_LABELS[item.status]}</span>
                          <span className="text-[#5C515B]">{item.count} ({pct}%)</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#FAF7F2]">
                          <div style={{ width: `${pct}%` }} className="h-full rounded-full bg-[#58152F]" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
              <h3 className="mb-4 font-heading text-base font-semibold">Top Products by Revenue</h3>
              {query.data.topProducts.length === 0 ? (
                <div className="py-8 text-center">
                  <Package className="mx-auto mb-2 size-7 text-[#9A7220]/70" />
                  <p className="text-sm text-[#5C515B]">No product sales in this period.</p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E8DFD3] text-sm">
                  {query.data.topProducts.map((p) => (
                    <li key={p.productId} className="flex items-center gap-3 py-2.5">
                      {p.image ? (
                        <SafeImage src={p.image} alt="" className="size-10 shrink-0 overflow-hidden rounded-lg border border-[#E8DFD3] object-cover" />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#E8DFD3] bg-[#FAF7F2] text-[#58152F]">
                          <Package aria-hidden className="size-4" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <Link to={`${base}/products/${p.productId}`} className="block truncate font-medium hover:underline">
                          {p.name}
                        </Link>
                        <p className="text-xs text-[#5C515B]">{p.unitsSold} units sold</p>
                      </div>
                      <span className="font-semibold text-[#58152F]">{formatMoney(p.revenue)}</span>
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
