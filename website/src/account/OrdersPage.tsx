import { apiRequest } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Pagination } from '@shared/ui/Pagination';
import { SafeImage } from '@shared/ui/SafeImage';
import { Skeleton } from '@shared/ui/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { parseOrders, showDate, stateOf } from '../api/orders';
import { orderPath, paths } from '../route-map';
import { useAccount } from './account-context';

/** Product name(s) for an order row: first two names, then "+N more". Falls back to the order number. */
function orderTitle(lines: { name: string }[]): string {
  const names = lines.map((l) => l.name).filter(Boolean);
  if (names.length === 0) return 'Your order';
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2} more`;
}

export function OrdersPage() {
  const { customer } = useAccount();
  const asked = Number(useSearchParams()[0].get('page'));
  const page = Number.isInteger(asked) && asked > 0 && asked <= 10_000 ? asked : 1;
  const orders = useQuery({
    queryKey: ['account', customer.phone, 'orders', page],
    queryFn: ({ signal }) => apiRequest(`/orders?page=${page}`, parseOrders, { signal }),
  });

  const body = () => {
    if (orders.data) {
      if (orders.data.items.length === 0) {
        return (
          <EmptyState
            title="No orders yet"
            message="Orders you place are listed here."
            action={
              <Link to={paths.products} className={buttonClass()}>
                Browse products
              </Link>
            }
          />
        );
      }
      return (
        <>
          <ul aria-label="Orders" className="space-y-4">
            {orders.data.items.map((order) => (
              <li key={order.number} className="flex flex-wrap items-center gap-4 rounded-3xl bg-white p-5 shadow-soft">
                <div className="flex gap-2">
                  {order.lines.map((line, n) => (
                    <SafeImage key={n} src={line.image} alt="" className="h-20 w-14 rounded-xl object-cover" />
                  ))}
                </div>
                <div className="min-w-0 flex-1 basis-40">
                  <Link to={orderPath(order.number)} className="inline-block font-semibold wrap-anywhere hover:underline">
                    {orderTitle(order.lines)}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted wrap-anywhere">{order.number}</p>
                  <p className="text-sm text-muted">
                    {showDate(order.createdAt)} · {order.quantity} {order.quantity === 1 ? 'item' : 'items'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatMoney(order.total, order.currency)}</p>
                  <Badge>{stateOf(order)}</Badge>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <Pagination page={orders.data.page} pageCount={orders.data.pageCount} hrefFor={(n) => `${paths.orders}?page=${n}`} />
          </div>
        </>
      );
    }
    if (orders.isError) {
      return (
        <ErrorState
          title="Your orders could not be loaded"
          message="Please try again."
          actionLabel="Try again"
          onAction={() => void orders.refetch()}
        />
      );
    }
    return (
      <div role="status" aria-label="Loading orders" className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    );
  };

  return (
    <section aria-labelledby="orders">
      <h2 id="orders" className="mb-4 text-xl font-semibold">
        Orders
      </h2>
      {body()}
    </section>
  );
}
