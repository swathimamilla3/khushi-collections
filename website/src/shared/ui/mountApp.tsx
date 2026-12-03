import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createQueryClient } from '../api/query-client';
import { holdRestoredScroll, keyHistoryEntries } from '../history-keys';
import { ErrorBoundary } from './ErrorBoundary';
import { ToastProvider } from './Toast';

export function mountApp(routes: RouteObject[], baseUrl: string) {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root element');
  keyHistoryEntries();
  holdRestoredScroll();
  const router = createBrowserRouter(routes, { basename: baseUrl.replace(/\/$/, '') || '/' });
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={createQueryClient()}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
