import { RouteError } from '@shared/ui/RouteError';
import type { RouteObject } from 'react-router';
import { Layout } from './layout/Layout';
import { AccountLayout } from './account/AccountLayout';
import { AddressesPage } from './account/AddressesPage';
import { OrdersPage } from './account/OrdersPage';
import { ProfilePage } from './account/ProfilePage';
import { InvoicePage, OrderPage } from './account/OrderPage';
import { CheckoutPage } from './checkout/CheckoutPage';
import { PaymentFailurePage, PaymentSuccessPage, ThankYouPage } from './pages/PaymentPages';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { CartPage } from './pages/CartPage';
import { HomePage } from './pages/HomePage';
import { ProductPage } from './pages/ProductPage';
import { ProductsPage } from './pages/ProductsPage';
import { WishlistPage } from './pages/WishlistPage';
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
          { path: 'cart', element: <CartPage /> },
          { path: 'checkout', element: <CheckoutPage /> },
          { path: 'payment/success', element: <PaymentSuccessPage /> },
          { path: 'payment/failure', element: <PaymentFailurePage /> },
          { path: 'thank-you', element: <ThankYouPage /> },
          { path: 'track-order', element: <TrackOrderPage /> },
          { path: 'wishlist', element: <WishlistPage /> },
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
