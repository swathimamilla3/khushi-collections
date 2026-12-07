import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  title,
  message,
  action,
  icon,
}: {
  title: string;
  message: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-line bg-white/75 px-6 py-12 text-center shadow-soft">
      <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full border border-gold/50 bg-[#F5EFE4] text-button shadow-xs">
        {icon ?? <Sparkles aria-hidden className="size-6" />}
      </div>
      <h2 className="font-heading text-xl font-semibold text-dark">{title}</h2>
      <p className="mt-2 text-sm text-muted">{message}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
