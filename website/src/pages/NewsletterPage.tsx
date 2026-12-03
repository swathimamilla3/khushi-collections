import { errorText } from '@shared/api/client';
import { Breadcrumb } from '@shared/ui/Breadcrumb';
import { Button, buttonClass } from '@shared/ui/Button';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { confirmNewsletterToken, unsubscribeNewsletterToken } from '../api/content';
import { usePageTitle } from '../page-title';
import { paths } from '../route-map';

export function NewsletterPage({ mode }: { mode: 'confirm' | 'unsubscribe' }) {
  usePageTitle(mode === 'confirm' ? 'Confirm Newsletter Subscription' : 'Unsubscribe from Newsletter');
  const { hash, search } = useLocation();
  const token =
    new URLSearchParams(hash.replace(/^#/, '')).get('token') ??
    new URLSearchParams(search).get('token') ??
    '';
  const [doneMessage, setDoneMessage] = useState('');
  const [error, setError] = useState('');

  // Action runs ONLY on an explicit POST click so email scanners opening GET links cannot trigger it.
  const mutation = useMutation({
    mutationFn: () =>
      mode === 'confirm' ? confirmNewsletterToken(token) : unsubscribeNewsletterToken(token),
    onSuccess: (message) => {
      setDoneMessage(message);
      setError('');
    },
    onError: (err) => setError(errorText(err)),
  });

  return (
    <div className="page-container space-y-8 py-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: paths.home },
          { label: mode === 'confirm' ? 'Confirm subscription' : 'Unsubscribe' },
        ]}
      />

      <div className="mx-auto max-w-lg space-y-4 rounded-card border border-line bg-white p-6 text-center md:p-8">
        <h1 className="text-2xl font-semibold text-button">
          {mode === 'confirm' ? 'Confirm your newsletter subscription' : 'Unsubscribe from our newsletter'}
        </h1>

        {!token ? (
          <p role="alert" className="text-danger">
            This link is incomplete. Please open the full link from your email.
          </p>
        ) : doneMessage ? (
          <div className="space-y-4">
            <p role="status" className="text-success font-semibold">
              {doneMessage}
            </p>
            <Link to={paths.home} className={buttonClass('secondary')}>
              Back to home
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-muted">
              {mode === 'confirm'
                ? 'Click below to confirm your email address and start receiving updates.'
                : 'Click below to stop receiving newsletter emails from us.'}
            </p>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <Button onClick={() => mutation.mutate()} loading={mutation.isPending}>
              {mode === 'confirm' ? 'Confirm subscription' : 'Confirm unsubscribe'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
