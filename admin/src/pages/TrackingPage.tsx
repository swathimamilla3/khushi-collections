import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Input, Select } from '@shared/ui/Field';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchAdminTracking, type TrackingRow } from '../api/tracking';
import { Card, Failed, Heading, Loading } from '../operations/ui';

type SortKey = 'customerName' | 'campaign' | 'productSlug' | 'openCount' | 'firstOpenAt' | 'lastOpenAt' | 'converted' | 'orderAmount';
type SortDir = 'asc' | 'desc';

const whole = (n: number) => n.toLocaleString('en-IN');

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

function compareRows(a: TrackingRow, b: TrackingRow, key: SortKey, dir: SortDir): number {
  const mul = dir === 'asc' ? 1 : -1;
  switch (key) {
    case 'customerName':
      return a.customerName.localeCompare(b.customerName) * mul;
    case 'campaign':
      return a.campaign.localeCompare(b.campaign) * mul;
    case 'productSlug':
      return (a.productSlug || a.destinationPath).localeCompare(b.productSlug || b.destinationPath) * mul;
    case 'openCount':
      return (a.openCount - b.openCount) * mul;
    case 'firstOpenAt':
      return ((a.firstOpenAt ? Date.parse(a.firstOpenAt) : 0) - (b.firstOpenAt ? Date.parse(b.firstOpenAt) : 0)) * mul;
    case 'lastOpenAt':
      return ((a.lastOpenAt ? Date.parse(a.lastOpenAt) : 0) - (b.lastOpenAt ? Date.parse(b.lastOpenAt) : 0)) * mul;
    case 'converted':
      return (Number(a.converted) - Number(b.converted)) * mul;
    case 'orderAmount':
      return ((a.orderAmount ?? 0) - (b.orderAmount ?? 0)) * mul;
  }
}

