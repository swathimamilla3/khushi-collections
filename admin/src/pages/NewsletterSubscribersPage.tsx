import { useCallback, useEffect, useState } from 'react';
import {
  listAdminSubscribers,
  subscriberExportUrl,
  type AdminSubscriberItem,
  type SubscriberStatus,
} from '../api/cms';

const STATUS_BADGE: Record<SubscriberStatus, string> = {
  subscribed: 'bg-success/10 text-success',
  pending: 'bg-amber-100 text-amber-800',
  unsubscribed: 'bg-admin-page text-muted',
};

export function NewsletterSubscribersPage() {
  const [items, setItems] = useState<AdminSubscriberItem[]>([]);
  const [status, setStatus] = useState<'' | SubscriberStatus>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminSubscribers({
        status: status || undefined,
        search: search || undefined,
        page,
        pageSize: 25,
      });
      setItems(res.items);
      setPageCount(Math.max(1, res.pageCount));
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load newsletter subscribers');
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  const exportHref = subscriberExportUrl({
    status: status || undefined,
    search: search || undefined,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">Newsletter Subscribers</h1>
          <p className="text-sm text-muted">
            View subscriber status and export formula-safe CSV lists ({total} matching).
          </p>
        </div>
        <a
          href={exportHref}
          download="newsletter-subscribers.csv"
          className="inline-flex items-center rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90"
        >
          Export CSV
        </a>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-admin-line bg-white p-4">
        <label className="block min-w-[14rem] flex-1 space-y-1">
          <span className="text-xs font-medium text-muted">Search email</span>
          <input
            type="search"
            value={search}
            placeholder="Filter by email…"
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Status</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as '' | SubscriberStatus);
              setPage(1);
            }}
            className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="subscribed">Subscribed</option>
            <option value="pending">Pending</option>
            <option value="unsubscribed">Unsubscribed</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-admin-line bg-white">
        <table className="min-w-full divide-y divide-admin-line text-left text-sm">
          <thead className="bg-admin-page text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Confirmed</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-line">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted">
                  Loading subscribers…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted">
                  No newsletter subscribers match the current filter.
                </td>
              </tr>
            ) : (
              items.map((sub) => (
                <tr key={sub.id} className="hover:bg-admin-page/50">
                  <td className="px-4 py-3 font-medium text-dark">{sub.email}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[sub.status]}`}>
                      {sub.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {sub.subscribedAt ? new Date(sub.subscribedAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {sub.createdAt ? new Date(sub.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">
            Page {page} of {pageCount}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-admin-line bg-white px-3 py-1.5 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              className="rounded-lg border border-admin-line bg-white px-3 py-1.5 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
