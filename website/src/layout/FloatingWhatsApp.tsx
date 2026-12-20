import { useLocation } from 'react-router';
import { STORE_PHONES } from '../store-contact';

/**
 * Always-on WhatsApp chat button, anchored bottom-right. The FloatingCart sits
 * one slot above it when the bag has items, so the two never overlap.
 */
export function FloatingWhatsApp() {
  const { pathname } = useLocation();
  const onProduct = pathname.startsWith('/product/') || pathname.startsWith('/products/');
  const number = STORE_PHONES[0]?.tel.replace(/\D/g, '') ?? '';
  if (!number) return null;

  return (
    <a
      href={`https://wa.me/${number}`}
      target="_blank"
      rel="noreferrer"
      aria-label="Chat with us on WhatsApp"
      className={`fixed right-4 z-40 flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-1 ring-black/10 transition hover:brightness-110 sm:right-6 lg:bottom-6 ${
        onProduct ? 'bottom-24' : 'bottom-4 sm:bottom-6'
      }`}
    >
      <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden className="size-7">
        <path d="M16.004 0h-.008C7.164 0 .002 7.163.002 16c0 3.498 1.13 6.74 3.053 9.37L1.06 31.2l6.02-1.927A15.9 15.9 0 0 0 16.004 32C24.84 32 32 24.836 32 16S24.84 0 16.004 0zm9.31 22.597c-.386 1.09-1.92 1.994-3.142 2.258-.836.178-1.928.32-5.604-1.204-4.703-1.948-7.73-6.726-7.966-7.036-.226-.31-1.9-2.53-1.9-4.826 0-2.296 1.206-3.424 1.692-3.92.4-.41.87-.596 1.16-.596.14 0 .266.007.38.013.332.014.5.034.72.56.274.66.94 2.29 1.02 2.457.082.167.164.39.05.6-.106.216-.2.34-.36.52-.16.18-.34.4-.486.54-.16.16-.327.333-.14.653.186.32.83 1.368 1.782 2.216 1.226 1.09 2.264 1.426 2.63 1.58.273.11.59.084.812-.15.28-.3.627-.8.98-1.29.25-.35.566-.4.9-.277.34.12 2.15 1.014 2.52 1.2.37.18.615.27.705.42.09.147.09.855-.296 1.946z" />
      </svg>
    </a>
  );
}
