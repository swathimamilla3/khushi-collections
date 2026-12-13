import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Info, Tag, Ticket, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CartSummary, DiscountLine } from '../api/cart';

interface Props {
  summary: CartSummary;
  coupon: string | null;
  currency?: string;
}

export function SummaryRows({ summary, coupon, currency }: Props) {
  const money = (amount: number) => formatMoney(amount, currency);
  const pending = summary.shipping === null;
  const lines: DiscountLine[] =
    summary.discountLines.length > 0
      ? summary.discountLines
      : summary.discount > 0
        ? [{ key: 'coupon', label: 'Coupon', amount: summary.discount }]
        : [];
  return (
    <dl className="space-y-2.5 text-[15px]">
      <Row label="MRP Total" value={money(summary.mrpTotal)} />
      {summary.savings > 0 && (
        <Row
          label={<span className="font-semibold text-emerald-700">Total Discounts</span>}
          value={<span className="font-semibold text-emerald-700">−{money(summary.savings)}</span>}
        />
      )}
      {summary.addOnTotal > 0 && <Row label="Add-ons" value={money(summary.addOnTotal)} />}
      <Row label="Subtotal" value={<span className="font-medium">{money(summary.subtotal)}</span>} />

      {lines.map((line) => (
        <DiscountPill key={line.key} line={line} coupon={coupon} value={money(line.amount)} />
      ))}

      {summary.tax && (
        <Row
          label={
            <span className="inline-flex items-center gap-1">
              {summary.tax.label} ({summary.tax.rate / 100}%)
              <Info aria-hidden className="size-3.5 text-muted" />
            </span>
          }
          value={money(summary.tax.amount)}
        />
      )}
      <Row
        label="Shipping"
        value={
          summary.shipping === null ? (
            <span className="text-muted">Calculated at checkout</span>
          ) : summary.shipping === 0 ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold tracking-wide text-emerald-700">FREE</span>
          ) : (
            money(summary.shipping)
          )
        }
      />
      {summary.walletApplied > 0 && (
        <Row
          label={
            <span className="inline-flex items-center gap-1.5">
              <Wallet aria-hidden className="size-4" /> Khushi Wallet
            </span>
          }
          value={<span className="font-medium">−{money(summary.walletApplied)}</span>}
        />
      )}

      <div className="mt-3 flex items-center justify-between gap-4 rounded-2xl bg-button/10 px-4 py-3">
        <dt className="text-base font-bold text-button">Total Payable</dt>
        <dd role="status" className="text-right text-xl font-bold text-button">
          {money(summary.total)}
        </dd>
      </div>
      {pending && <p className="text-right text-xs text-muted">Shipping calculated at checkout</p>}
    </dl>
  );
}

function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="min-w-0 wrap-anywhere">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );
}

/** A coloured chip per discount: green for the Year End slab, pink for a coupon, gold for the member discount. */
function DiscountPill({ line, coupon, value }: { line: DiscountLine; coupon: string | null; value: string }) {
  const isCoupon = line.key === 'coupon';
  const label = isCoupon ? `Coupon${coupon ? ` (${coupon})` : ''}` : line.label;
  const tone =
    line.key === 'year-end'
      ? 'bg-emerald-50 text-emerald-700'
      : isCoupon
        ? 'bg-pink-50 text-[#9d174d]'
        : 'bg-amber-50 text-amber-800';
  const Icon = isCoupon ? Ticket : Tag;
  return (
    <div className={cx('flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-semibold', tone)}>
      <dt className="inline-flex min-w-0 items-center gap-1.5">
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="shrink-0">−{value}</dd>
    </div>
  );
}
