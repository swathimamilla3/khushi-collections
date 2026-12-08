import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError } from '@shared/api/client';
import { Button } from '@shared/ui/Button';
import { Input, Select, Textarea } from '@shared/ui/Field';
import { PageSummary } from '@shared/ui/Pagination';
import { HtmlField } from '../components/HtmlField';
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
  const [params, setParams] = useSearchParams();
  const statusFilter = (params.get('status') ?? '') as '' | BlogStatus;
  const search = params.get('search') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const updateParams = (updates: Record<string, string>, opts?: { replace?: boolean }) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in updates)) next.delete('page');
    setParams(next, opts);
  };

  const [items, setItems] = useState<AdminBlogPost[]>([]);
  const [total, setTotal] = useState(0);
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
      setTotal(res.total);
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
        <Button onClick={openNew}
        >
          New Post
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-admin-line bg-white p-4">
        <Input label="Search" type="search"
            value={search}
            placeholder="Title, slug, author, or tag…"
            onChange={(e) => updateParams({ search: e.target.value }, { replace: true })} />
        <Select label="Status" value={statusFilter}
            onChange={(e) => updateParams({ status: e.target.value })} options={[{ value: '', label: 'All statuses' }, { value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }]} />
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
              <Button onClick={() => {
                  markClean();
                  setForm(null);
                  void load();
                }}
              >
                Reload list
              </Button>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Title" required
                maxLength={160}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <Input label="Slug (optional)" maxLength={120}
                placeholder="auto-generated-from-title"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Input label="Author" maxLength={80}
                value={form.author}
                onChange={(e) => setForm({ ...form, author: e.target.value })} />
            <Input label="Tags (comma-separated)" placeholder="silk, weaving, care"
                value={form.tagsText}
                onChange={(e) => setForm({ ...form, tagsText: e.target.value })} />
            <Select label="Status" value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as BlogStatus })} options={[{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }]} />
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

          <Textarea label="Excerpt" rows={2}
              maxLength={400}
              value={form.excerpt}
              onChange={(e) => setForm({ ...form, excerpt: e.target.value })} />

          <HtmlField label="Body" rows={10}
              required
              maxLength={50000}
              value={form.bodyHtml}
              onChange={(value) => setForm({ ...form, bodyHtml: value })} />

          <div className="flex justify-end gap-2 border-t border-admin-line pt-4">
            <Button variant="secondary" onClick={() => {
                if (dirty && !window.confirm('Discard unsaved blog post changes?')) return;
                markClean();
                setForm(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save Post'}
            </Button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-admin-line bg-white">
        <table className="min-w-full divide-y divide-admin-line text-left text-sm">
          <thead className="bg-admin-page text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3 text-right font-medium">#</th>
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
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  Loading blog posts…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  No blog posts found. Click &ldquo;New Post&rdquo; to publish your first article.
                </td>
              </tr>
            ) : (
              items.map((post, i) => (
                <tr key={post.id} className="hover:bg-admin-page/50">
                  <td className="px-4 py-3 text-right text-muted tabular-nums">{(page - 1) * 20 + i + 1}</td>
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
                      <Button variant="secondary" onClick={() => openEdit(post)}
                      >
                        Edit
                      </Button>
                      <Button variant="secondary" onClick={() => setDeleteTarget(post)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageSummary page={page} pageCount={pageCount} shown={items.length} total={total} unit="posts" />
          {pageCount > 1 && (
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                Previous
              </Button>
              <Button variant="secondary" disabled={page >= pageCount}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                Next
              </Button>
            </div>
          )}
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
