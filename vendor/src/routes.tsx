import { orReload } from '@shared/or-reload';
import { RouteError } from '@shared/ui/RouteError';
import { lazy } from 'react';
import { Navigate, Outlet, type RouteObject, useParams } from 'react-router';
import { RequireVendor } from './layout/RequireVendor';
import { RegisterPage } from './pages/RegisterPage';
import { SignInPage } from './pages/SignInPage';
import { useVendorSession } from './session';

const DashboardPage = lazy(orReload(async () => ({ default: (await import('./pages/DashboardPage')).DashboardPage })));
const StoreProfilePage = lazy(orReload(async () => ({ default: (await import('./pages/StoreProfilePage')).StoreProfilePage })));
const ProductsPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductsPage')).ProductsPage })));
const ProductEditorPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductEditorPage')).ProductEditorPage })));
const OrdersPage = lazy(orReload(async () => ({ default: (await import('./pages/OrdersPage')).OrdersPage })));
const OrderDetailPage = lazy(orReload(async () => ({ default: (await import('./pages/OrderDetailPage')).OrderDetailPage })));
const AnalyticsPage = lazy(orReload(async () => ({ default: (await import('./pages/AnalyticsPage')).AnalyticsPage })));
const WalletPage = lazy(orReload(async () => ({ default: (await import('./pages/WalletPage')).WalletPage })));

/** Sends `/vendor/` (and any slug-less path) to the signed-in store's own slug, e.g. `/vendor/sri-vinayaka-collections`. */
function StoreHome() {
  const session = useVendorSession();
  const slug = session.data?.store?.slug;
  return slug ? <Navigate to={`/${slug}`} replace /> : null;
}

/** Keeps the slug in the URL honest: a wrong or stale slug is corrected to the signed-in store's. */
function SlugGuard() {
  const { slug } = useParams();
  const session = useVendorSession();
  const store = session.data?.store;
  if (store && slug !== store.slug) return <Navigate to={`/${store.slug}`} replace />;
  return <Outlet />;
}

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      { path: 'sign-in', element: <SignInPage /> },
      { path: 'register', element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireVendor />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <StoreHome /> },
      {
        path: ':slug',
        element: <SlugGuard />,
        errorElement: <RouteError />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'store', element: <StoreProfilePage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductEditorPage /> },
          { path: 'products/:id', element: <ProductEditorPage /> },
          { path: 'orders', element: <OrdersPage /> },
          { path: 'orders/:number', element: <OrderDetailPage /> },
          { path: 'analytics', element: <AnalyticsPage /> },
          { path: 'wallet', element: <WalletPage /> },
          { path: '*', element: <DashboardPage /> },
        ],
      },
      { path: '*', element: <StoreHome /> },
    ],
  },
];
