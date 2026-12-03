import { RouteError } from '@shared/ui/RouteError';
import type { RouteObject } from 'react-router';
import { Layout } from './layout/Layout';
import { HomePage } from './pages/HomePage';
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
          ...devRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
