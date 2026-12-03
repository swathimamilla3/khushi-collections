import { cx } from '@shared/cx';
import { Button } from '@shared/ui/Button';
import { Modal } from '@shared/ui/Dialog';
import { SafeImage } from '@shared/ui/SafeImage';
import { Play, ZoomIn } from 'lucide-react';
import { useState } from 'react';
import type { ImageData } from '../api/products';

interface Props {
  name: string;
  images: readonly ImageData[];
  /** Shown first. The parent remounts the gallery when it changes. */
  initialUrl: string | null;
  videoUrl: string | null;
}

export function Gallery({ name, images, initialUrl, videoUrl }: Props) {
  // Only files of this site play inline; other addresses open in a new tab, so no outside script runs.
  const ownVideo = videoUrl?.startsWith('/') ? videoUrl : null;
  const [index, setIndex] = useState(() => Math.max(0, images.findIndex((i) => i.url === initialUrl)));
  const [showVideo, setShowVideo] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const image = images[index];
  const alt = image?.alt || name;

  const thumb = 'size-18 shrink-0 overflow-hidden rounded-2xl border-2';
  return (
    <div>
      <div className="relative aspect-3/4 overflow-hidden rounded-card border border-line bg-white">
        {showVideo && ownVideo ? (
          <video src={ownVideo} controls preload="metadata" aria-label={`Video of ${name}`} className="size-full bg-footer object-contain">
            <track kind="captions" />
          </video>
        ) : (
          <>
            <SafeImage key={image?.url} src={image?.url} alt={alt} sizes="(min-width: 64rem) 50vw, 100vw" priority onFail={() => setFailedUrl(image?.url ?? null)} className="size-full object-cover" />
            {image && image.url !== failedUrl && (
              <button
                type="button"
                onClick={() => {
                  setEnlarged(false);
                  setZoomOpen(true);
                }}
                aria-label="Zoom image"
                className="absolute right-4 bottom-4 inline-flex size-11 items-center justify-center rounded-full bg-white text-button shadow-soft"
              >
                <ZoomIn aria-hidden />
              </button>
            )}
          </>
        )}
      </div>
      {(images.length > 1 || ownVideo) && (
        <ul aria-label="Product media" className="mt-4 flex gap-3 overflow-x-auto p-1">
          {images.map((item, i) => {
            const current = !showVideo && i === index;
            return (
              <li key={item.url}>
                <button
                  type="button"
                  aria-label={`Show image ${i + 1} of ${images.length}`}
                  aria-current={current}
                  onClick={() => {
                    setIndex(i);
                    setShowVideo(false);
                  }}
                  className={cx(thumb, current ? 'border-button' : 'border-line')}
                >
                  <SafeImage src={item.url} alt="" sizes="6rem" className="size-full object-cover" />
                </button>
              </li>
            );
          })}
          {ownVideo && (
            <li>
              <button
                type="button"
                aria-label="Show video"
                aria-current={showVideo}
                onClick={() => setShowVideo(true)}
                className={cx(thumb, 'inline-flex items-center justify-center bg-line', showVideo ? 'border-button' : 'border-line')}
              >
                <Play aria-hidden />
              </button>
            </li>
          )}
        </ul>
      )}
      {videoUrl && !ownVideo && (
        <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block underline">
          Watch the video (opens in a new tab)
        </a>
      )}
      <Modal wide open={zoomOpen} onClose={() => setZoomOpen(false)} title={name}>
        <Button variant="secondary" aria-pressed={enlarged} onClick={() => setEnlarged(!enlarged)}>
          {enlarged ? 'Fit to screen' : 'Enlarge'}
        </Button>
        <div
          // A scrollable region must be reachable by keyboard.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          role="region"
          aria-label="Zoomed image"
          className="mt-3 max-h-[65dvh] overflow-auto"
        >
          <SafeImage
            src={image?.url}
            alt={alt}
            sizes={enlarged ? '200vw' : '100vw'}
            eager
            className={enlarged ? 'w-[200%] max-w-none' : 'mx-auto max-h-[64dvh] w-full object-contain'}
          />
        </div>
      </Modal>
    </div>
  );
}
