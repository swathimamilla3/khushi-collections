import { orReload } from '@shared/or-reload';
import { RouteError } from '@shared/ui/RouteError';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import { RequireAdmin } from './layout/RequireAdmin';
import { operationsRoutes } from './operations/routes';
import { NotFoundPage } from './pages/NotFoundPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SignInPage } from './pages/SignInPage';
import { storeRoutes } from './store/routes';

const AboutContentPage = lazy(orReload(async () => ({ default: (await import('./pages/AboutContentPage')).AboutContentPage })));
const AttributesPage = lazy(orReload(async () => ({ default: (await import('./pages/AttributesPage')).AttributesPage })));
const BlogsContentPage = lazy(orReload(async () => ({ default: (await import('./pages/BlogsContentPage')).BlogsContentPage })));
const CategoriesPage = lazy(orReload(async () => ({ default: (await import('./pages/CategoriesPage')).CategoriesPage })));
const FaqsContentPage = lazy(orReload(async () => ({ default: (await import('./pages/FaqsContentPage')).FaqsContentPage })));
const HomeContentPage = lazy(orReload(async () => ({ default: (await import('./pages/HomeContentPage')).HomeContentPage })));
const NewsletterSubscribersPage = lazy(orReload(async () => ({ default: (await import('./pages/NewsletterSubscribersPage')).NewsletterSubscribersPage })));
const ProductEditorPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductEditorPage')).ProductEditorPage })));
const ProductsPage = lazy(orReload(async () => ({ default: (await import('./pages/ProductsPage')).ProductsPage })));
const ReviewsPage = lazy(orReload(async () => ({ default: (await import('./pages/ReviewsPage')).ReviewsPage })));
const StaticPagesPage = lazy(orReload(async () => ({ default: (await import('./pages/StaticPagesPage')).StaticPagesPage })));
const StoresPage = lazy(orReload(async () => ({ default: (await import('./pages/StoresPage')).StoresPage })));
const StoreDetailPage = lazy(orReload(async () => ({ default: (await import('./pages/StoreDetailPage')).StoreDetailPage })));
const SupportTicketsPage = lazy(orReload(async () => ({ default: (await import('./pages/SupportTicketsPage')).SupportTicketsPage })));
const TrackingPage = lazy(orReload(async () => ({ default: (await import('./pages/TrackingPage')).TrackingPage })));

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
          { path: 'stores', element: <StoresPage /> },
          { path: 'stores/:slug', element: <StoreDetailPage /> },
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
          { path: 'tracking', element: <TrackingPage /> },
          { path: 'reviews', element: <ReviewsPage /> },
          { path: 'support', element: <SupportTicketsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
