import { apiRequest } from '@shared/api/client';
import { formatMoney } from '@shared/money';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Input } from '@shared/ui/Field';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { type Analytics, fetchAnalytics } from './analytics-api';
import { type Dashboard, parseDashboard, todayInIndia } from './api';
import { ColumnChart } from './ColumnChart';
import { orderColumns } from './lists';
import { Card, Failed, Heading, Loading, Table, useIsSuperAdmin } from './ui';

const DAY = 24 * 3_600_000;
const daysBefore = (day: string, days: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() - days * DAY).toISOString().slice(0, 10);

export function DashboardPage() {
  const [params] = useSearchParams();
  const range = new URLSearchParams();
  for (const name of ['from', 'to']) {
    const value = params.get(name);
    if (value) range.set(name, value);
  }
  const query = useQuery({
    queryKey: ['admin', 'dashboard', range.toString()],
    queryFn: ({ signal }) => apiRequest(`/admin/dashboard?${range.toString()}`, parseDashboard, { signal }),
    placeholderData: keepPreviousData,
  });
  const data = query.isError ? undefined : query.data;
  return (
    <>
      <Heading>Dashboard</Heading>
      <Range key={`${data?.from}${data?.to}`} from={params.get('from') ?? data?.from ?? ''} to={params.get('to') ?? data?.to ?? ''} />
      {data ? (
        <div aria-busy={query.isPlaceholderData} className={query.isPlaceholderData ? 'opacity-60' : ''}>
          <Numbers data={data} />
          <WebsiteTraffic from={data.from} to={data.to} />
        </div>
      ) : query.isError ? (
        <Failed error={query.error} retry={() => void query.refetch()} />
      ) : (
        <Loading what="dashboard" />
      )}
    </>
  );
}

function Range({ from, to }: { from: string; to: string }) {
  const [, setParams] = useSearchParams();
  const today = todayInIndia();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === 'string' && value) next.set(name, value);
    setParams(next);
  };
  return (
    <form noValidate onSubmit={submit} className="mt-5 mb-5 flex flex-wrap items-end gap-3">
      <div className="min-w-0 basis-44">
        <Input label="From" type="date" name="from" defaultValue={from} />
      </div>
      <div className="min-w-0 basis-44">
        <Input label="To" type="date" name="to" defaultValue={to} />
      </div>
      <Button type="submit">Show</Button>
      {[1, 7, 30, 90].map((days) => (
        <Link key={days} to={`?from=${daysBefore(today, days - 1)}&to=${today}`} className={buttonClass('secondary')}>
          {days === 1 ? 'Today' : `${days} days`}
        </Link>
      ))}
    </form>
  );
}

