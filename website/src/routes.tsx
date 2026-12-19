import { orReload } from '@shared/or-reload';
import { RouteError } from '@shared/ui/RouteError';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import { Layout } from './layout/Layout';
import { AccountLayout } from './account/AccountLayout';
import { HomePage } from './pages/HomePage';
import { ChristmasHomePage } from './pages/ChristmasHomePage';
import { ProductPage } from './pages/ProductPage';
import { ProductsPage } from './pages/ProductsPage';
import { NotFoundPage } from './pages/NotFoundPage';

const AddressesPage = lazy(orReload(async () => ({ default: (await import('./account/AddressesPage')).AddressesPage })));
const OrdersPage = lazy(orReload(async () => ({ default: (await import('./account/OrdersPage')).OrdersPage })));
const ProfilePage = lazy(orReload(async () => ({ default: (await import('./account/ProfilePage')).ProfilePage })));
const InvoicePage = lazy(orReload(async () => ({ default: (await import('./account/OrderPage')).InvoicePage })));
const OrderPage = lazy(orReload(async () => ({ default: (await import('./account/OrderPage')).OrderPage })));
const CheckoutPage = lazy(orReload(async () => ({ default: (await import('./checkout/CheckoutPage')).CheckoutPage })));
const PaymentFailurePage = lazy(orReload(async () => ({ default: (await import('./pages/PaymentPages')).PaymentFailurePage })));
const PaymentSuccessPage = lazy(orReload(async () => ({ default: (await import('./pages/PaymentPages')).PaymentSuccessPage })));
const ThankYouPage = lazy(orReload(async () => ({ default: (await import('./pages/PaymentPages')).ThankYouPage })));
const TrackOrderPage = lazy(orReload(async () => ({ default: (await import('./pages/TrackOrderPage')).TrackOrderPage })));
const CartPage = lazy(orReload(async () => ({ default: (await import('./pages/CartPage')).CartPage })));
const AboutPage = lazy(orReload(async () => ({ default: (await import('./pages/AboutPage')).AboutPage })));
const BlogDetailPage = lazy(orReload(async () => ({ default: (await import('./pages/BlogDetailPage')).BlogDetailPage })));
const BlogsPage = lazy(orReload(async () => ({ default: (await import('./pages/BlogsPage')).BlogsPage })));
const ContactPage = lazy(orReload(async () => ({ default: (await import('./pages/ContactPage')).ContactPage })));
const FaqsPage = lazy(orReload(async () => ({ default: (await import('./pages/FaqsPage')).FaqsPage })));
const NewsletterPage = lazy(orReload(async () => ({ default: (await import('./pages/NewsletterPage')).NewsletterPage })));
const PolicyPage = lazy(orReload(async () => ({ default: (await import('./pages/PolicyPage')).PolicyPage })));
const WishlistPage = lazy(orReload(async () => ({ default: (await import('./pages/WishlistPage')).WishlistPage })));
const StorePage = lazy(orReload(async () => ({ default: (await import('./pages/StorePage')).StorePage })));

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [{ path: 'dev/components', lazy: () => import('./fixtures/DevGallery') }]
  : [];

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <></>,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'homepage-christmas', element: <ChristmasHomePage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'product/:slug', element: <ProductPage /> },
          { path: 'store/:slug', element: <StorePage /> },
          { path: 'cart', element: <CartPage /> },
          { path: 'checkout', element: <CheckoutPage /> },
          { path: 'payment/success', element: <PaymentSuccessPage /> },
          { path: 'payment/failure', element: <PaymentFailurePage /> },
          { path: 'thank-you', element: <ThankYouPage /> },
          { path: 'track-order', element: <TrackOrderPage /> },
          { path: 'wishlist', element: <WishlistPage /> },
          { path: 'about', element: <AboutPage /> },
          { path: 'contact', element: <ContactPage /> },
          { path: 'blogs', element: <BlogsPage /> },
          { path: 'blog/:slug', element: <BlogDetailPage /> },
          { path: 'faqs', element: <FaqsPage /> },
          { path: 'shipping', element: <PolicyPage slug="shipping" /> },
          { path: 'returns', element: <PolicyPage slug="returns" /> },
          { path: 'fabric-care', element: <PolicyPage slug="fabric-care" /> },
          { path: 'privacy-policy', element: <PolicyPage slug="privacy-policy" /> },
          { path: 'terms-conditions', element: <PolicyPage slug="terms-conditions" /> },
          { path: 'newsletter/confirm', element: <NewsletterPage mode="confirm" /> },
          { path: 'newsletter/unsubscribe', element: <NewsletterPage mode="unsubscribe" /> },
          {
            path: 'account',
            element: <AccountLayout />,
            children: [
              { index: true, element: <ProfilePage /> },
              { path: 'addresses', element: <AddressesPage /> },
              { path: 'orders', element: <OrdersPage /> },
              { path: 'orders/:number', element: <OrderPage /> },
              { path: 'orders/:number/invoice', element: <InvoicePage /> },
            ],
          },
          ...devRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
