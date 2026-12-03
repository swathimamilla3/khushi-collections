import { RouteError } from '@shared/ui/RouteError';
import type { RouteObject } from 'react-router';
import { RequireAdmin } from './layout/RequireAdmin';
import { operationsRoutes } from './operations/routes';
import { AboutContentPage } from './pages/AboutContentPage';
import { AttributesPage } from './pages/AttributesPage';
import { BlogsContentPage } from './pages/BlogsContentPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { FaqsContentPage } from './pages/FaqsContentPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomeContentPage } from './pages/HomeContentPage';
import { NewsletterSubscribersPage } from './pages/NewsletterSubscribersPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProductEditorPage } from './pages/ProductEditorPage';
import { ProductsPage } from './pages/ProductsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { SignInPage } from './pages/SignInPage';
import { StaticPagesPage } from './pages/StaticPagesPage';
import { SupportTicketsPage } from './pages/SupportTicketsPage';
import { storeRoutes } from './store/routes';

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
          ...operationsRoutes,
          ...storeRoutes,
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/new', element: <ProductEditorPage /> },
          { path: 'products/:id', element: <ProductEditorPage /> },
          { path: 'categories/:level', element: <CategoriesPage /> },
          { path: 'attributes', element: <AttributesPage /> },
          { path: 'content/home', element: <HomeContentPage /> },
          { path: 'content/about', element: <AboutContentPage /> },
          { path: 'content/blogs', element: <BlogsContentPage /> },
          { path: 'content/faqs', element: <FaqsContentPage /> },
          { path: 'content/pages', element: <StaticPagesPage /> },
          { path: 'newsletter', element: <NewsletterSubscribersPage /> },
          { path: 'reviews', element: <ReviewsPage /> },
          { path: 'support', element: <SupportTicketsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
