import { RouteError } from '@shared/ui/RouteError';
import type { RouteObject } from 'react-router';
import { Layout } from './layout/Layout';
import { AccountLayout } from './account/AccountLayout';
import { AddressesPage } from './account/AddressesPage';
import { OrdersPage } from './account/OrdersPage';
import { ProfilePage } from './account/ProfilePage';
import { HomePage } from './pages/HomePage';
import { AboutPage } from './pages/AboutPage';
import { BlogDetailPage } from './pages/BlogDetailPage';
import { BlogsPage } from './pages/BlogsPage';
import { ContactPage } from './pages/ContactPage';
import { FaqsPage } from './pages/FaqsPage';
import { NewsletterPage } from './pages/NewsletterPage';
import { PolicyPage } from './pages/PolicyPage';
import { ProductPage } from './pages/ProductPage';
import { ProductsPage } from './pages/ProductsPage';
import { NotFoundPage } from './pages/NotFoundPage';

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
          { path: 'products', element: <ProductsPage /> },
          { path: 'product/:slug', element: <ProductPage /> },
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
            ],
          },
          ...devRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
