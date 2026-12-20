import { ShoppingBag } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useCart } from '../store/cart';
import { paths } from '../route-map';

/** A quick way back to the bag: a floating button, shown once the cart holds something. */
export function FloatingCart() {
  const { count } = useCart();
  const { pathname } = useLocation();

  // Nothing to shortcut to, or already on a page that is about the cart.
  if (count <= 0) return null;
  if (pathname === paths.cart || pathname.startsWith(paths.checkout)) return null;

  const onProduct = pathname.startsWith('/product/') || pathname.startsWith('/products/');

  return (
    <Link
      to={paths.cart}
      aria-label={`View bag, ${count} ${count === 1 ? 'item' : 'items'}`}
      className={`cart-zoom fixed right-4 z-40 flex size-14 items-center justify-center rounded-full bg-button text-white shadow-lg ring-1 ring-gold/40 transition hover:brightness-110 sm:right-6 lg:bottom-24 ${
        onProduct ? 'bottom-40' : 'bottom-20 sm:bottom-24'
      }`}
    >
      <ShoppingBag aria-hidden className="size-6" />
      <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-bold text-button shadow">
        {count > 99 ? '99+' : count}
      </span>
    </Link>
  );
}
