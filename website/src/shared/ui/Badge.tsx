import type { ReactNode } from 'react';
import { cx } from '../cx';

const tones = {
  gold: 'bg-gold text-footer',
  dark: 'bg-button text-white',
  muted: 'bg-line text-dark',
};

export function Badge({ tone = 'gold', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cx('inline-block rounded-full px-3 py-1 text-xs font-semibold', tones[tone])}>
      {children}
    </span>
  );
}
