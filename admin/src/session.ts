import { apiRequest, isRecord, noContent, setCsrfToken } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';
import { SESSION_KEY } from '@shared/api/query-client';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';

export interface Admin {
  name: string;
  email: string;
  role: 'super-admin' | 'staff';
}

interface SessionState {
  admin: Admin | null;
  csrfToken: string | null;
}

/** What the header needs. */
export interface AdminSession {
  name: string;
  signOut: () => Promise<void>;
}

function parseAdmin(data: unknown): Admin {
  const reader = new Reader(data);
  const role = reader.string('role');
  if (role !== 'super-admin' && role !== 'staff') throw unexpected();
  return { name: reader.string('name'), email: reader.string('email'), role };
}

function parseSession(data: unknown): SessionState {
  if (!isRecord(data)) throw unexpected();
  const reader = new Reader(data);
  return { admin: reader.nullable('admin', parseAdmin), csrfToken: reader.nullable('csrfToken', asString) };
}

const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: async ({ signal }) => {
    const session = await apiRequest('/admin/auth/session', parseSession, { signal });
    setCsrfToken(session.csrfToken);
    return session;
  },
  staleTime: 60_000,
});

export const useAdminSession = () => useQuery(sessionQuery);

export function useAdminAuth() {
  const client = useQueryClient();
  const set = async (session: SessionState) => {
    // An answer still on its way describes the session before.
    await client.cancelQueries({ queryKey: SESSION_KEY });
    setCsrfToken(session.csrfToken);
    client.setQueryData<SessionState>(SESSION_KEY, session);
  };
  return {
    signIn: async (email: string, password: string) => {
      await set(await apiRequest('/admin/auth/sign-in', parseSession, { method: 'POST', body: { email, password } }));
    },
    signOut: async () => {
      try {
        await apiRequest('/admin/auth/sign-out', noContent, { method: 'POST' });
      } catch (error) {
        // It may already be over.
        void client.invalidateQueries({ queryKey: SESSION_KEY });
        throw error;
      }
      // Nothing this administrator loaded stays for the next one.
      client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'public-config' && queryKey[0] !== SESSION_KEY[0] });
      await set({ admin: null, csrfToken: null });
    },
  };
}
