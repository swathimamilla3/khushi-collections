import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, type RouteObject, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { apiRequest } from '@shared/api/client';
import { ToastProvider } from '@shared/ui/Toast';
import { ErrorBoundary } from '@shared/ui/ErrorBoundary';
import { Layout } from '../src/layout/Layout';
import { RouteError } from '@shared/ui/RouteError';
import { createQueryClient } from '@shared/api/query-client';
import { routes } from '../src/routes';
import './pages';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const config = () => json(200, { storeName: 'Test Store', currency: 'INR' });
const failure = () =>
  json(404, { error: { code: 'NOT_FOUND', message: 'Nope', requestId: 'req-1' } });

function stubFetch(respond: () => Response | Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(respond())));
}

function renderApp(path = '/', tree: RouteObject[] = routes) {
  const router = createMemoryRouter(tree, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function Broken(): never {
  throw new Error('broken');
}

it('shows the configured store name in the header and title', async () => {
  stubFetch(config);
  renderApp();
  expect(await screen.findByRole('link', { name: 'Test Store' })).toBeTruthy();
  expect(document.title).toContain('Test Store');
});

it('shows a loading state until the config arrives', () => {
  stubFetch(() => new Promise<Response>(() => undefined));
  renderApp();
  expect(screen.getAllByLabelText('Loading store name').length).toBeGreaterThan(0);
});

it('shows an error and recovers on retry', async () => {
  stubFetch(failure);
  renderApp();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  stubFetch(config);
  await userEvent.click(retry);
  expect(await screen.findByRole('link', { name: 'Test Store' })).toBeTruthy();
  expect(screen.queryByText('The store is unavailable')).toBeNull();
});

it('shows the 404 page for unknown routes', async () => {
  stubFetch(config);
  renderApp('/any/client/route');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
});

it('keeps the header when a page throws', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  stubFetch(config);
  renderApp('/', [
    {
      element: <Layout />,
      children: [{ index: true, element: <Broken />, errorElement: <RouteError /> }],
    },
  ]);
  expect(await screen.findByText('This page could not be displayed.')).toBeTruthy();
  expect(screen.getByRole('banner')).toBeTruthy();
});

it('catches render errors outside the router', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeTruthy();
});

it('turns API failures into typed errors', async () => {
  stubFetch(failure);
  await expect(apiRequest('/x', (d) => d)).rejects.toMatchObject({
    status: 404,
    code: 'NOT_FOUND',
    requestId: 'req-1',
  });
  stubFetch(() => new Response('<html>', { status: 502 }));
  await expect(apiRequest('/x', (d) => d)).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  stubFetch(() => Promise.reject(new TypeError('offline')));
  await expect(apiRequest('/x', (d) => d)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
});
