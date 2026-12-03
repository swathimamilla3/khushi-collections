import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../cx';

export const iconButtonClass =
  'relative inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
}

export function IconButton({ label, className, ...rest }: Props) {
  return (
    <button {...rest} type="button" aria-label={label} className={cx(iconButtonClass, className)} />
  );
}
