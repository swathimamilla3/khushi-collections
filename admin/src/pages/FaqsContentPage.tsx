import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import {
  createAdminFaq,
  deleteAdminFaq,
  listAdminFaqs,
  updateAdminFaq,
  type AdminFaqItem,
} from '../api/cms';
import { ConfirmModal } from '../components/ConfirmModal';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

interface FaqFormState {
  id: string | null;
  category: string;
  question: string;
  answerHtml: string;
  order: number;
  active: boolean;
  revision: number;
}

const EMPTY_FORM: FaqFormState = {
  id: null,
  category: 'Orders & Shipping',
  question: '',
  answerHtml: '',
  order: 0,
  active: true,
  revision: 0,
};

export function FaqsContentPage() {
  const [items, setItems] = useState<AdminFaqItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterActive, setFilterActive] = useState<'' | 'true' | 'false'>('');
  const [form, setForm] = useState<FaqFormState | null>(null);
  const [initialFormSnapshot, setInitialFormSnapshot] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminFaqItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminFaqs({
        category: filterCategory || undefined,
        active: filterActive || undefined,
      });
      setItems(res.items);
      setCategories(res.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load FAQs');
    } finally {
      setLoading(false);
    }
  }, [filterCategory, filterActive]);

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
    return JSON.stringify(form) !== initialFormSnapshot;
  }, [form, initialFormSnapshot]);

  const { blocker, markClean } = useUnsavedGuard(dirty);

  function openNew() {
    if (dirty && !window.confirm('Discard unsaved FAQ changes?')) return;
    setConflict(null);
    setNotice(null);
    const next: FaqFormState = {
      ...EMPTY_FORM,
      category: filterCategory || categories[0] || 'Orders & Shipping',
      order: items.length,
    };
    setForm(next);
    setInitialFormSnapshot(JSON.stringify(next));
  }

  function openEdit(item: AdminFaqItem) {
    if (dirty && !window.confirm('Discard unsaved FAQ changes?')) return;
    setConflict(null);
    setNotice(null);
    const next: FaqFormState = {
      id: item.id,
      category: item.category,
      question: item.question,
      answerHtml: item.answerHtml,
      order: item.order,
      active: item.active,
      revision: item.revision,
    };
    setForm(next);
    setInitialFormSnapshot(JSON.stringify(next));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    setConflict(null);
    setNotice(null);
    try {
      const payload = {
        category: form.category,
        question: form.question,
        answerHtml: form.answerHtml,
        order: form.order,
        active: form.active,
      };
      const saved = form.id
        ? await updateAdminFaq(form.id, { ...payload, revision: form.revision })
        : await createAdminFaq(payload);
      markClean();
      setForm(null);
      setInitialFormSnapshot('');
      setNotice(`Saved FAQ "${saved.question}".`);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save FAQ');
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteAdminFaq(deleteTarget.id, deleteTarget.revision);
      if (form?.id === deleteTarget.id) {
        markClean();
        setForm(null);
      }
      setDeleteTarget(null);
      setNotice('FAQ deleted.');
      await load();
    } catch (err) {
      setDeleteTarget(null);
      await load();
      setError(err instanceof Error ? err.message : 'Could not delete FAQ');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">FAQs</h1>
          <p className="text-sm text-muted">
            Organise storefront questions by category, display order, and active status.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90"
        >
          New FAQ
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-admin-line bg-white p-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Category</span>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm"
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted">Status</span>
          <select
            value={filterActive}
            onChange={(e) => setFilterActive(e.target.value as '' | 'true' | 'false')}
            className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm"
          >
            <option value="">All</option>
            <option value="true">Active only</option>
            <option value="false">Inactive only</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {form && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-dark">
              {form.id ? 'Edit FAQ' : 'Create FAQ'}
            </h2>
            {form.id && <span className="text-xs text-muted">Revision {form.revision}</span>}
          </div>

          {conflict && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
              <span>{conflict}</span>
              <button
                type="button"
                onClick={() => {
                  markClean();
                  setForm(null);
                  void load();
                }}
                className="rounded-md bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Reload list
              </button>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Category</span>
              <input
                type="text"
                required
                maxLength={80}
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Sort Order</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={form.order}
                onChange={(e) => setForm({ ...form, order: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 pt-6 text-sm text-dark">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
                className="h-4 w-4 rounded border-admin-line"
              />
              Active on storefront
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-sm font-medium text-dark">Question</span>
            <input
              type="text"
              required
              maxLength={240}
              value={form.question}
              onChange={(e) => setForm({ ...form, question: e.target.value })}
              className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium text-dark">Answer (HTML)</span>
            <textarea
              rows={5}
              required
              maxLength={10000}
              value={form.answerHtml}
              onChange={(e) => setForm({ ...form, answerHtml: e.target.value })}
              className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-admin-line pt-4">
            <button
              type="button"
              onClick={() => {
                if (dirty && !window.confirm('Discard unsaved FAQ changes?')) return;
                markClean();
                setForm(null);
              }}
              className="rounded-lg border border-admin-line px-4 py-2 text-sm font-medium text-dark hover:bg-admin-page"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save FAQ'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-admin-line bg-white">
        <table className="min-w-full divide-y divide-admin-line text-left text-sm">
          <thead className="bg-admin-page text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Question</th>
              <th className="px-4 py-3 font-medium">Order</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-line">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  Loading FAQs…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No FAQs found. Click &ldquo;New FAQ&rdquo; to add one.
                </td>
              </tr>
            ) : (
              items.map((faq) => (
                <tr key={faq.id} className="hover:bg-admin-page/50">
                  <td className="px-4 py-3 text-muted">{faq.category}</td>
                  <td className="px-4 py-3 font-medium text-dark">{faq.question}</td>
                  <td className="px-4 py-3 text-muted">{faq.order}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${faq.active ? 'bg-success/10 text-success' : 'bg-admin-page text-muted'
                        }`}
                    >
                      {faq.active ? 'Active' : 'Hidden'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(faq)}
                        className="rounded-md border border-admin-line px-2.5 py-1 text-xs font-medium text-dark hover:bg-admin-page"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(faq)}
                        className="rounded-md border border-danger/30 px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete FAQ"
        message={deleteTarget ? `Delete "${deleteTarget.question}" permanently?` : ''}
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