export function TrackingPage() {
  const [params, setParams] = useSearchParams();
  const campaign = params.get('campaign') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';

  const [sortKey, setSortKey] = useState<SortKey>('lastOpenAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const query = useQuery({
    queryKey: ['admin', 'tracking', campaign, from, to],
    queryFn: ({ signal }) =>
      fetchAdminTracking(
        {
          ...(campaign ? { campaign } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  const data = query.isError ? undefined : query.data;

  const sortedRows = useMemo(() => {
    if (!data) return [];
    return [...data.items].sort((a, b) => compareRows(a, b, sortKey, sortDir));
  }, [data, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'customerName' || key === 'campaign' || key === 'productSlug' ? 'asc' : 'desc');
    }
  };

  const onFilterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    setParams(next);
  };

  const campaignOptions = [
    { value: '', label: 'All campaigns' },
    ...(data?.campaigns ?? []).map((c) => ({ value: c, label: c })),
  ];

  const openRate = data && data.totals.sent > 0 ? ((data.totals.opened / data.totals.sent) * 100).toFixed(1) : '0.0';

  return (
    <>
      <Heading>Recovery Link Tracking</Heading>

      <form
        key={params.toString()}
        role="search"
        noValidate
        onSubmit={onFilterSubmit}
        className="mt-5 mb-5 flex flex-wrap items-end gap-3"
      >
        <div className="min-w-0 basis-56">
          <Select label="Campaign" name="campaign" defaultValue={campaign} options={campaignOptions} />
        </div>
        <div className="min-w-0 basis-44">
          <Input label="From" type="date" name="from" defaultValue={from} />
        </div>
        <div className="min-w-0 basis-44">
          <Input label="To" type="date" name="to" defaultValue={to} />
        </div>
        <Button type="submit">Show</Button>
        {params.size > 0 && (
          <Link to="?" className={buttonClass('secondary')}>
            Clear
          </Link>
        )}
      </form>

      {data ? (
        <div aria-busy={query.isPlaceholderData} className={cx('space-y-5', query.isPlaceholderData && 'opacity-60')}>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card>
              <dt className="text-sm text-muted">Links sent</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{whole(data.totals.sent)}</dd>
            </Card>
            <Card>
              <dt className="text-sm text-muted">Unique opens</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{whole(data.totals.uniqueOpens)}</dd>
              <dd className="text-xs text-muted">{openRate}% opened</dd>
            </Card>
            <Card>
              <dt className="text-sm text-muted">Total opens</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{whole(data.totals.totalOpens)}</dd>
              {data.totals.botOpens > 0 && (
                <dd className="text-xs text-muted">{whole(data.totals.botOpens)} bot/preview ignored</dd>
              )}
            </Card>
            <Card>
              <dt className="text-sm text-muted">Conversions</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{whole(data.totals.conversions)}</dd>
            </Card>
            <Card>
              <dt className="text-sm text-muted">Conversion rate</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{data.totals.conversionRate.toFixed(1)}%</dd>
            </Card>
            <Card>
              <dt className="text-sm text-muted">Attributed revenue</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums wrap-anywhere">
                {formatMoney(data.totals.revenue, data.currency)}
              </dd>
            </Card>
          </dl>

          {sortedRows.length === 0 ? (
            <EmptyState
              title="No tracked links"
              message="Generate links with make-tracking-links or adjust your campaign/date filter."
            />
          ) : (
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            <div
              role="region"
              aria-label="Tracked links table"
              tabIndex={0}
              className="relative overflow-x-auto rounded-3xl border border-admin-line bg-white"
            >
              <table aria-label="Tracked links" className="w-full min-w-max text-left text-sm">
                <thead className="border-b border-admin-line bg-admin-page">
                  <tr>
                    <SortHead label="Customer" active={sortKey === 'customerName'} dir={sortDir} onClick={() => toggleSort('customerName')} />
                    <SortHead label="Campaign" active={sortKey === 'campaign'} dir={sortDir} onClick={() => toggleSort('campaign')} />
                    <SortHead label="Product / Path" active={sortKey === 'productSlug'} dir={sortDir} onClick={() => toggleSort('productSlug')} />
                    <SortHead label="Opens" active={sortKey === 'openCount'} dir={sortDir} right onClick={() => toggleSort('openCount')} />
                    <SortHead label="First open" active={sortKey === 'firstOpenAt'} dir={sortDir} onClick={() => toggleSort('firstOpenAt')} />
                    <SortHead label="Last open" active={sortKey === 'lastOpenAt'} dir={sortDir} onClick={() => toggleSort('lastOpenAt')} />
                    <SortHead label="Status" active={sortKey === 'converted'} dir={sortDir} onClick={() => toggleSort('converted')} />
                    <SortHead label="Order amount" active={sortKey === 'orderAmount'} dir={sortDir} right onClick={() => toggleSort('orderAmount')} />
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.id} className="border-b border-admin-line last:border-0">
                      <td className="max-w-60 px-4 py-2.5 wrap-anywhere">
                        <div className="font-medium">{row.customerName || '—'}</div>
                        <div className="text-xs text-muted">{row.customerPhone || '—'}</div>
                      </td>
                      <td className="max-w-52 px-4 py-2.5 wrap-anywhere">
                        <div>{row.campaign}</div>
                        <div className="font-mono text-xs text-muted">/r/{row.code}</div>
                      </td>
                      <td className="max-w-60 px-4 py-2.5 wrap-anywhere">
                        {row.productSlug || row.destinationPath}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                        <span className="font-medium">{whole(row.openCount)}</span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted">{formatDateTime(row.firstOpenAt)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted">{formatDateTime(row.lastOpenAt)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {row.converted ? (
                          <div className="flex flex-col items-start gap-1">
                            <Badge tone="gold">Converted</Badge>
                            {row.orderNumber && (
                              <Link to={`/orders/${encodeURIComponent(row.orderNumber)}`} className="font-mono text-xs underline">
                                {row.orderNumber}
                              </Link>
                            )}
                          </div>
                        ) : row.openCount > 0 ? (
                          <Badge tone="muted">Opened</Badge>
                        ) : (
                          <span className="text-xs text-muted">Unopened</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap font-medium">
                        {row.orderAmount !== null ? formatMoney(row.orderAmount, data.currency) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : query.isError ? (
        <Failed error={query.error} retry={() => void query.refetch()} />
      ) : (
        <Loading what="tracking data" />
      )}
    </>
  );
}

function SortHead({
  label,
  active,
  dir,
  right,
  onClick,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  right?: boolean;
  onClick: () => void;
}) {
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cx('px-4 py-3 font-semibold whitespace-nowrap', right && 'text-right')}
    >
      <button
        type="button"
        onClick={onClick}
        className={cx('inline-flex items-center gap-1 hover:underline', right && 'flex-row-reverse')}
      >
        <span>{label}</span>
        <span aria-hidden className={cx('text-xs', active ? 'opacity-100' : 'opacity-30')}>
          {active ? (dir === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );
}
