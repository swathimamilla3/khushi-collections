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

/** Shows a branded placeholder when there is no image or it cannot be loaded. */
export function SafeImage({ src, alt, className, sizes = '100vw', eager = false, priority = false, onFail, onLoaded }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        className={cx(
          '@container flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-[#F5EFE4] p-2 text-center text-brown/75 select-none',
          className,
        )}
      >
        <img
          src={`${import.meta.env.BASE_URL}images/brand-logo.webp`}
          alt=""
          aria-hidden
          className="size-14 max-h-[70%] max-w-[70%] rounded-full border border-gold/45 object-cover opacity-85 shadow-xs"
        />
        <span className="hidden font-heading text-[10px] tracking-[0.18em] uppercase text-brown/70 @[8rem]:inline">
          Khushi Collections
        </span>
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
