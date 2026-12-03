import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import {
  listAdminStaticPages,
  saveAdminStaticPage,
  type AdminStaticPage,
  type PolicySlug,
} from '../api/cms';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

export function StaticPagesPage() {
  const [pages, setPages] = useState<AdminStaticPage[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<PolicySlug>('shipping');
  const [title, setTitle] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [isPlaceholder, setIsPlaceholder] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectPage = useCallback((page: AdminStaticPage) => {
    setSelectedSlug(page.slug);
    setTitle(page.title);
    setBodyHtml(page.bodyHtml);
    setIsPlaceholder(page.isPlaceholder);
    setRevision(page.revision);
    setConflict(null);
    setNotice(null);
  }, []);

  const load = useCallback(async (keepSlug?: PolicySlug) => {
    setLoading(true);
    setError(null);
    setConflict(null);
    try {
      const items = await listAdminStaticPages();
      setPages(items);
      const target = items.find((p) => p.slug === (keepSlug ?? selectedSlug)) ?? items[0];
      if (target) selectPage(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load policy pages');
    } finally {
      setLoading(false);
    }
  }, [selectPage, selectedSlug]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load('shipping');
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeOriginal = useMemo(
    () => pages.find((p) => p.slug === selectedSlug) ?? null,
    [pages, selectedSlug],
  );

  const dirty = useMemo(() => {
    if (!activeOriginal) return false;
    return (
      title !== activeOriginal.title ||
      bodyHtml !== activeOriginal.bodyHtml ||
      isPlaceholder !== activeOriginal.isPlaceholder
    );
  }, [activeOriginal, title, bodyHtml, isPlaceholder]);

  const { blocker, markClean } = useUnsavedGuard(dirty);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setConflict(null);
    setNotice(null);
    try {
      const saved = await saveAdminStaticPage(selectedSlug, {
        title,
        bodyHtml,
        isPlaceholder,
        revision,
      });
      setPages((prev) => prev.map((p) => (p.slug === saved.slug ? saved : p)));
      selectPage(saved);
      markClean();
      setNotice(`Saved "${saved.title}" and updated the storefront.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save policy page');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">Policy &amp; Static Pages</h1>
          <p className="text-sm text-muted">
            Manage shipping, returns, fabric care, privacy policy, and terms pages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(selectedSlug)}
          disabled={loading || saving}
          className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm font-medium text-dark hover:bg-admin-page disabled:opacity-50"
        >
          Reload
        </button>
      </div>

      {loading && <p className="rounded-lg border border-admin-line bg-white p-6 text-sm text-muted">Loading policy pages…</p>}
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}

      {!loading && pages.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
          <nav aria-label="Policy pages" className="space-y-1.5 rounded-xl border border-admin-line bg-white p-3">
            {pages.map((page) => {
              const active = page.slug === selectedSlug;
              return (
                <button
                  key={page.slug}
                  type="button"
                  onClick={() => {
                    if (dirty && !window.confirm('Discard unsaved changes on this policy page?')) return;
                    selectPage(page);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${active ? 'bg-navy text-white font-semibold' : 'text-dark hover:bg-admin-page'
                    }`}
                >
                  <span className="truncate">{page.title}</span>
                  {page.isPlaceholder && (
                    <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'}`}>
                      Draft
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
            {conflict && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
                <span>{conflict}</span>
                <button
                  type="button"
                  onClick={() => void load(selectedSlug)}
                  className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Reload latest
                </button>
              </div>
            )}
            {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-admin-line pb-3">
              <span className="font-mono text-xs text-muted">/{selectedSlug}</span>
              <span className="text-xs text-muted">Revision {revision}</span>
            </div>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Page Title</span>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Content (HTML, sanitised on save)</span>
              <textarea
                rows={12}
                required
                maxLength={30000}
                value={bodyHtml}
                onChange={(e) => setBodyHtml(e.target.value)}
                className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
              />
            </label>

            <label className="flex items-center gap-2 text-sm text-dark">
              <input
                type="checkbox"
                checked={isPlaceholder}
                onChange={(e) => setIsPlaceholder(e.target.checked)}
                className="h-4 w-4 rounded border-admin-line"
              />
              Mark as placeholder draft
            </label>

            <div className="flex justify-end border-t border-admin-line pt-4">
              <button
                type="submit"
                disabled={saving || !dirty}
                className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Page'}
              </button>
            </div>
          </form>
        </div>
      )}

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
