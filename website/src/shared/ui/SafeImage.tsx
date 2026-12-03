import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { cx } from '../cx';

interface Props {
  src: string | null | undefined;
  alt: string;
  className?: string;
  eager?: boolean;
  /** For the largest picture in the first screen. */
  priority?: boolean;
  onFail?: () => void;
  onLoaded?: () => void;
}

/** Shows a neutral picture when there is no image or it cannot be loaded. */
export function SafeImage({ src, alt, className, eager = false, priority = false, onFail, onLoaded }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        className={cx('flex items-center justify-center bg-line text-brown', className)}
      >
        <ImageOff aria-hidden className="size-10 max-h-1/2 max-w-1/2" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      fetchPriority={priority ? 'high' : undefined}
      loading={eager || priority ? 'eager' : 'lazy'}
      onLoad={onLoaded}
      onError={() => {
        setFailed(src);
        onFail?.();
      }}
      className={className}
    />
  );
}
