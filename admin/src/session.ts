import { devSession } from './fixtures/dev-session';

export interface AdminSession {
  name: string;
  signOut: () => Promise<void>;
}

/** Until S05 adds sign-in there is no session in production, so no sign out control is shown. */
export const adminSession: AdminSession | null = import.meta.env.DEV ? devSession : null;
