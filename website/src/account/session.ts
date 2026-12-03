import { apiRequest, isRecord, noContent, setCsrfToken } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';
import { SESSION_KEY } from '@shared/api/query-client';
import { notifyTabs } from '../store/tabs';
import { clearGuest } from '../store/guest';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';

export const GENDERS = ['female', 'male', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

export interface Customer {
  phone: string;
  name: string;
  email: string;
  age: number | null;
  gender: Gender | null;
  hasPhoto: boolean;
}

export interface Session {
  customer: Customer | null;
  csrfToken: string | null;
}

export const SIGNED_OUT: Session = { customer: null, csrfToken: null };

function asGender(value: unknown): Gender {
  const gender = GENDERS.find((g) => g === value);
  if (!gender) throw unexpected();
  return gender;
}

function parseCustomer(data: unknown): Customer {
  const reader = new Reader(data);
  return {
    phone: reader.string('phone'),
    name: reader.string('name'),
    email: reader.string('email'),
    age: reader.nullable('age', () => reader.number('age')),
    gender: reader.nullable('gender', asGender),
    hasPhoto: reader.boolean('hasPhoto'),
  };
}

export function parseCustomerBody(data: unknown): Customer {
  return parseCustomer(isRecord(data) ? data.customer : undefined);
}

export function parseSession(data: unknown): Session {
  const reader = new Reader(data);
  return {
    customer: reader.nullable('customer', parseCustomer),
    csrfToken: reader.nullable('csrfToken', asString),
  };
}

const sessionQuery = queryOptions({
  queryKey: SESSION_KEY,
  queryFn: async ({ signal }) => {
    const session = await apiRequest('/auth/session', parseSession, { signal });
    setCsrfToken(session.csrfToken);
    return session;
  },
  staleTime: 60_000,
});

export const useSession = () => useQuery(sessionQuery);

/** Changes what the page knows about the session after the server changed it. */
export function useSessionUpdate() {
  const client = useQueryClient();
  return {
    set: async (session: Session) => {
      // An answer still on its way describes the session before.
      await client.cancelQueries({ queryKey: SESSION_KEY });
      setCsrfToken(session.csrfToken);
      client.setQueryData<Session>(SESSION_KEY, session);
      if (!session.customer) {
        client.removeQueries({ queryKey: ['account'] });
        // Nothing of this customer stays for the next person on the device.
        clearGuest();
      }
      notifyTabs('session');
    },
    customer: async (change: (customer: Customer) => Customer) => {
      await client.cancelQueries({ queryKey: SESSION_KEY });
      client.setQueryData<Session>(SESSION_KEY, (session) =>
        session?.customer ? { ...session, customer: change(session.customer) } : session,
      );
    },
    /** For requests outside the query cache: asks again who is signed in. */
    check: () => client.invalidateQueries({ queryKey: SESSION_KEY }),
  };
}

export const signOut = (everywhere: boolean) =>
  apiRequest(everywhere ? '/auth/sign-out-everywhere' : '/auth/sign-out', noContent, { method: 'POST' });
