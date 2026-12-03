import { cx } from '../cx';

/** Decorative block: the region that owns it announces the loading state. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('block animate-pulse rounded-xl bg-line', className)} />;
}
