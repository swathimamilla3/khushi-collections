import type { ProductCardData } from '@shared/ui/ProductCard';
import type { ProductSummary } from '../api/products';
import { productPath } from '../route-map';
import { FLAGS } from './filters';

export function toCard(product: ProductSummary, currency?: string): ProductCardData {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    href: productPath(product.slug),
    price: product.price,
    mrp: product.mrp,
    currency,
    imageUrl: product.image?.url,
    fabric: product.fabric,
    badges: FLAGS.flatMap((f) => (f.badge && product.flags.includes(f.value) ? [f.badge] : [])).slice(0, 2),
    rating: product.rating,
    inStock: product.inStock,
  };
}
