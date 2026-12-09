import { orReload } from '@shared/or-reload';
import { RouteError } from '@shared/ui/RouteError';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import { RequireVendor } from './layout/RequireVendor';
import { RegisterPage } from './pages/RegisterPage';
import { SignInPage } from './pages/SignInPage';

const DashboardPage = lazy(orReload(async () => ({ default: (await import('./pages/DashboardPage')).DashboardPage })));
const StoreProfilePage = lazy(orReload(async () => ({ default: (await import('./pages/StoreProfilePage')).StoreProfilePage })));
const ProductsPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductsPage')).ProductsPage })));
const ProductEditorPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductEditorPage')).ProductEditorPage })));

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
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'store', element: <StoreProfilePage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductEditorPage /> },
          { path: 'products/:id', element: <ProductEditorPage /> },
          { path: '*', element: <DashboardPage /> },
        ],
      },
    ],
  },
];
