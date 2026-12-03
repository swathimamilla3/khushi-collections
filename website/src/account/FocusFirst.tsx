import { type ReactNode, useEffect, useRef } from 'react';

/** Moves focus to the first field when a step of a dialog appears. */
export function FocusFirst({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
  }, []);
  return <div ref={ref}>{children}</div>;
}
