import type { ReactNode } from 'react';

export function Accordion({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
        {title}
        <span aria-hidden className="text-xl text-brown group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-4 text-muted">{children}</div>
    </details>
  );
}
