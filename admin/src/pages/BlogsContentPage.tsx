import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '@shared/api/client';
import {
  createAdminBlog,
  deleteAdminBlog,
  listAdminBlogs,
  updateAdminBlog,
  type AdminBlogPost,
  type BlogStatus,
} from '../api/cms';
import { ConfirmModal } from '../components/ConfirmModal';
import { ImageUploadField } from '../components/ImageUploadField';
import { UnsavedChangesModal } from '../components/UnsavedChangesModal';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';

interface BlogFormState {
  id: string | null;
  title: string;
  slug: string;
  excerpt: string;
  bodyHtml: string;
  author: string;
  tagsText: string;
  coverImage: string | null;
  coverImagePublicId: string | null;
  status: BlogStatus;
  revision: number;
}

const EMPTY_BLOG: BlogFormState = {
  id: null,
  title: '',
  slug: '',
  excerpt: '',
  bodyHtml: '',
  author: '',
  tagsText: '',
  coverImage: null,
  coverImagePublicId: null,
  status: 'draft',
  revision: 0,
};

export function BlogsContentPage() {
  const [items, setItems] = useState<AdminBlogPost[]>([]);
  const [statusFilter, setStatusFilter] = useState<'' | BlogStatus>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [form, setForm] = useState<BlogFormState | null>(null);
  const [initialFormSnapshot, setInitialFormSnapshot] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminBlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminBlogs({
        status: statusFilter || undefined,
        search: search || undefined,
        page,
        pageSize: 20,
      });
      setItems(res.items);
      setPageCount(Math.max(1, res.pageCount));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load blog posts');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page]);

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
    if (dirty && !window.confirm('Discard unsaved blog post changes?')) return;
    setConflict(null);
    setNotice(null);
    setForm(EMPTY_BLOG);
    setInitialFormSnapshot(JSON.stringify(EMPTY_BLOG));
  }

  function openEdit(post: AdminBlogPost) {
    if (dirty && !window.confirm('Discard unsaved blog post changes?')) return;
    setConflict(null);
    setNotice(null);
    const next: BlogFormState = {
      id: post.id,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      bodyHtml: post.bodyHtml,
      author: post.author,
      tagsText: post.tags.join(', '),
      coverImage: post.coverImage,
      coverImagePublicId: post.coverImagePublicId,
      status: post.status,
      revision: post.revision,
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
      const tags = form.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const payload = {
        title: form.title,
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        excerpt: form.excerpt,
        bodyHtml: form.bodyHtml,
        author: form.author,
        tags,
        coverImage: form.coverImage,
        coverImagePublicId: form.coverImagePublicId,
        status: form.status,
      };
      const saved = form.id
        ? await updateAdminBlog(form.id, { ...payload, revision: form.revision })
        : await createAdminBlog(payload);
      markClean();
      setForm(null);
      setInitialFormSnapshot('');
      setNotice(`Saved "${saved.title}" (${saved.status}).`);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not save blog post');
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteAdminBlog(deleteTarget.id, deleteTarget.revision);
      if (form?.id === deleteTarget.id) {
        markClean();
        setForm(null);
      }
      setDeleteTarget(null);
      setNotice('Blog post deleted.');
      await load();
    } catch (err) {
      setDeleteTarget(null);
      await load();
      setError(err instanceof Error ? err.message : 'Could not delete blog post');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-dark">Journal &amp; Blogs</h1>
          <p className="text-sm text-muted">
            Create, edit, publish, and manage editorial stories with media-verified cover images.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90"
        >
          New Post
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-admin-line bg-white p-4">
        <label className="block min-w-[14rem] flex-1 space-y-1">
          <span className="text-xs font-medium text-muted">Search</span>
          <input
            type="search"
            value={search}
            placeholder="Title, slug, author, or tag…"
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
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | BlogStatus);
              setPage(1);
            }}
            className="rounded-lg border border-admin-line bg-white px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-4 text-sm text-success">{notice}</p>}

      {form && (
        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 rounded-xl border border-admin-line bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-dark">
              {form.id ? 'Edit Blog Post' : 'New Blog Post'}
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

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Title</span>
              <input
                type="text"
                required
                maxLength={160}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Slug (optional)</span>
              <input
                type="text"
                maxLength={120}
                placeholder="auto-generated-from-title"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-sm"
              />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Author</span>
              <input
                type="text"
                maxLength={80}
                value={form.author}
                onChange={(e) => setForm({ ...form, author: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Tags (comma-separated)</span>
              <input
                type="text"
                placeholder="silk, weaving, care"
                value={form.tagsText}
                onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-dark">Status</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as BlogStatus })}
                className="w-full rounded-lg border border-admin-line bg-white px-3 py-2 text-sm"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </label>
          </div>

          <ImageUploadField
            label="Cover Image"
            url={form.coverImage ?? ''}
            onUploaded={({ url, publicId }) =>
              setForm((prev) =>
                prev ? { ...prev, coverImage: url, coverImagePublicId: publicId ?? null } : prev,
              )
            }
            onRemove={() =>
              setForm((prev) =>
                prev ? { ...prev, coverImage: null, coverImagePublicId: null } : prev,
              )
            }
          />

          <label className="block space-y-1">
            <span className="text-sm font-medium text-dark">Excerpt</span>
            <textarea
              rows={2}
              maxLength={400}
              value={form.excerpt}
              onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
              className="w-full rounded-lg border border-admin-line px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-medium text-dark">Body (HTML, sanitised on save)</span>
            <textarea
              rows={10}
              required
              maxLength={50000}
              value={form.bodyHtml}
              onChange={(e) => setForm({ ...form, bodyHtml: e.target.value })}
              className="w-full rounded-lg border border-admin-line px-3 py-2 font-mono text-xs"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-admin-line pt-4">
            <button
              type="button"
              onClick={() => {
                if (dirty && !window.confirm('Discard unsaved blog post changes?')) return;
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
              {saving ? 'Saving…' : 'Save Post'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-admin-line bg-white">
        <table className="min-w-full divide-y divide-admin-line text-left text-sm">
          <thead className="bg-admin-page text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Title</th>
              <th className="px-4 py-3 font-medium">Author</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Published</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-line">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  Loading blog posts…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No blog posts found. Click &ldquo;New Post&rdquo; to publish your first article.
                </td>
              </tr>
            ) : (
              items.map((post) => (
                <tr key={post.id} className="hover:bg-admin-page/50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-dark">{post.title}</div>
                    <div className="font-mono text-xs text-muted">/{post.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-muted">{post.author || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${post.status === 'published'
                        ? 'bg-success/10 text-success'
                        : 'bg-amber-100 text-amber-800'
                        }`}
                    >
                      {post.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(post)}
                        className="rounded-md border border-admin-line px-2.5 py-1 text-xs font-medium text-dark hover:bg-admin-page"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(post)}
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Blog Post"
        message={deleteTarget ? `Delete "${deleteTarget.title}" permanently?` : ''}
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <UnsavedChangesModal blocker={blocker} />
    </div>
  );
}
