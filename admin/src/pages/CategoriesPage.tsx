import { ApiError, errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Checkbox, Input, Select } from '@shared/ui/Field';
import { SafeImage } from '@shared/ui/SafeImage';
import { PageSummary } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import {
  type AdminCategory,
  type CategoryLevel,
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminCategories,
  updateAdminCategory,
} from '../api/catalogue';
import { ConfirmModal } from '../components/ConfirmModal';
import { ImageUploadField } from '../components/ImageUploadField';
import { NotFoundPage } from './NotFoundPage';

const LEVEL_INFO: Record<
  CategoryLevel,
  { title: string; singular: string; parentLevel: CategoryLevel | null; parentLabel: string }
> = {
  main: { title: 'Main Categories', singular: 'Main category', parentLevel: null, parentLabel: '' },
  sub: { title: 'Sub Categories', singular: 'Sub category', parentLevel: 'main', parentLabel: 'Main category' },
  child: { title: 'Child Categories', singular: 'Child category', parentLevel: 'sub', parentLabel: 'Sub category' },
};

interface CategoryFormState {
  name: string;
  slug: string;
  parent: string;
  order: string;
  active: boolean;
  image: string;
  imagePublicId: string;
  mobileBanner: string;
  mobileBannerPublicId: string;
  badge: string;
  offerText: string;
}

const emptyForm = (defaultParent = ''): CategoryFormState => ({
  name: '',
  slug: '',
  parent: defaultParent,
  order: '0',
  active: true,
  image: '',
  imagePublicId: '',
  mobileBanner: '',
  mobileBannerPublicId: '',
  badge: '',
  offerText: '',
});

const formFromCategory = (c: AdminCategory): CategoryFormState => ({
  name: c.name,
  slug: c.slug,
  parent: c.parent ?? '',
  order: String(c.order),
  active: c.active,
  image: c.image ?? '',
  imagePublicId: c.imagePublicId ?? '',
  mobileBanner: c.mobileBanner ?? '',
  mobileBannerPublicId: c.mobileBannerPublicId ?? '',
  badge: c.badge ?? '',
  offerText: c.offerText ?? '',
});

export function CategoriesPage() {
  const { level: rawLevel } = useParams();
  if (rawLevel !== 'main' && rawLevel !== 'sub' && rawLevel !== 'child') {
    return <NotFoundPage />;
  }
  return <CategoryManager key={rawLevel} level={rawLevel} />;
}

