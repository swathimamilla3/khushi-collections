import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Checkbox, Input } from '@shared/ui/Field';
import { HtmlField } from '../components/HtmlField';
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
        <Button variant="secondary" onClick={() => void load()}
          disabled={loading || saving}
        >
          Reload
        </Button>
      </div>

      {loading && <p className="rounded-lg border border-admin-line bg-white p-6 text-sm text-muted">Loading About Us content…</p>}
      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <span>{conflict}</span>
          <Button onClick={() => void load()}
          >
            Reload latest
          </Button>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {form && !loading && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-6 rounded-xl border border-admin-line bg-white p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Hero Title" required
                maxLength={140}
                value={form.heroTitle}
                onChange={(e) => setForm({ ...form, heroTitle: e.target.value })} />
            <Input label="Hero Subtitle" maxLength={300}
                value={form.heroSubtitle}
                onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })} />
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <Input label="Heritage Heading" maxLength={140}
                value={form.heritageTitle}
                onChange={(e) => setForm({ ...form, heritageTitle: e.target.value })} />
            <HtmlField label="Heritage Body" rows={4}
                maxLength={10000}
                value={form.heritageBodyHtml}
                onChange={(value) => setForm({ ...form, heritageBodyHtml: value })} />
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <Input label="Artisan Heading" maxLength={140}
                value={form.artisanTitle}
                onChange={(e) => setForm({ ...form, artisanTitle: e.target.value })} />
            <HtmlField label="Artisan Body" rows={4}
                maxLength={10000}
                value={form.artisanBodyHtml}
                onChange={(value) => setForm({ ...form, artisanBodyHtml: value })} />
          </div>

          <div className="space-y-3 border-t border-admin-line pt-4">
            <Input label="Story Heading" maxLength={140}
                value={form.storyTitle}
                onChange={(e) => setForm({ ...form, storyTitle: e.target.value })} />
            <HtmlField label="Story Body" rows={4}
                maxLength={10000}
                value={form.storyBodyHtml}
                onChange={(value) => setForm({ ...form, storyBodyHtml: value })} />
          </div>

          <div className="grid gap-4 border-t border-admin-line pt-4 md:grid-cols-2">
            <Input label="Footer Note" maxLength={300}
                value={form.footerNote}
                onChange={(e) => setForm({ ...form, footerNote: e.target.value })} />
            <Checkbox label="Mark as placeholder draft notice" checked={form.isPlaceholder}
                onChange={(e) => setForm({ ...form, isPlaceholder: e.target.checked })} />
          </div>

          <div className="flex items-center justify-between border-t border-admin-line pt-4">
            <span className="text-xs text-muted">Revision {form.revision}</span>
            <Button type="submit"
              disabled={saving || !dirty}
            >
              {saving ? 'Saving…' : 'Save About Us'}
            </Button>
          </div>
        </form>
      )}

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
