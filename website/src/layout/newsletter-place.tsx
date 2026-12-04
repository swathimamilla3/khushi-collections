import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

/** How many newsletter sections the page shows: while one is there, the footer leaves out its own form. */
const Place = createContext<{ shown: number; add: () => () => void }>({ shown: 0, add: () => () => undefined });

export function NewsletterPlace({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(0);
  const [add] = useState(() => () => {
    setShown((n) => n + 1);
    return () => setShown((n) => n - 1);
  });
  return <Place value={{ shown, add }}>{children}</Place>;
}

/** Whether a newsletter section other than the footer's is on the page. */
export const useNewsletterShownElsewhere = () => useContext(Place).shown > 0;

/** Called by a newsletter section while it is shown. */
export function useNewsletterShown() {
  const { add } = useContext(Place);
  useEffect(() => add(), [add]);
}
