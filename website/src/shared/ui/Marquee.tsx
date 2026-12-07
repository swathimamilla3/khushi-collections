import { cx } from '@shared/cx';
import type { CSSProperties, ReactNode } from 'react';

/**
 * A strip whose content scrolls sideways forever. The children are rendered
 * twice inside one track; moving the track left by half its width lines the
 * second copy up exactly where the first began, so the loop never jumps.
 * It pauses on hover, and holds still for visitors who prefer reduced motion.
 */
export function Marquee({
  children,
  durationSeconds = 32,
  className,
  reverse = false,
}: {
  children: ReactNode;
  durationSeconds?: number;
  className?: string;
  reverse?: boolean;
}) {
  return (
    <div className={cx('group relative overflow-hidden', className)}>
      <div
        className="marquee-move flex w-max group-hover:[animation-play-state:paused]"
        style={{ '--marquee-duration': `${durationSeconds}s`, animationDirection: reverse ? 'reverse' : undefined } as CSSProperties}
      >
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden>
          {children}
        </div>
      </div>
    </div>
  );
}
