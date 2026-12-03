import type { ButtonHTMLAttributes } from 'react';
import { cx } from '../cx';

type Variant = 'primary' | 'secondary' | 'gold';

const variants: Record<Variant, string> = {
  primary: 'bg-button text-white hover:bg-dark',
  secondary: 'border border-brown bg-white text-button hover:bg-cream',
  gold: 'bg-gold text-footer hover:bg-line',
};

/** Also used by links that look like buttons. */
export const buttonClass = (variant: Variant = 'primary') =>
  cx(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 py-2 text-center font-semibold transition-colors',
    variants[variant],
  );

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
}

export function Button({ variant, loading = false, disabled, className, type, ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type ?? 'button'}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={cx(buttonClass(variant), 'disabled:cursor-not-allowed disabled:opacity-60', className)}
    />
  );
}