function Numbers({ data }: { data: Dashboard }) {
  const superAdmin = useIsSuperAdmin();
  const money = (paise: number) => formatMoney(paise, data.currency);
  const whole = (n: number) => n.toLocaleString('en-IN');
  const tiles: [string, string, string][] = [
    ['Total amount', money(data.revenue), `${whole(data.pieces)} pieces in these days`],
    ['Sold today', money(data.soldToday), `${whole(data.soldTodayPieces)} pieces · ${whole(data.soldTodayOrders)} orders`],
    ['Orders', whole(data.orders), 'paid in these days'],
    ['Total products', whole(data.totalProducts), `${whole(data.products)} active in the shop`],
    ['Customers', whole(data.customers), `${whole(data.newCustomers)} new in these days`],
  ];
  const due = data.refundsDue;
  return (
    <div className="space-y-5">
      {due.count > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-danger">
          <p role="status">
            <strong>Money to return:</strong> {money(due.amount)} in {due.count === 1 ? '1 payment' : `${whole(due.count)} payments`}
          </p>
          {superAdmin ? (
            <Link to="/transactions?due=yes" className={buttonClass()}>
              Refunds due
            </Link>
          ) : (
            <p className="text-sm text-muted">A super-admin can return it.</p>
          )}
        </Card>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {tiles.map(([label, value, note]) => (
          <Card key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold wrap-anywhere">{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </Card>
        ))}
      </dl>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <ColumnChart title="Revenue" unit={100} points={data.days.map((d) => ({ day: d.day, value: d.revenue }))} format={money} />
        </Card>
        <Card>
          <ColumnChart title="Orders" points={data.days.map((d) => ({ day: d.day, value: d.orders }))} format={whole} />
        </Card>
      </div>
      <p className="text-sm text-muted">
        Days are India&apos;s. Sales count on the day they were paid and refunds on the day the money went back, so a day can be negative.
      </p>
      <section aria-labelledby="top">
        <h2 id="top" className="mb-3 text-xl font-semibold">
          Top products
        </h2>
        {data.topProducts.length > 0 ? (
          <Table
            label="Top products"
            rows={data.topProducts.map((p, n) => ({ ...p, rank: n + 1 }))}
            keyOf={(p) => String(p.rank)}
            columns={[
              { head: 'Product', cell: (p) => p.name },
              { head: 'Pieces', right: true, cell: (p) => whole(p.pieces) },
              { head: 'Sales', right: true, cell: (p) => money(p.amount) },
            ]}
          />
        ) : (
          <EmptyState title="No sales" message="Nothing was sold in these days." />
        )}
      </section>
      <section aria-labelledby="recent">
        <h2 id="recent" className="mb-3 text-xl font-semibold">
          Recent orders
        </h2>
        {data.recentOrders.length > 0 ? (
          <Table label="Recent orders" columns={orderColumns} rows={data.recentOrders} keyOf={(o) => o.number} />
        ) : (
          <EmptyState title="No orders yet" message="Paid orders are listed here." />
        )}
      </section>
    </div>
  );
}

const whole = (n: number) => n.toLocaleString('en-IN');

function WebsiteTraffic({ from, to }: { from: string; to: string }) {
  const query = useQuery({
    queryKey: ['admin', 'analytics', from, to],
    queryFn: ({ signal }) => fetchAnalytics({ from, to }, signal),
    placeholderData: keepPreviousData,
  });
  const data: Analytics | undefined = query.isError ? undefined : query.data;
  return (
    <section aria-labelledby="traffic" className="mt-8">
      <h2 id="traffic" className="mb-3 text-xl font-semibold">
        Website traffic
      </h2>
      {!data ? (
        query.isError ? (
          <EmptyState title="Could not load traffic" message="Google Analytics did not respond. Try again shortly." />
        ) : (
          <Loading what="website traffic" />
        )
      ) : !data.configured ? (
        <EmptyState
          title="Analytics not connected"
          message="Add the Google Analytics service-account keys on the server to see visitors, popular pages and traffic sources here."
        />
      ) : data.error ? (
        <EmptyState title="Analytics unavailable" message={data.error} />
      ) : (
        <div aria-busy={query.isPlaceholderData} className={`space-y-5 ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {(
              [
                ['Visitors', data.totals.activeUsers, `${whole(data.totals.newUsers)} new`],
                ['Sessions', data.totals.sessions, 'visits in these days'],
                ['Page views', data.totals.pageViews, 'pages opened'],
                ['Pages / visit', data.totals.sessions ? Math.round((data.totals.pageViews / data.totals.sessions) * 10) / 10 : 0, 'engagement'],
              ] as [string, number, string][]
            ).map(([label, value, note]) => (
              <Card key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold wrap-anywhere">{whole(value)}</dd>
                <dd className="text-sm text-muted">{note}</dd>
              </Card>
            ))}
          </dl>
          {data.days.length > 0 && (
            <Card>
              <ColumnChart title="Visitors" points={data.days.map((d) => ({ day: d.day, value: d.users }))} format={whole} />
            </Card>
          )}
          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <h3 className="mb-3 font-semibold">Most viewed pages</h3>
              {data.topPages.length > 0 ? (
                <Table
                  label="Most viewed pages"
                  rows={data.topPages.map((p, n) => ({ ...p, rank: n + 1 }))}
                  keyOf={(p) => String(p.rank)}
                  columns={[
                    { head: 'Page', cell: (p) => p.title || p.path },
                    { head: 'Views', right: true, cell: (p) => whole(p.views) },
                  ]}
                />
              ) : (
                <EmptyState title="No page views yet" message="Traffic will appear here as visitors browse." />
              )}
            </div>
            <div>
              <h3 className="mb-3 font-semibold">Where visitors come from</h3>
              {data.sources.length > 0 ? (
                <Table
                  label="Traffic sources"
                  rows={data.sources.map((s, n) => ({ ...s, rank: n + 1 }))}
                  keyOf={(s) => String(s.rank)}
                  columns={[
                    { head: 'Source', cell: (s) => s.name },
                    { head: 'Sessions', right: true, cell: (s) => whole(s.value) },
                  ]}
                />
              ) : (
                <EmptyState title="No sources yet" message="Visitor sources will appear here." />
              )}
            </div>
          </div>
          <p className="text-sm text-muted">Live from Google Analytics. New data can take a few hours to appear; the current day is still filling in.</p>
        </div>
      )}
    </section>
  );
}
