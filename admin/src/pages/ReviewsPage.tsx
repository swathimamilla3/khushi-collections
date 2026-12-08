import { errorText } from '@shared/api/client';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { EmptyState } from '@shared/ui/EmptyState';
import { ErrorState } from '@shared/ui/ErrorState';
import { Input, Select } from '@shared/ui/Field';
import { PageSummary, Pagination } from '@shared/ui/Pagination';
import { Skeleton } from '@shared/ui/Skeleton';
import { useToast } from '@shared/ui/toast-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  type AdminReviewItem,
  approveAdminReview,
  deleteAdminReview,
  fetchAdminReviews,
  rejectAdminReview,
  type ReviewStatus,
} from '../api/support';
import { ConfirmModal } from '../components/ConfirmModal';

const STATUS_TONE: Record<ReviewStatus, 'gold' | 'dark' | 'muted'> = {
  approved: 'gold',
  pending: 'muted',
  rejected: 'dark',
};

export function ReviewsPage() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const client = useQueryClient();

  const status = params.get('status') ?? 'pending';
  const rating = params.get('rating') ?? '';
  const search = params.get('search') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const [draftSearch, setDraftSearch] = useState(search);
  const [confirmDelete, setConfirmDelete] = useState<AdminReviewItem | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const query = useQuery({
    queryKey: ['admin-reviews', { status: status === 'all' ? '' : status, rating, search, page }],
    queryFn: ({ signal }) =>
      fetchAdminReviews(
        {
          ...(status && status !== 'all' ? { status } : {}),
          ...(rating ? { rating } : {}),
          ...(search ? { search } : {}),
          page,
        },
        signal,
      ),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => approveAdminReview(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-reviews'] });
      toast('Review approved.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => rejectAdminReview(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin-reviews'] });
      toast('Review rejected.', 'success');
    },
    onError: (err) => toast(errorText(err), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminReview(id),
    onSuccess: () => {
      setConfirmDelete(null);
      setDeleteError('');
      void client.invalidateQueries({ queryKey: ['admin-reviews'] });
      toast('Review deleted.', 'success');
    },
    onError: (err) => setDeleteError(errorText(err)),
  });

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(params);
    if (draftSearch.trim()) next.set('search', draftSearch.trim());
    else next.delete('search');
    next.delete('page');
    setParams(next);
  };

  const hrefFor = (nextPage: number) => {
    const sp = new URLSearchParams(params);
    if (nextPage <= 1) sp.delete('page');
    else sp.set('page', String(nextPage));
    const qs = sp.toString();
    return qs ? `/reviews?${qs}` : '/reviews';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Reviews Moderation</h1>
      </div>

      <form onSubmit={applySearch} className="flex flex-wrap items-end gap-4 rounded-2xl border border-admin-line bg-white p-4">
        <div className="w-full sm:w-48">
          <Select
            label="Status"
            value={status}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              next.set('status', e.target.value);
              next.delete('page');
              setParams(next);
            }}
            options={[
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'all', label: 'All reviews' },
            ]}
          />
        </div>
        <div className="w-full sm:w-44">
          <Select
            label="Rating"
            value={rating}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) next.set('rating', e.target.value);
              else next.delete('rating');
              next.delete('page');
              setParams(next);
            }}
            options={[
              { value: '', label: 'All ratings' },
              { value: '5', label: '5 ★' },
              { value: '4', label: '4 ★' },
              { value: '3', label: '3 ★' },
              { value: '2', label: '2 ★' },
              { value: '1', label: '1 ★' },
            ]}
          />
        </div>
        <div className="min-w-0 flex-1">
          <Input
            label="Search"
            placeholder="Author, title, comment"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
        </div>
        <Button type="submit">Search</Button>
      </form>

      {query.isPending ? (
        <div aria-busy="true" aria-label="Loading reviews" className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load reviews"
          message={errorText(query.error)}
          actionLabel="Try again"
          onAction={() => void query.refetch()}
        />
      ) : query.data.items.length === 0 ? (
        <div className="rounded-2xl border border-admin-line bg-white p-6">
          <EmptyState title="No reviews found" message="There are no reviews matching this filter." />
        </div>
      ) : (
        <div className="space-y-4">
          <PageSummary
            page={query.data.page}
            pageCount={query.data.pageCount}
            shown={query.data.items.length}
            total={query.data.total}
            unit="reviews"
          />
          {query.data.items.map((item, i) => (
            <article key={item.id} className="space-y-3 rounded-2xl border border-admin-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    <span className="mr-1.5 text-sm font-semibold text-muted tabular-nums">{(query.data.page - 1) * 20 + i + 1}.</span>
                    {item.productName}
                  </p>
                  <p className="text-xs text-muted">
                    {item.authorName} · {item.rating}/5 · {new Date(item.createdAt).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
              </div>
              {item.title && <p className="font-semibold text-sm">{item.title}</p>}
              <p className="whitespace-pre-line text-sm text-dark">{item.comment}</p>
              <div className="flex flex-wrap gap-2">
                {item.status !== 'approved' && (
                  <Button
                    variant="secondary"
                    onClick={() => approveMutation.mutate(item.id)}
                    loading={approveMutation.isPending && approveMutation.variables === item.id}
                  >
                    Approve
                  </Button>
                )}
                {item.status !== 'rejected' && (
                  <Button
                    variant="secondary"
                    onClick={() => rejectMutation.mutate(item.id)}
                    loading={rejectMutation.isPending && rejectMutation.variables === item.id}
                  >
                    Reject
                  </Button>
                )}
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
          <Pagination page={query.data.page} pageCount={query.data.pageCount} hrefFor={hrefFor} />
        </div>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title="Delete review"
        message={confirmDelete ? `Delete review by "${confirmDelete.authorName}"?` : ''}
        confirmLabel="Delete review"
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
