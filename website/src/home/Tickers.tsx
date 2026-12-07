import { Marquee } from '@shared/ui/Marquee';
import { Sparkles } from 'lucide-react';
import { Link } from 'react-router';
import type { HomeCategory } from '../api/home';
import { categoryPath } from '../route-map';

const OFFERS: readonly string[] = [
  'FLAT 60–90% OFF ON FESTIVE SAREES',
  'FREE SHIPPING ON ORDERS OVER ₹999',
  'EXTRA 10% OFF WITH CODE XMAS90',
  'CASH ON DELIVERY AVAILABLE',
  'EASY 7-DAY RETURNS',
  'NEW ARRIVALS EVERY WEEK',
];

/** A dark promotional ticker that scrolls the current offers forever. */
export function OfferTicker() {
  return (
    <div className="on-dark bg-footer text-white">
      <Marquee durationSeconds={30} className="py-2.5">
        {OFFERS.map((offer, i) => (
          <span key={i} className="flex items-center">
            <Sparkles aria-hidden className="mx-5 size-3.5 shrink-0 text-gold" />
            <span className="text-xs font-semibold tracking-[0.15em] whitespace-nowrap sm:text-sm">{offer}</span>
          </span>
        ))}
      </Marquee>
    </div>
  );
}

/** A quick-shop strip of category pills that scrolls sideways on its own. */
export function CategoryTicker({ items }: { items: readonly HomeCategory[] }) {
  if (items.length === 0) return null;
  return (
    <div className="border-y border-line bg-cream py-3">
      <Marquee durationSeconds={38}>
        {items.map((category) => (
          <Link
            key={category.slug}
            to={categoryPath(category.slug)}
            className="mx-2 inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium whitespace-nowrap text-dark shadow-sm transition hover:border-gold hover:text-button"
          >
            {category.image && (
              <img src={category.image} alt="" width={28} height={28} className="size-7 rounded-full object-cover" />
            )}
            {category.name}
          </Link>
        ))}
      </Marquee>
    </div>
  );
}
