import { createContext, type ReactNode, useContext } from 'react';

export interface Windows {
  /** Opens sign-in over the current page. */
  signIn: () => void;
  show: (title: string, content: ReactNode) => void;
  close: () => void;
}

export const WindowContext = createContext<Windows | null>(null);

export function useWindow(): Windows {
  const value = useContext(WindowContext);
  if (!value) throw new Error('useWindow needs a SignInProvider');
  return value;
}
