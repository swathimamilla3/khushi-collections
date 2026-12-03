// DEVELOPMENT FIXTURE: invented values, removed from production builds.
import type { ProductCardData } from '@shared/ui/ProductCard';
import type { StoreData } from '../store-data';

export const devStoreData: StoreData = {
  categories: [
    {
      name: 'Silk Weaves',
      slug: 'silk-weaves',
      children: [
        { name: 'Wedding', slug: 'wedding', children: [{ name: 'Bridal Reds', slug: 'bridal-reds' }] },
        { name: 'Everyday Silk', slug: 'everyday-silk' },
      ],
    },
    { name: 'Cotton', slug: 'cotton', children: [{ name: 'Handloom', slug: 'handloom' }] },
    { name: 'Ready to Wear', slug: 'ready-to-wear' },
    { name: 'Contemporary Occasion Wear', slug: 'occasion' },
    { name: 'Lehengas', slug: 'lehengas' },
    { name: 'Blouses and Accessories', slug: 'blouses' },
    { name: 'Seventh Category', slug: 'seventh' },
  ],
  tagline: 'Fixture tagline',
  description: 'DEV_FIXTURE description. The owner replaces this text in store settings.',
  searchHints: ['silk sarees', 'cotton weaves', 'festive wear'],
  social: {
    instagram: 'https://example.com/instagram',
    youtube: 'https://example.com/youtube',
    whatsapp: 'https://example.com/whatsapp',
  },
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
