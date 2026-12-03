import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './client';

export const SESSION_KEY = ['session'] as const;

/** The session ended elsewhere, or belongs to another account than this page thinks. */
const isSessionError = (error: Error) =>
  error instanceof ApiError && (error.code === 'SIGNED_OUT' || error.code === 'CSRF_REFUSED');

export function createQueryClient() {
  const onError = (error: Error) => {
    if (isSessionError(error)) void client.invalidateQueries({ queryKey: SESSION_KEY });
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // Client errors will not succeed on a second try.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
  return client;
}
