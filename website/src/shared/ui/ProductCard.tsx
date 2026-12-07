import { cx } from '@shared/cx';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from './Badge';
import { Price } from './Price';
import { SafeImage } from './SafeImage';

export interface ProductCardData {
  name: string;
  href: string;
  price: number;
  mrp?: number;
  currency?: string;
  imageUrl?: string;
  fabric?: string;
  badges?: readonly string[];
  inStock: boolean;
}

export function ProductCard({ product, priority = false }: { product: ProductCardData; priority?: boolean }) {
  const cardRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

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
      <div className="relative aspect-3/4 overflow-hidden bg-line">
        <SafeImage
          src={product.imageUrl}
          alt=""
          priority={priority}
          sizes="(min-width: 64rem) 25vw, (min-width: 40rem) 50vw, 100vw"
          className="size-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-105"
        />
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap gap-1">
          {!product.inStock && <Badge tone="dark">Out of stock</Badge>}
          {product.badges?.map((badge) => <Badge key={badge}>{badge}</Badge>)}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-5">
        {product.fabric && <p className="eyebrow text-brown">{product.fabric}</p>}
        <h3 className="font-medium wrap-anywhere">
          <Link to={product.href} className="after:absolute after:inset-0 after:rounded-card">
            {product.name}
          </Link>
        </h3>
        <div className="mt-auto pt-2">
          <Price price={product.price} mrp={product.mrp} currency={product.currency} />
          <span aria-hidden className="mt-1 block text-sm font-semibold text-brown underline">
            View details
          </span>
        </div>
      </div>
    </article>
  );
}
