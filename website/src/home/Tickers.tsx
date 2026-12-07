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

/** A quick-shop row of round category thumbnails, scrollable sideways on phones. */
export function CategoryTicker({ items }: { items: readonly HomeCategory[] }) {
  if (items.length === 0) return null;
  return (
    <div className="border-b border-line bg-white py-5">
      <ul className="page-container flex gap-5 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap sm:justify-center sm:gap-8">
        {items.map((category) => (
          <li key={category.slug} className="shrink-0">
            <Link
              to={categoryPath(category.slug)}
              className="group flex w-[4.5rem] flex-col items-center gap-2 text-center sm:w-24"
            >
              <span className="block size-[4.5rem] overflow-hidden rounded-full border border-line bg-cream shadow-sm ring-2 ring-white transition group-hover:ring-gold sm:size-24">
                {category.image && (
                  <img
                    src={category.image}
                    alt=""
                    width={96}
                    height={96}
                    className="size-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                )}
              </span>
              <span className="line-clamp-2 text-xs font-medium text-dark group-hover:text-button sm:text-sm">
                {category.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
