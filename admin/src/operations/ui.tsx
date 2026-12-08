import { ApiError, apiRequest, errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { Badge } from '@shared/ui/Badge';
import { Button, buttonClass } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAdminSession } from '../session';
import { METHOD_LABELS, type Page, parsePage, PAYMENT_LABELS, type PaymentMethod, type PaymentStatus, STATUS_LABELS, type Status } from './api';

export const useIsSuperAdmin = () => useAdminSession().data?.admin?.role === 'super-admin';

/** The server's page size for admin lists, used to number rows across pages. */
export const LIST_PAGE_SIZE = 20;

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cx('rounded-3xl border border-admin-line bg-white p-5', className)}>{children}</div>
);

export const Heading = ({ children }: { children: ReactNode }) => <h1 className="text-2xl font-semibold wrap-anywhere">{children}</h1>;

export function Loading({ what }: { what: string }) {
  return (
    <div role="status" aria-label={`Loading ${what}`} className="mt-5 space-y-3">
      <Skeleton className="h-12" />
      <Skeleton className="h-12" />
      <Skeleton className="h-12" />
    </div>
  );
}

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="py-10 text-center">
      <p className="font-semibold">This could not be loaded</p>
      <p className="mt-1 text-muted">{errorText(error)}</p>
      <Button className="mt-4" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

/** What staff see where only super-admins may go. The server refuses them whatever is shown. */
export function SuperAdminOnly({ title, children }: { title: string; children: ReactNode }) {
  if (useIsSuperAdmin()) return children;
  return (
    <>
      <Heading>{title}</Heading>
      <EmptyState title="For super-admins" message="Your account is not allowed to see this page." />
    </>
  );
}

export const StatusBadge = ({ status }: { status: Status }) => (
  <Badge tone={status === 'cancelled' || status === 'delivered' ? 'muted' : 'gold'}>{STATUS_LABELS[status]}</Badge>
);
export const PaymentBadge = ({ status }: { status: PaymentStatus }) => (
  <Badge tone={status === 'paid' ? 'muted' : status === 'refund-pending' ? 'dark' : 'gold'}>{PAYMENT_LABELS[status]}</Badge>
);
export const MethodBadge = ({ method }: { method: PaymentMethod }) => (
  <Badge tone={method === 'cod' ? 'dark' : 'muted'}>{METHOD_LABELS[method]}</Badge>
);

// --- Tables ---

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  right?: boolean;
}

