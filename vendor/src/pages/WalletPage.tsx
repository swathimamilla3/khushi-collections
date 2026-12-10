import { errorText } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { Banknote, CheckCircle2, Clock, IndianRupee, Percent, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { fetchVendorWallet, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../api/portal';
import { useVendorBase } from '../session';

const DATE_FORMAT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function WalletPage() {
  const base = useVendorBase();
  const query = useQuery({
    queryKey: ['vendor-wallet'],
    queryFn: ({ signal }) => fetchVendorWallet(signal),
  });

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-7xl space-y-6" aria-busy="true" aria-label="Loading wallet">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        title="Could not load wallet"
        message={errorText(query.error)}
        actionLabel="Try again"
        onAction={() => void query.refetch()}
      />
    );
  }

  const w = query.data;
  const commissionPct = (w.commissionBps / 100).toFixed(1);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#181116]">Wallet &amp; Funds</h2>
          <p className="text-sm text-[#5C515B]">
            Real-time earnings, platform commission ({commissionPct}%), and order-by-order payout breakdown
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E8DFD3] bg-white px-4 py-2 text-xs font-semibold text-[#58152F]">
          <Wallet aria-hidden className="size-4 text-[#D6B44A]" />
          Net Earnings: {formatMoney(w.netEarnings)}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5C515B]">Available Balance</p>
              <p className="mt-2 font-heading text-2xl font-bold text-emerald-700">{formatMoney(w.availableBalance)}</p>
              <p className="mt-1 text-xs text-[#5C515B]">Paid &amp; delivered orders</p>
            </div>
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 aria-hidden className="size-5" />
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5C515B]">Pending Settlement</p>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">{formatMoney(w.pendingBalance)}</p>
              <p className="mt-1 text-xs text-[#5C515B]">In-transit or COD awaiting payment</p>
            </div>
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock aria-hidden className="size-5" />
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5C515B]">Total Gross Sales</p>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">{formatMoney(w.grossSales)}</p>
              <p className="mt-1 text-xs text-[#5C515B]">
                Across {w.orderCount} non-cancelled order{w.orderCount === 1 ? '' : 's'}
              </p>
            </div>
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-[#FAF7F2] text-[#58152F]">
              <IndianRupee aria-hidden className="size-5" />
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5C515B]">Platform Commission</p>
              <p className="mt-2 font-heading text-2xl font-bold text-[#181116]">{formatMoney(w.totalCommission)}</p>
              <p className="mt-1 text-xs text-[#5C515B]">Store rate: {commissionPct}%</p>
            </div>
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-[#FAF7F2] text-[#9E7820]">
              <Percent aria-hidden className="size-5" />
            </span>
          </div>
        </div>
      </div>

      {/* Funds Ledger */}
      <div className="rounded-2xl border border-[#E8DFD3] bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-[#181116]">Funds &amp; Order Ledger</h3>
            <p className="text-xs text-[#5C515B]">
              Orders move to <strong>Available</strong> once payment is confirmed and fulfilment reaches{' '}
              <strong>Delivered</strong>.
            </p>
          </div>
          <Link to={`${base}/orders`} className="text-xs font-semibold text-[#58152F] hover:underline">
            Manage orders →
          </Link>
        </div>

        {w.transactions.length === 0 ? (
          <EmptyState
            icon={<Banknote aria-hidden className="size-6" />}
            title="No funds activity yet"
            message="When customers place orders for your products, gross sales, commission, and net payouts will appear here."
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="space-y-3 lg:hidden">
              {w.transactions.map((t, index) => (
                <div key={t.number} className="space-y-2 rounded-xl border border-[#E8DFD3] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#5C515B]">
                      #{index + 1} · {t.number}
                    </span>
                    <Badge tone={t.settlementStatus === 'settled' ? 'gold' : 'muted'}>
                      {t.settlementStatus === 'settled' ? 'Available' : 'Pending'}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-[#181116]">{t.customerName}</p>
                  <p className="text-xs text-[#5C515B]">
                    {DATE_FORMAT.format(new Date(t.placedAt))} · {t.paymentMethod === 'cod' ? 'COD' : 'Online'} (
                    {PAYMENT_STATUS_LABELS[t.paymentStatus]}) · {t.status ? ORDER_STATUS_LABELS[t.status] : 'New'}
                  </p>
                  <div className="grid grid-cols-3 gap-2 border-t border-[#E8DFD3]/70 pt-2 text-xs">
                    <div>
                      <p className="text-[#5C515B]">Gross</p>
                      <p className="font-semibold text-[#181116]">{formatMoney(t.grossAmount)}</p>
                    </div>
                    <div>
                      <p className="text-[#5C515B]">Fee ({commissionPct}%)</p>
                      <p className="font-semibold text-[#181116]">−{formatMoney(t.commissionAmount)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[#5C515B]">Net Payout</p>
                      <p className="font-bold text-[#58152F]">{formatMoney(t.netPayout)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[#E8DFD3] bg-[#FAF7F2]/70 text-xs uppercase tracking-wider text-[#5C515B]">
                  <tr>
                    <th className="px-3 py-3">S.No</th>
                    <th className="px-3 py-3">Order ID</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Payment</th>
                    <th className="px-3 py-3">Fulfilment</th>
                    <th className="px-3 py-3 text-right">Gross</th>
                    <th className="px-3 py-3 text-right">Commission</th>
                    <th className="px-3 py-3 text-right">Net Payout</th>
                    <th className="px-3 py-3 text-right">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DFD3]">
                  {w.transactions.map((t, index) => (
                    <tr key={t.number} className="hover:bg-[#FAF7F2]/50">
                      <td className="px-3 py-3 text-[#5C515B] tabular-nums">{index + 1}</td>
                      <td className="px-3 py-3 font-semibold text-[#58152F]">{t.number}</td>
                      <td className="px-3 py-3 text-xs text-[#5C515B] whitespace-nowrap">
                        {DATE_FORMAT.format(new Date(t.placedAt))}
                      </td>
                      <td className="px-3 py-3 text-[#181116]">{t.customerName}</td>
                      <td className="px-3 py-3">
                        <Badge tone={t.paymentStatus === 'paid' ? 'gold' : 'muted'}>
                          {t.paymentMethod === 'cod' ? 'COD · ' : ''}
                          {PAYMENT_STATUS_LABELS[t.paymentStatus]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={t.status === 'delivered' ? 'gold' : 'muted'}>
                          {t.status ? ORDER_STATUS_LABELS[t.status] : 'New'}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatMoney(t.grossAmount)}</td>
                      <td className="px-3 py-3 text-right text-[#5C515B] tabular-nums">
                        −{formatMoney(t.commissionAmount)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-[#181116] tabular-nums">
                        {formatMoney(t.netPayout)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Badge tone={t.settlementStatus === 'settled' ? 'gold' : 'muted'}>
                          {t.settlementStatus === 'settled' ? 'Available' : 'Pending'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
