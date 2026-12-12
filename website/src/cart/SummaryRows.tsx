import { formatMoney } from '@shared/money';
import type { CartSummary } from '../api/cart';

interface Props {
  summary: CartSummary;
  coupon: string | null;
  currency?: string;
}

export function SummaryRows({ summary, coupon, currency }: Props) {
  const money = (amount: number) => formatMoney(amount, currency);
  const rows: [string, string][] = [['MRP total', money(summary.mrpTotal)]];
  if (summary.savings > 0) rows.push(['Savings', `−${money(summary.savings)}`]);
  if (summary.addOnTotal > 0) rows.push(['Add-ons', money(summary.addOnTotal)]);
  rows.push(['Subtotal', money(summary.subtotal)]);
  for (const line of summary.discountLines) {
    const label = line.key === 'coupon' && coupon ? `Coupon ${coupon}` : line.label;
    rows.push([label, `−${money(line.amount)}`]);
  }
  if (summary.discountLines.length === 0 && summary.discount > 0) {
    rows.push([`Coupon ${coupon ?? ''}`.trim(), `−${money(summary.discount)}`]);
  }
  if (summary.tax) rows.push([`${summary.tax.label} (${summary.tax.rate / 100}%)`, money(summary.tax.amount)]);
  rows.push(['Shipping', summary.shipping === null ? 'Calculated at checkout' : money(summary.shipping)]);
  if (summary.walletApplied > 0) rows.push(['Khushi Wallet', `−${money(summary.walletApplied)}`]);
  return (
    <dl className="mt-4 space-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="min-w-0 wrap-anywhere">{label}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t border-line pt-3 text-lg font-semibold">
        <dt>{summary.shipping === null ? 'Total before shipping' : 'Total'}</dt>
        <dd role="status" className="text-right">
          {money(summary.total)}
        </dd>
      </div>
    </dl>
  );
}
