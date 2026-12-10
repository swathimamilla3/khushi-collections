import { apiRequest, setCsrfToken } from '@shared/api/client';
import { SESSION_KEY } from '@shared/api/query-client';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import {
  parseSession,
  type RegistrationInput,
  registerStore,
  type SessionState,
  signInStore,
  signOutStore,
} from './api/store';

const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: async ({ signal }) => {
    const session = await apiRequest('/vendor/auth/session', parseSession, { signal });
    setCsrfToken(session.csrfToken);
    return session;
  },
  staleTime: 60_000,
});

export const useVendorSession = () => useQuery(sessionQuery);

/** The slug-scoped base of every in-app link, e.g. `/sri-vinayaka-collections`. Empty before the slug is known. */
export function useVendorBase(): string {
  const { slug } = useParams();
  return slug ? `/${slug}` : '';
}

export function useVendorAuth() {
  const client = useQueryClient();
  const set = async (session: SessionState) => {
    await client.cancelQueries({ queryKey: SESSION_KEY });
    setCsrfToken(session.csrfToken);
    client.setQueryData<SessionState>(SESSION_KEY, session);
  };
  return {
    signIn: async (email: string, password: string) => {
      await set(await signInStore(email, password));
    },
    register: async (input: RegistrationInput) => {
      await set(await registerStore(input));
    },
    signOut: async () => {
      try {
        await signOutStore();
      } catch (error) {
        void client.invalidateQueries({ queryKey: SESSION_KEY });
        throw error;
      }
      client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== SESSION_KEY[0] });
      await set({ store: null, csrfToken: null });
    },
  };
}