function CategoryManager({ level }: { level: CategoryLevel }) {
  const info = LEVEL_INFO[level];
  const toast = useToast();
  const client = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [parentFilter, setParentFilter] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CategoryFormState>(emptyForm());
  const [baseline, setBaseline] = useState<string>('');
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<AdminCategory | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin-categories', level, search],
    queryFn: ({ signal }) => fetchAdminCategories({ level, ...(search ? { search } : {}) }, signal),
  });

  const parentQuery = useQuery({
    queryKey: ['admin-categories', info.parentLevel],
    enabled: info.parentLevel !== null,
    queryFn: ({ signal }) => fetchAdminCategories({ level: info.parentLevel! }, signal),
  });

  const modalDirty = useMemo(() => modalOpen && JSON.stringify(form) !== baseline, [modalOpen, form, baseline]);

  const openCreate = () => {
    const initial = emptyForm(parentQuery.data?.[0]?.id ?? '');
    setEditing(null);
    setForm(initial);
    setBaseline(JSON.stringify(initial));
    setFormError('');
    setDiscardConfirm(false);
    setModalOpen(true);
  };

  const openEdit = (category: AdminCategory) => {
    const initial = formFromCategory(category);
    setEditing(category);
    setForm(initial);
    setBaseline(JSON.stringify(initial));
    setFormError('');
    setDiscardConfirm(false);
    setModalOpen(true);
  };

  const requestCloseModal = () => {
    if (saveMutation.isPending) return;
    if (modalDirty) {
      setDiscardConfirm(true);
      return;
    }
    setModalOpen(false);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const orderNum = Number.parseInt(form.order, 10);
      if (!form.name.trim()) throw new Error('Category name is required.');
      if (info.parentLevel && !form.parent) throw new Error(`Choose a ${info.parentLabel.toLowerCase()}.`);
      if (!Number.isInteger(orderNum) || orderNum < 0 || orderNum > 10_000) {
        throw new Error('Order must be a whole number from 0 to 10,000.');
      }
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        level,
        parent: info.parentLevel ? form.parent : null,
        order: orderNum,
        active: form.active,
        ...(form.image ? { image: form.image } : {}),
        ...(form.imagePublicId ? { imagePublicId: form.imagePublicId } : {}),
        ...(form.mobileBanner ? { mobileBanner: form.mobileBanner } : {}),
        ...(form.mobileBannerPublicId ? { mobileBannerPublicId: form.mobileBannerPublicId } : {}),
        ...(form.badge.trim() ? { badge: form.badge.trim() } : {}),
        ...(form.offerText.trim() ? { offerText: form.offerText.trim() } : {}),
        ...(editing ? { revision: editing.revision } : {}),
      };
      return editing ? updateAdminCategory(editing.id, payload) : createAdminCategory(payload);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-categories'] });
      setModalOpen(false);
      setDiscardConfirm(false);
      toast(editing ? 'Category updated.' : 'Category created.', 'success');
    },
    onError: (err) => {
      if (err instanceof ApiError) setFormError(err.message);
      else if (err instanceof Error) setFormError(err.message);
      else setFormError(errorText(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCategory(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-categories'] });
      setConfirmDelete(null);
      setDeleteError('');
      toast('Category deleted.', 'success');
    },
    onError: (err) => setDeleteError(errorText(err)),
  });

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  const parentOptions = (parentQuery.data ?? []).map((p) => ({ value: p.id, label: p.name }));
  const inUseCount = confirmDelete ? confirmDelete.childCount + confirmDelete.productCount : 0;

  const PER_PAGE = 20;
  const filtered = useMemo(
    () =>
      (listQuery.data ?? []).filter((c) => {
        if (statusFilter === 'active' && !c.active) return false;
        if (statusFilter === 'inactive' && c.active) return false;
        if (info.parentLevel && parentFilter && c.parent !== parentFilter) return false;
        return true;
      }),
    [listQuery.data, statusFilter, parentFilter, info.parentLevel],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PER_PAGE));

  // Any filter change starts the list again from the first page.
  const filterKey = `${search}|${statusFilter}|${parentFilter}`;
  const [syncedKey, setSyncedKey] = useState(filterKey);
  if (syncedKey !== filterKey) {
    setSyncedKey(filterKey);
    setPage(1);
  }
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{info.title}</h1>
        </div>
        <Button onClick={openCreate}>Add category</Button>
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3 rounded-2xl border border-admin-line bg-white p-4">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            label="Search categories"
            placeholder="Name or slug"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-44">
          <Select
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
          />
        </div>
        {info.parentLevel && (
          <div className="w-full sm:w-56">
            <Select
              label={info.parentLabel}
              value={parentFilter}
              onChange={(e) => setParentFilter(e.target.value)}
              options={[{ value: '', label: `All ${info.parentLabel.toLowerCase()}s` }, ...parentOptions]}
            />
          </div>
        )}
        {(search || statusFilter || parentFilter) && (
          <Button
            variant="secondary"
            onClick={() => {
              setSearchInput('');
              setSearch('');
              setStatusFilter('');
              setParentFilter('');
            }}
          >
            Clear
          </Button>
        )}
        <Button type="submit">Search</Button>
      </form>

      {listQuery.isPending ? (
        <div aria-busy="true" aria-label="Loading categories" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : listQuery.isError ? (
        <ErrorState
          title="Could not load categories"
          message={errorText(listQuery.error)}
          actionLabel="Try again"
          onAction={() => void listQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState
            title={search || statusFilter || parentFilter ? 'No matching categories' : `No ${info.title.toLowerCase()} yet`}
            message={
              search || statusFilter || parentFilter
                ? 'Try different search terms or filters.'
                : `Create your first ${info.singular.toLowerCase()} to organise products.`
            }
            action={<Button onClick={openCreate}>Add category</Button>}
          />
        </div>
      ) : (
        <>
          <PageSummary page={safePage} pageCount={pageCount} shown={pageItems.length} total={filtered.length} unit="categories" />
          <div className="space-y-3 lg:hidden">
            {pageItems.map((item, i) => (
              <article key={item.id} className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
                <div className="flex items-start gap-3">
                  <span className="shrink-0 pt-1 text-xs font-semibold text-muted tabular-nums">
                    {(safePage - 1) * PER_PAGE + i + 1}.
                  </span>
                  <SafeImage
                    src={item.image}
                    alt={item.name}
                    className="size-14 shrink-0 rounded-xl border border-admin-line object-cover"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{item.name}</h2>
                      <Badge tone={item.active ? 'gold' : 'muted'}>{item.active ? 'Active' : 'Hidden'}</Badge>
                    </div>
                    <p className="text-xs text-muted">
                      /{item.slug}
                      {item.parentName ? ` · Parent: ${item.parentName}` : ''}
                    </p>
                    <p className="text-xs text-muted">
                      Sort: {item.order} · {item.childCount} sub · {item.productCount} products
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => openEdit(item)}>
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDeleteError('');
                      setConfirmDelete(item);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-admin-line bg-white lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-admin-line bg-admin-page/60 text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3 text-right">#</th>
                  <th className="px-4 py-3">Category</th>
                  {info.parentLevel && <th className="px-4 py-3">{info.parentLabel}</th>}
                  <th className="px-4 py-3">Sort</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">In use</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-admin-line">
                {pageItems.map((item, i) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 text-right text-muted tabular-nums">{(safePage - 1) * PER_PAGE + i + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={item.image}
                          alt={item.name}
                          className="size-10 shrink-0 rounded-lg border border-admin-line object-cover"
                        />
                        <div>
                          <p className="font-semibold">{item.name}</p>
                          <p className="text-xs text-muted">/{item.slug}</p>
                        </div>
                      </div>
                    </td>
                    {info.parentLevel && <td className="px-4 py-3 text-muted">{item.parentName ?? '—'}</td>}
                    <td className="px-4 py-3">{item.order}</td>
                    <td className="px-4 py-3">
                      <Badge tone={item.active ? 'gold' : 'muted'}>{item.active ? 'Active' : 'Hidden'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {item.childCount} sub, {item.productCount} products
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded-full border border-brown px-3 py-1.5 text-xs font-semibold text-button hover:bg-cream"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError('');
                            setConfirmDelete(item);
                          }}
                          className="rounded-full border border-danger px-3 py-1.5 text-xs font-semibold text-danger hover:bg-cream"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-3">
              <PageSummary page={safePage} pageCount={pageCount} shown={pageItems.length} total={filtered.length} unit="categories" />
              <div className="flex gap-2">
                <Button variant="secondary" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <Button variant="secondary" disabled={safePage >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={requestCloseModal}
        title={editing ? `Edit ${info.singular.toLowerCase()}` : `New ${info.singular.toLowerCase()}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          {discardConfirm && (
            <div role="alert" className="space-y-2 rounded-xl border border-danger bg-white p-3 text-sm">
              <p className="font-semibold text-danger">Discard unsaved changes?</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setDiscardConfirm(false)}>
                  Keep editing
                </Button>
                <Button
                  onClick={() => {
                    setDiscardConfirm(false);
                    setModalOpen(false);
                  }}
                >
                  Discard changes
                </Button>
              </div>
            </div>
          )}

          <Input
            label="Name"
            required
            maxLength={80}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Slug"
            hint="Leave empty to generate from the name."
            maxLength={120}
            value={form.slug}
            onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
          />
          {info.parentLevel && (
            <Select
              label={info.parentLabel}
              value={form.parent}
              onChange={(e) => setForm((f) => ({ ...f, parent: e.target.value }))}
              options={
                parentOptions.length > 0
                  ? parentOptions
                  : [{ value: '', label: `No ${info.parentLabel.toLowerCase()} available` }]
              }
            />
          )}
          <Input
            label="Display order"
            type="number"
            min="0"
            max="10000"
            value={form.order}
            onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Offer tag / badge"
              hint="Optional pill over card image (e.g. FLAT 20% OFF)."
              maxLength={40}
              value={form.badge}
              onChange={(e) => setForm((f) => ({ ...f, badge: e.target.value }))}
            />
            <Input
              label="Offer subtitle"
              hint="Optional line below category name."
              maxLength={80}
              value={form.offerText}
              onChange={(e) => setForm((f) => ({ ...f, offerText: e.target.value }))}
            />
          </div>
          <Checkbox
            label="Active (visible in store)"
            checked={form.active}
            onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
          />
          <ImageUploadField
            label="Category image"
            url={form.image}
            alt={form.name}
            onUploaded={({ url, publicId }) => setForm((f) => ({ ...f, image: url, imagePublicId: publicId }))}
            onRemove={() => setForm((f) => ({ ...f, image: '', imagePublicId: '' }))}
          />
          <ImageUploadField
            label="Mobile banner"
            url={form.mobileBanner}
            alt={form.name}
            onUploaded={({ url, publicId }) =>
              setForm((f) => ({ ...f, mobileBanner: url, mobileBannerPublicId: publicId }))
            }
            onRemove={() => setForm((f) => ({ ...f, mobileBanner: '', mobileBannerPublicId: '' }))}
          />

          {formError && (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={requestCloseModal} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              Save category
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete category"
        message={
          confirmDelete
            ? inUseCount > 0
              ? `"${confirmDelete.name}" cannot be deleted because it has ${confirmDelete.childCount} subcategories and ${confirmDelete.productCount} products.`
              : `Delete "${confirmDelete.name}"? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete category"
        busy={deleteMutation.isPending}
        disabled={inUseCount > 0}
        error={deleteError}
        onConfirm={() => {
          if (confirmDelete && inUseCount === 0) deleteMutation.mutate(confirmDelete.id);
        }}
        onCancel={() => {
          setConfirmDelete(null);
          setDeleteError('');
        }}
      />
    </div>
  );
}
