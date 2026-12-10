import { formatMoney } from '@shared/money';
import { BarChart3 } from 'lucide-react';

interface Point {
  date: string;
  revenue: number;
  orders: number;
}

export function RevenueChart({ series }: { series: readonly Point[] }) {
  if (series.length === 0) {
    return (
      <div className="flex h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-[#E8DFD3] bg-[#FAF7F2]/60 p-6 text-center">
        <BarChart3 aria-hidden className="mb-2 size-8 text-[#9A7220]/70" />
        <p className="text-sm font-semibold text-[#181116]">No sales data in this period</p>
        <p className="mt-1 text-xs text-[#5C515B]">Revenue and order trends will appear here once customers place orders.</p>
      </div>
    );
  }

  const maxRev = Math.max(...series.map((p) => p.revenue), 100);
  const visible = series.slice(-14);

  return (
    <div className="space-y-3">
      <div className="flex h-56 items-end gap-2 rounded-2xl border border-[#E8DFD3]/70 bg-[#FAF7F2]/50 px-4 pt-6 pb-3">
        {visible.map((point) => {
          const pct = Math.max(8, Math.round((point.revenue / maxRev) * 100));
          const label = point.date.slice(5);
          return (
            <div key={point.date} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <div className="pointer-events-none absolute -top-2 z-10 hidden whitespace-nowrap rounded-lg bg-[#181116] px-2 py-1 text-[10px] font-medium text-white shadow-md group-hover:block">
                {point.date}: {formatMoney(point.revenue)} ({point.orders} {point.orders === 1 ? 'order' : 'orders'})
              </div>
              <div className="flex w-full flex-1 items-end justify-center">
                <div
                  style={{ height: `${pct}%` }}
                  className="w-full max-w-8 rounded-t-lg bg-gradient-to-t from-[#58152F] to-[#8C264C] transition-all duration-300 group-hover:from-[#D6B44A] group-hover:to-[#B89328]"
                />
              </div>
              <span className="text-[10px] font-medium text-[#5C515B]">{label}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-[#5C515B]">
        <span>Showing {visible.length} active {visible.length === 1 ? 'day' : 'days'}</span>
        <span>Peak day: {formatMoney(maxRev)}</span>
      </div>
    </div>
  );
}
