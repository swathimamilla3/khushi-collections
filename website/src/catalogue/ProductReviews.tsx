import { errorText } from '@shared/api/client';
import { cx } from '@shared/cx';
import { Badge } from '@shared/ui/Badge';
import { Button } from '@shared/ui/Button';
import { Input, Select, Textarea } from '@shared/ui/Field';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useSession } from '../account/session';
import { useWindow } from '../account/window-context';
import { fetchProductReviews, submitProductReview } from '../api/content';

export function ProductReviews({ slug }: { slug: string }) {
  const { data: session } = useSession();
  const windows = useWindow();
  const client = useQueryClient();

  const [page, setPage] = useState(1);
  const [rating, setRating] = useState('5');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState('');

  const reviewsQuery = useQuery({
    queryKey: ['product-reviews', slug, page],
    queryFn: ({ signal }) => fetchProductReviews(slug, page, signal),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      submitProductReview(slug, {
        rating: Number.parseInt(rating, 10),
        title: title.trim(),
        comment: comment.trim(),
      }),
    onSuccess: () => {
      setTitle('');
      setComment('');
      setFormError('');
      void client.invalidateQueries({ queryKey: ['product-reviews', slug] });
    },
    onError: (err) => setFormError(errorText(err)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (comment.trim().length < 5) {
      setFormError('Write at least 5 characters in your review.');
      return;
    }
    setFormError('');
    submitMutation.mutate();
  };

  if (reviewsQuery.isPending || reviewsQuery.isError) return null;

  return (
    <section aria-labelledby="reviews-heading" className="mt-12 space-y-6 border-t border-line pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="reviews-heading" className="text-2xl font-semibold text-button">
            Customer Reviews
          </h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted">
            <Star aria-hidden className={cx('size-4', reviewsQuery.data.rating.count > 0 ? 'fill-gold text-gold-deep' : 'text-muted')} />
            {reviewsQuery.data.rating.count > 0 ? (
              <span>
                {reviewsQuery.data.rating.average.toFixed(1)} out of 5 ({reviewsQuery.data.rating.count}{' '}
                {reviewsQuery.data.rating.count === 1 ? 'review' : 'reviews'})
              </span>
            ) : (
              <span>No ratings yet</span>
            )}
          </p>
        </div>
        {!session?.customer && (
          <Button variant="secondary" onClick={() => windows.signIn()}>
            Sign in to review
          </Button>
        )}
      </div>

      <>
          {reviewsQuery.data.myReview && (
            <div className="rounded-2xl border border-gold bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">Your review</p>
                <Badge tone="muted">{reviewsQuery.data.myReview.status}</Badge>
              </div>
              {reviewsQuery.data.myReview.title && (
                <p className="mt-1 font-semibold">{reviewsQuery.data.myReview.title}</p>
              )}
              <p className="mt-1 text-sm text-dark">{reviewsQuery.data.myReview.comment}</p>
            </div>
          )}

          {reviewsQuery.data.canReview && (
            <form onSubmit={handleSubmit} className="space-y-4 rounded-3xl border border-line bg-white p-6">
              <h3 className="text-lg font-semibold">Write a verified review</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Rating"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  options={[
                    { value: '5', label: '5 — Excellent' },
                    { value: '4', label: '4 — Good' },
                    { value: '3', label: '3 — Fair' },
                    { value: '2', label: '2 — Poor' },
                    { value: '1', label: '1 — Very poor' },
                  ]}
                />
                <Input
                  label="Headline (optional)"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <Textarea
                label="Your review"
                required
                rows={3}
                maxLength={2000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              {formError && (
                <p role="alert" className="text-sm text-danger">
                  {formError}
                </p>
              )}
              <Button type="submit" loading={submitMutation.isPending}>
                Submit review
              </Button>
            </form>
          )}

          {session?.customer && !reviewsQuery.data.canReview && !reviewsQuery.data.myReview && (
            <p className="text-sm text-muted">
              Only customers who have purchased this product can leave a review.
            </p>
          )}

          {reviewsQuery.data.items.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white/80 p-6 text-center">
              <Star aria-hidden className="mx-auto mb-2 size-6 text-gold-deep" />
              <p className="font-medium text-dark">No reviews yet — be the first</p>
              <p className="mt-1 text-sm text-muted">Share your thoughts after receiving this piece.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {reviewsQuery.data.items.map((rev) => (
                <article key={rev.id} className="rounded-2xl border border-line bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{rev.authorName}</p>
                    <p className="text-xs text-muted">
                      {rev.rating}/5 · {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  {rev.title && <h3 className="mt-1 font-semibold text-button">{rev.title}</h3>}
                  <p className="mt-2 whitespace-pre-line text-sm text-dark">{rev.comment}</p>
                </article>
              ))}
              {reviewsQuery.data.pageCount > 1 && (
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous reviews
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={page >= reviewsQuery.data.pageCount}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next reviews
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
    </section>
  );
}
