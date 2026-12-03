import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import { getAdminAbout, saveAdminAbout, type AdminAboutPage } from '../api/cms';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

export function AboutContentPage() {
  const [form, setForm] = useState<AdminAboutPage | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setConflict(null);
    try {
      const data = await getAdminAbout();
      setForm(data);
      setInitialSnapshot(JSON.stringify(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load About Us content');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  const dirty = useMemo(() => {
    if (!form) return false;
    return JSON.stringify(form) !== initialSnapshot;
  }, [form, initialSnapshot]);

  const { blocker, markClean } = useUnsavedGuard(dirty);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    setConflict(null);
    setNotice(null);
    try {
      const saved = await saveAdminAbout(form);
      setForm(saved);
      setInitialSnapshot(JSON.stringify(saved));
      markClean();
      setNotice('About Us page saved and published to the storefront.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save About Us content');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">About Us Page</h1>
          <p className="text-sm text-muted">
            Edit the heritage, artisan, and brand story sections shown on the storefront.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading || saving}
          className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm font-medium text-dark hover:bg-admin-page disabled:opacity-50"
        >
          Reload
        </button>
      </div>

      {loading && <p className="rounded-lg border border-admin-line bg-white p-6 text-sm text-muted">Loading About Us content…</p>}
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{conflict}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Reload latest
          </button>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {form && !loading && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-6 rounded-xl border border-admin-line bg-white p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Hero Title</span>
              <input
                type="text"
                required
                maxLength={140}
                value={form.heroTitle}
                onChange={(e) => setForm({ ...form, heroTitle: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Hero Subtitle</span>
              <input
                type="text"
                maxLength={300}
                value={form.heroSubtitle}
                onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Heritage Heading</span>
              <input
                type="text"
                maxLength={140}
                value={form.heritageTitle}
                onChange={(e) => setForm({ ...form, heritageTitle: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Heritage Body (HTML)</span>
              <textarea
                rows={4}
                maxLength={10000}
                value={form.heritageBodyHtml}
                onChange={(e) => setForm({ ...form, heritageBodyHtml: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Artisan Heading</span>
              <input
                type="text"
                maxLength={140}
                value={form.artisanTitle}
                onChange={(e) => setForm({ ...form, artisanTitle: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Artisan Body (HTML)</span>
              <textarea
                rows={4}
                maxLength={10000}
                value={form.artisanBodyHtml}
                onChange={(e) => setForm({ ...form, artisanBodyHtml: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Story Heading</span>
              <input
                type="text"
                maxLength={140}
                value={form.storyTitle}
                onChange={(e) => setForm({ ...form, storyTitle: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Story Body (HTML)</span>
              <textarea
                rows={4}
                maxLength={10000}
                value={form.storyBodyHtml}
                onChange={(e) => setForm({ ...form, storyBodyHtml: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="grid gap-4 border-t border-admin-line pt-4 md:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Footer Note</span>
              <input
                type="text"
                maxLength={300}
                value={form.footerNote}
                onChange={(e) => setForm({ ...form, footerNote: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm text-dark">
              <input
                type="checkbox"
                checked={form.isPlaceholder}
                onChange={(e) => setForm({ ...form, isPlaceholder: e.target.checked })}
                className="h-4 w-4 rounded border-admin-line"
              />
              Mark as placeholder draft notice
            </label>
          </div>

          <div className="flex items-center justify-between border-t border-admin-line pt-4">
            <span className="text-xs text-muted">Revision {form.revision}</span>
            <button
              type="submit"
              disabled={saving || !dirty}
              className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save About Us'}
            </button>
          </div>
        </form>
      )}

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
