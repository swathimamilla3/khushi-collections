import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { cx } from '../cx';

/** How uploaded pictures are addressed. Every width is made and kept by the picture service. */
const RESIZABLE = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/f_auto,q_auto,c_limit,)w_1200(\/.+)$/;
const WIDTHS = [160, 320, 480, 720, 960, 1200];

function sizesOf(src: string) {
  const [, before, after] = RESIZABLE.exec(src) ?? [];
  return before && after ? WIDTHS.map((w) => `${before}w_${w}${after} ${w}w`).join(', ') : undefined;
}

interface Props {
  src: string | null | undefined;
  alt: string;
  className?: string;
  /** How wide it is shown, as in an img element. */
  sizes?: string;
  eager?: boolean;
  /** For the largest picture in the first screen. */
  priority?: boolean;
  onFail?: () => void;
  onLoaded?: () => void;
}

/** Shows a neutral picture when there is no image or it cannot be loaded. */
export function SafeImage({ src, alt, className, sizes = '100vw', eager = false, priority = false, onFail, onLoaded }: Props) {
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
  const srcSet = sizesOf(src);
  return (
    <img
      // Before src, so that only one is loaded.
      sizes={srcSet && sizes}
      srcSet={srcSet}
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
