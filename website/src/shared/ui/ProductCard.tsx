import { ImageOff } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from './Badge';
import { Price } from './Price';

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

export function ProductCard({ product }: { product: ProductCardData }) {
  return (
    <article className="reveal relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-white shadow-soft">
      <div className="relative aspect-3/4 bg-line">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-brown">
            <ImageOff aria-hidden className="size-10" />
          </span>
        )}
        <div className="absolute top-4 left-4 flex max-w-[80%] flex-wrap gap-1">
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
