// DEVELOPMENT FIXTURE: invented values, removed from production builds.
import type { ProductCardData } from '@shared/ui/ProductCard';
import type { StoreExtras } from '../store-data';

export const devExtras: StoreExtras = {
  cartCount: 3,
  wishlistCount: 12,
  subscribe: (email) => Promise.resolve(`DEV_FIXTURE: ${email} was not saved.`),
};

export const devProducts: readonly ProductCardData[] = [
  { name: 'DEV_FIXTURE handwoven silk with a rather long product name', href: '/product/a', price: 129900, mrp: 259900, fabric: 'Silk', badges: ['New', 'Bestseller'], inStock: true },
  { name: 'Fixture cotton', href: '/product/b', price: 49950, fabric: 'Cotton', inStock: true },
  { name: 'Fixture sold out', href: '/product/c', price: 999900, mrp: 1099900, inStock: false },
  { name: 'Fixture linen', href: '/product/d', price: 69900, mrp: 99900, inStock: true },
  { name: 'Fixture georgette', href: '/product/e', price: 199900, inStock: true },
  { name: 'Fixture organza', href: '/product/f', price: 299900, inStock: true },
];
