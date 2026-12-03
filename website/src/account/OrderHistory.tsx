import { PAYMENT_LABELS, type PaymentStatus, showTime, type Status, STATUS_LABELS } from '../api/orders';

interface Entry {
  at: string;
  status: Status | null;
  payment?: PaymentStatus;
}

/** Each entry is named by what changed with it. */
export function OrderHistory({ history }: { history: readonly Entry[] }) {
  return (
    <ol className="space-y-2">
      {history.map((entry, n) => {
        const changed = entry.status !== null && entry.status !== history[n - 1]?.status;
        const label = changed && entry.status ? STATUS_LABELS[entry.status] : entry.payment && PAYMENT_LABELS[entry.payment];
        return (
          <li key={n} className="flex flex-wrap justify-between gap-x-4">
            <span className="font-medium">{label}</span>
            <time dateTime={entry.at} className="text-muted">
              {showTime(entry.at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
