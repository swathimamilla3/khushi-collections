import { RouteError } from '@shared/ui/RouteError';
import type { RouteObject } from 'react-router';
import { RequireAdmin } from './layout/RequireAdmin';
import { AttributesPage } from './pages/AttributesPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProductEditorPage } from './pages/ProductEditorPage';
import { ProductsPage } from './pages/ProductsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { SignInPage } from './pages/SignInPage';
import { SupportTicketsPage } from './pages/SupportTicketsPage';

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      { path: 'sign-in', element: <SignInPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <RequireAdmin />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductEditorPage /> },
          { path: 'products/:id', element: <ProductEditorPage /> },
          { path: 'categories/:level', element: <CategoriesPage /> },
          { path: 'attributes', element: <AttributesPage /> },
          { path: 'reviews', element: <ReviewsPage /> },
          { path: 'support', element: <SupportTicketsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
