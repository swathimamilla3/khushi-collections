import type { SocialNetwork, StoreData } from '../store-data';

const networks: readonly { key: SocialNetwork; label: string; path: string }[] = [
  { key: 'instagram', label: 'Instagram', path: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm5 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm5-1.5v.01' },
  { key: 'youtube', label: 'YouTube', path: 'M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Zm5 4v6l5-3Z' },
  { key: 'whatsapp', label: 'WhatsApp', path: 'M4 20l1.2-4A8.5 8.5 0 1 1 8.500 19Zm5-11c0 4 2.500 6 5.500 6l1-1.500-2-1-1 .8c-1-.4-1.600-1-2-2l.8-1-1-2Z' },
];

/** Only in the footer: a fixed place would cover the phone's Add to Bag bar, the bag and dialogs. */
export function SocialLinks({ social }: { social: StoreData['social'] }) {
  return networks.map(({ key, label, path }) => {
    const href = social[key];
    return href ? (
      <a
        key={key}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${label} (opens in a new tab)`}
        className="inline-flex size-11 items-center justify-center rounded-full border border-gold text-gold hover:bg-white/10"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
          <path d={path} />
        </svg>
      </a>
    ) : null;
  });
}

