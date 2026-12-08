import { ApiError, errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import {
  type AdminAttribute,
  createAdminAttribute,
  deleteAdminAttribute,
  fetchAdminAttributes,
  updateAdminAttribute,
} from '../api/catalogue';
import { ConfirmModal } from '../components/ConfirmModal';

interface AttributeFormState {
  name: string;
  values: string[];
}

export function AttributesPage() {
  const toast = useToast();
  const client = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'name' | 'values'>('name');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAttribute | null>(null);
  const [form, setForm] = useState<AttributeFormState>({ name: '', values: [] });
  const [baseline, setBaseline] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<AdminAttribute | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin-attributes', search],
    queryFn: ({ signal }) => fetchAdminAttributes(search || undefined, signal),
  });

  const PER_PAGE = 20;
  const sorted = useMemo(() => {
    const list = [...(listQuery.data ?? [])];
    list.sort((a, b) =>
      sort === 'values' ? b.values.length - a.values.length || a.name.localeCompare(b.name) : a.name.localeCompare(b.name),
    );
    return list;
  }, [listQuery.data, sort]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
  const resetKey = `${search}|${sort}`;
  const [syncedKey, setSyncedKey] = useState(resetKey);
  if (syncedKey !== resetKey) {
    setSyncedKey(resetKey);
    setPage(1);
  }
  const safePage = Math.min(page, pageCount);
  const pageItems = sorted.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const modalDirty = useMemo(() => modalOpen && JSON.stringify(form) !== baseline, [modalOpen, form, baseline]);

  const openCreate = () => {
    const initial = { name: '', values: [] };
    setEditing(null);
    setForm(initial);
    setBaseline(JSON.stringify(initial));
    setValueInput('');
    setFormError('');
    setDiscardConfirm(false);
    setModalOpen(true);
  };

  const openEdit = (attr: AdminAttribute) => {
    const initial = { name: attr.name, values: [...attr.values] };
    setEditing(attr);
    setForm(initial);
    setBaseline(JSON.stringify(initial));
    setValueInput('');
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

  const addValuesFromInput = () => {
    const parts = valueInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((prev) => {
      const seen = new Set(prev.values.map((v) => v.toLowerCase()));
      const next = [...prev.values];
      for (const part of parts) {
        if (!seen.has(part.toLowerCase())) {
          seen.add(part.toLowerCase());
          next.push(part);
        }
      }
      return { ...prev, values: next };
    });
    setValueInput('');
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error('Attribute name is required.');
      const pendingParts = valueInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const seen = new Set(form.values.map((v) => v.toLowerCase()));
      const values = [...form.values];
      for (const part of pendingParts) {
        if (!seen.has(part.toLowerCase())) {
          seen.add(part.toLowerCase());
          values.push(part);
        }
      }
      return editing
        ? updateAdminAttribute(editing.id, { name: form.name.trim(), values, revision: editing.revision })
        : createAdminAttribute({ name: form.name.trim(), values });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-attributes'] });
      setModalOpen(false);
      setDiscardConfirm(false);
      toast(editing ? 'Attribute updated.' : 'Attribute created.', 'success');
    },
    onError: (err) => {
      if (err instanceof ApiError) setFormError(err.message);
      else if (err instanceof Error) setFormError(err.message);
      else setFormError(errorText(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminAttribute(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-attributes'] });
      setConfirmDelete(null);
      setDeleteError('');
      toast('Attribute deleted.', 'success');
    },
    onError: (err) => setDeleteError(errorText(err)),
  });

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Attributes</h1>
        </div>
        <Button onClick={openCreate}>Add attribute</Button>
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3 rounded-2xl border border-admin-line bg-white p-4">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            label="Search attributes"
            placeholder="e.g. Colour, Size"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            label="Sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as 'name' | 'values')}
            options={[
              { value: 'name', label: 'Name A–Z' },
              { value: 'values', label: 'Most values' },
            ]}
          />
        </div>
        {search && (
          <Button
            variant="secondary"
            onClick={() => {
              setSearchInput('');
              setSearch('');
            }}
          >
            Clear
          </Button>
        )}
        <Button type="submit">Search</Button>
      </form>

      {listQuery.isPending ? (
        <div aria-busy="true" aria-label="Loading attributes" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : listQuery.isError ? (
        <ErrorState
          title="Could not load attributes"
          message={errorText(listQuery.error)}
          actionLabel="Try again"
          onAction={() => void listQuery.refetch()}
        />
      ) : listQuery.data.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState
            title={search ? 'No matching attributes' : 'No attributes yet'}
            message={
              search
                ? 'Try a different search term.'
                : 'Add attributes such as Colour or Size for quick variant generation.'
            }
            action={<Button onClick={openCreate}>Add attribute</Button>}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <PageSummary page={safePage} pageCount={pageCount} shown={pageItems.length} total={sorted.length} unit="attributes" />
          <div className="grid gap-4 md:grid-cols-2">
          {pageItems.map((item, i) => (
            <article key={item.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-admin-line bg-white p-4">
              <div className="space-y-2">
                <h2 className="text-lg font-semibold">
                  <span className="mr-1.5 text-sm font-semibold text-muted tabular-nums">{(safePage - 1) * PER_PAGE + i + 1}.</span>
                  {item.name}
                </h2>
                {item.values.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {item.values.map((val) => (
                      <Badge key={val} tone="muted">
                        {val}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted">No values added yet.</p>
                )}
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
          {pageCount > 1 && (
            <div className="flex items-center justify-end gap-2">
              <Button variant="secondary" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Button>
              <Button variant="secondary" disabled={safePage >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={requestCloseModal}
        title={editing ? 'Edit attribute' : 'New attribute'}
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
            label="Attribute name"
            required
            maxLength={60}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="Add values"
                  hint="Enter one value or several separated by commas."
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addValuesFromInput();
                    }
                  }}
                />
              </div>
              <Button variant="secondary" onClick={addValuesFromInput}>
                Add
              </Button>
            </div>
            {form.values.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {form.values.map((val) => (
                  <span
                    key={val}
                    className="inline-flex items-center gap-1 rounded-full bg-line px-3 py-1 text-xs font-semibold text-dark"
                  >
                    {val}
                    <button
                      type="button"
                      aria-label={`Remove ${val}`}
                      onClick={() =>
                        setForm((f) => ({ ...f, values: f.values.filter((v) => v !== val) }))
                      }
                      className="rounded-full p-0.5 hover:bg-white/60"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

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
              Save attribute
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete attribute"
        message={confirmDelete ? `Delete "${confirmDelete.name}"? Existing products are unaffected.` : ''}
        confirmLabel="Delete attribute"
        busy={deleteMutation.isPending}
        error={deleteError}
        onConfirm={() => {
          if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
        }}
        onCancel={() => {
          setConfirmDelete(null);
          setDeleteError('');
        }}
      />
    </div>
  );
}
