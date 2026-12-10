import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@shared/api/query-client';
import { ToastProvider } from '@shared/ui/Toast';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { Layout } from '../src/layout/Layout';
import { adminNav } from '../src/route-map';
import type { AdminSession } from '../src/session';

function renderLayout(session: AdminSession | null, path = '/') {
  const router = createMemoryRouter(
    [{ element: <Layout session={session} />, children: [{ path: '*', element: <p>Page</p> }] }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><RouterProvider router={router} /></ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ storeName: 'Test Store', currency: 'INR' }))));
});

it('shows no sign out without a session', () => {
  renderLayout(null);
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
});

it('signs out, and reports a failure', async () => {
  const signOut = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('x'));
  renderLayout({ name: 'A', signOut });
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalledOnce();
  expect(await screen.findByText(/Could not sign out/)).toBeTruthy();
});

it('marks the active page and collapses groups', async () => {
  renderLayout(null, '/orders');
  expect(screen.getByRole('link', { name: 'Orders' }).getAttribute('aria-current')).toBe('page');
  await userEvent.click(screen.getByRole('button', { name: 'Operations' }));
  expect(screen.queryByRole('link', { name: 'Orders' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Catalogue' }));
  expect(screen.getByRole('link', { name: 'Products' })).toBeTruthy();
});

it('links to each route once', () => {
  const hrefs = adminNav.flatMap((group) => group.items.map((item) => item.href));
  expect(new Set(hrefs).size).toBe(hrefs.length);
});