export function Table<T>({
  label,
  columns,
  rows,
  keyOf,
  startIndex,
}: {
  label: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  keyOf: (row: T) => string;
  /** When given, a leading serial-number column counts from startIndex + 1 (so paging continues the count). */
  startIndex?: number;
}) {
  const numbered = startIndex !== undefined;
  return (
    // Wide tables scroll by themselves, never the page. Relative keeps what is hidden visually inside.
    // Focusable, so that the keyboard can scroll it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div role="region" aria-label={`${label} table`} tabIndex={0} className="relative overflow-x-auto rounded-3xl border border-admin-line bg-white">
      <table aria-label={label} className="w-full min-w-max text-left text-sm">
        <thead className="border-b border-admin-line bg-admin-page">
          <tr>
            {numbered && <th scope="col" className="px-4 py-3 font-semibold text-right">#</th>}
            {columns.map((c) => (
              <th key={c.head} scope="col" className={cx('px-4 py-3 font-semibold', c.right && 'text-right')}>
                {c.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={keyOf(row)} className="border-b border-admin-line last:border-0">
              {numbered && <td className="px-4 py-2 text-right text-muted tabular-nums">{startIndex + i + 1}</td>}
              {columns.map((c) => (
                <td key={c.head} className={cx('max-w-72 px-4 py-2 wrap-anywhere', c.right && 'text-right whitespace-nowrap')}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Filtered lists: the address holds what is shown, so it can be reloaded, sent and gone back to ---

export interface Choice {
  name: string;
  label: string;
  all: string;
  options: Record<string, string>;
}

interface FilterProps {
  searchLabel?: string | undefined;
  choices?: readonly Choice[];
  dates?: boolean;
}

function Filters({ searchLabel, choices = [], dates = true }: FilterProps) {
  const [params, setParams] = useSearchParams();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(name, value.trim());
    }
    setParams(next);
  };
  return (
    <form
      // Inputs start again from the address when that changes otherwise.
      key={params.toString()}
      role="search"
      noValidate
      onSubmit={submit}
      className="mt-5 mb-5 flex flex-wrap items-end gap-3"
    >
      {searchLabel && (
        <div className="min-w-0 flex-1 basis-60">
          <Input label={searchLabel} name="q" maxLength={80} defaultValue={params.get('q') ?? ''} />
        </div>
      )}
      {choices.map((c) => (
        <div key={c.name} className="min-w-0 basis-44">
          <Select
            label={c.label}
            name={c.name}
            defaultValue={params.get(c.name) ?? ''}
            options={[{ value: '', label: c.all }, ...Object.entries(c.options).map(([value, label]) => ({ value, label }))]}
          />
        </div>
      ))}
      {dates && (
        <>
          <div className="min-w-0 basis-44">
            <Input label="From" type="date" name="from" defaultValue={params.get('from') ?? ''} />
          </div>
          <div className="min-w-0 basis-44">
            <Input label="To" type="date" name="to" defaultValue={params.get('to') ?? ''} />
          </div>
        </>
      )}
      <Button type="submit">Show</Button>
      {params.size > 0 && (
        <Link to="?" className={buttonClass('secondary')}>
          Clear
        </Link>
      )}
    </form>
  );
}

const NO_FILTERS: Record<string, string> = {};

interface ListProps<T> extends FilterProps {
  title: string;
  /** In the plural and lower case. */
  what: string;
  path: string;
  /** Always sent, whatever the address says. */
  fixed?: Record<string, string>;
  parse: (item: unknown) => T;
  columns: readonly Column<T>[];
  keyOf: (row: T) => string;
  exportPath?: string | undefined;
  above?: ReactNode;
}

export function ListPage<T>({ title, what, path, fixed = NO_FILTERS, parse, columns, keyOf, exportPath, above, ...filters }: ListProps<T>) {
  const [params] = useSearchParams();
  const asked = new URLSearchParams(params);
  for (const [name, value] of Object.entries(fixed)) asked.set(name, value);
  const list = useQuery({
    queryKey: ['admin', path, asked.toString()],
    queryFn: ({ signal }): Promise<Page<T>> => apiRequest(`${path}?${asked.toString()}`, parsePage(parse), { signal }),
    placeholderData: keepPreviousData,
  });
  const hrefFor = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    return `?${next.toString()}`;
  };
  // An answer for other filters is not shown under these once these failed.
  const data = list.isError ? undefined : list.data;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading>{title}</Heading>
        {exportPath && <ExportButton path={`${exportPath}?${asked.toString()}`} name={what} />}
      </div>
      {above}
      <Filters {...filters} />
      {data ? (
        <div aria-busy={list.isPlaceholderData} className={cx(list.isPlaceholderData && 'opacity-60')}>
          <p role="status" className="mb-3 text-sm text-muted">
            {data.total === 1 ? '1 entry' : `${data.total.toLocaleString('en-IN')} entries`}
          </p>
          {data.items.length > 0 ? (
            <Table label={title} columns={columns} rows={data.items} keyOf={keyOf} startIndex={(data.page - 1) * LIST_PAGE_SIZE} />
          ) : (
            <EmptyState title={`No ${what}`} message="Nothing matches what you chose." />
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            {data.items.length > 0 && (
              <PageSummary page={data.page} pageCount={data.pageCount} shown={data.items.length} total={data.total} unit={what} />
            )}
            <Pagination page={data.page} pageCount={data.pageCount} hrefFor={hrefFor} />
          </div>
        </div>
      ) : list.isError ? (
        <Failed error={list.error} retry={() => void list.refetch()} />
      ) : (
        <Loading what={what} />
      )}
    </>
  );
}

function ExportButton({ path, name }: { path: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const toast = useToast();
  const download = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1${path}`, { credentials: 'same-origin' });
      if (!response.ok) {
        const refused = response.status === 429 ? 'Too many exports. Please try again later.' : 'The export failed. Please try again.';
        throw new ApiError(response.status, 'EXPORT', refused);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${name}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'The export failed. Please try again.', 'error');
    }
    running.current = false;
    setBusy(false);
  };
  return (
    <Button variant="secondary" loading={busy} onClick={() => void download()}>
      Export CSV
    </Button>
  );
}
