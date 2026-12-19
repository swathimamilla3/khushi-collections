import { cx } from '@shared/cx';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Heart, ShoppingBag, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { productQuery } from '../../api/products';
import { pickVariant } from '../../catalogue/variants';
import { useCartActions } from '../../store/cart';
import { useWishlist } from '../../store/wishes';
import { Badge } from './Badge';
import { Price } from './Price';
import { SafeImage } from './SafeImage';
import { useToast } from './toast-context';

export interface ProductCardData {
  id?: string;
  slug?: string;
  name: string;
  href: string;
  price: number;
  mrp?: number;
  currency?: string;
  imageUrl?: string;
  fabric?: string;
  badges?: readonly string[];
  rating?: { average: number; count: number };
  inStock: boolean;
}

/** 1200 -> "1.2K"; keeps small counts exact. */
function compactCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(n);
}

export function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const cardRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const queryClient = useQueryClient();
  const cartActions = useCartActions();
  const { ids, toggle, busy: wishBusy } = useWishlist();
  const toast = useToast();
  const wished = Boolean(product.id && ids.includes(product.id));

  const quickAdd = async () => {
    if (!product.slug || !product.inStock || adding) return;
    setAdding(true);
    try {
      const detail = await queryClient.fetchQuery(productQuery(product.slug));
      const variant = pickVariant(detail.variants, null);
      if (!variant || variant.stock <= 0) {
        toast('This product is out of stock.', 'error');
        return;
      }
      const problem = await cartActions.add(
        { id: variant.id, stock: variant.stock, price: variant.price, name: detail.name },
        1,
        [],
      );
      if (problem) {
        toast(problem, 'error');
      } else {
        setAdded(true);
        toast(`Added ${detail.name} to your bag.`);
      }
    } catch {
      toast('Could not add to bag. Please try again.', 'error');
    } finally {
      setAdding(false);
    }
  };

  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <article
      ref={cardRef}
      className={cx(
        'group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-white shadow-soft transition-all duration-700 ease-out hover:-translate-y-1 hover:border-gold/70 hover:shadow-xl',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0',
      )}
    >
      <div className="relative aspect-4/5 overflow-hidden bg-[#F5EFE4]">
        <SafeImage
          src={product.imageUrl}
          alt=""
          priority={priority}
          sizes="(min-width: 64rem) 25vw, (min-width: 40rem) 50vw, 100vw"
          className="size-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105"
        />
        {product.id && (
          <button
            type="button"
            disabled={wishBusy}
            aria-pressed={wished}
            aria-label={wished ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            onClick={() => void toggle(product.id!)}
            className="absolute top-2.5 right-2.5 z-10 inline-flex size-9 items-center justify-center rounded-full border border-line bg-white/95 text-button shadow-sm transition-all hover:scale-105"
          >
            <Heart aria-hidden className={cx('size-4', wished && 'fill-current')} />
          </button>
        )}
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap gap-1">
          {!product.inStock && <Badge tone="dark">Out of stock</Badge>}
          {product.badges?.map((badge) => <Badge key={badge}>{badge}</Badge>)}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-2.5 sm:p-3">
        {product.fabric && <p className="eyebrow text-brown">{product.fabric}</p>}
        <h3 className="text-sm leading-snug font-medium wrap-anywhere">
          <Link to={product.href} className="after:absolute after:inset-0 after:rounded-card">
            {product.name}
          </Link>
        </h3>
        {product.rating && product.rating.count > 0 && (
          <p className="flex items-center gap-1 text-xs sm:text-sm">
            <Star aria-hidden className="size-3.5 fill-gold text-gold" />
            <span className="font-semibold text-dark">{product.rating.average.toFixed(1)}</span>
            <span className="text-muted">
              ({compactCount(product.rating.count)}
              <span className="hidden sm:inline"> reviews</span>)
            </span>
          </p>
        )}
        <div className="mt-auto space-y-1.5 pt-1">
          <Price price={product.price} mrp={product.mrp} currency={product.currency} showOffer />
          <div className="relative z-10 flex items-center gap-1.5 sm:gap-2">
            {product.slug &&
              (added ? (
                <Link
                  to="/cart"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-button bg-transparent px-2 py-2 text-xs font-semibold whitespace-nowrap text-button transition hover:bg-button/5 sm:px-3"
                >
                  <Check aria-hidden className="size-3.5" />
                  View Cart
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={!product.inStock || adding}
                  onClick={() => void quickAdd()}
                  className={cx(
                    'inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border px-2 py-2 text-xs font-semibold whitespace-nowrap transition sm:px-3',
                    product.inStock
                      ? 'border-button bg-button text-white hover:brightness-110 disabled:opacity-60'
                      : 'cursor-not-allowed border-line bg-cream text-muted',
                  )}
                >
                  <ShoppingBag aria-hidden className="size-3.5" />
                  {adding ? 'Adding…' : product.inStock ? 'Add to Bag' : 'Sold out'}
                </button>
              ))}
          </div>
        </div>
      </div>
    </article>
  );
}
